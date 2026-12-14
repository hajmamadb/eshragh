import crypto, { timingSafeEqual } from 'crypto';
import express, { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import {
  getCoreDatabase,
  RoleDocumentFileRecord,
  RoleDocumentQuotaExceeded,
} from '../database/core';
import {
  getOtpVerifiedPhone,
  revokeAuthenticatedSession,
} from '../auth-sessions';

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_ACCOUNT_FILES = 25;
const MAX_ACCOUNT_BYTES = 50 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
]);
const DOCUMENT_ID_PATTERN = /^[a-f0-9]{48}$/;

function getContentType(req: Request): string {
  return String(req.get('content-type') || '').split(';', 1)[0].trim().toLowerCase();
}

export function sanitizeRoleDocumentFileName(fileName: string): string {
  const leafName = fileName.replace(/\\/g, '/').split('/').pop() || '';
  const safeName = leafName.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 120);
  return safeName || 'document';
}

export function hasValidRoleDocumentSignature(mimeType: string, data: Buffer): boolean {
  if (mimeType === 'application/pdf') {
    return data.length >= 5 && data.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  if (mimeType === 'image/png') {
    return (
      data.length >= 8 &&
      data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    );
  }
  if (mimeType === 'image/jpeg') {
    return data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
  }
  if (mimeType === 'image/webp') {
    return (
      data.length >= 12 &&
      data.subarray(0, 4).toString('ascii') === 'RIFF' &&
      data.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

function isSameOriginRequest(req: Request): boolean {
  const origin = req.get('origin');
  const host = req.get('host');
  if (!origin || !host) return false;
  try {
    const parsedOrigin = new URL(origin);
    const allowedProtocol =
      parsedOrigin.protocol === 'https:' ||
      (process.env.NODE_ENV !== 'production' && parsedOrigin.protocol === 'http:');
    return allowedProtocol && parsedOrigin.host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

function isAuthorizedReviewer(req: Request): boolean {
  const configuredToken = process.env.TSMS_ADMIN_TOKEN?.trim();
  if (!configuredToken) return false;
  const suppliedToken = req.header('authorization')?.replace(/^Bearer\s+/i, '').trim();
  if (!suppliedToken) return false;
  const expected = Buffer.from(configuredToken);
  const supplied = Buffer.from(suppliedToken);
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}

function getStorageDirectory(): string {
  const storageDirectory = path.resolve(
    process.cwd(),
    'data',
    'uploads',
    'role-documents'
  );
  fs.mkdirSync(storageDirectory, { recursive: true, mode: 0o700 });
  return storageDirectory;
}

function isSafeMetadata(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.length <= 160 &&
    !/[\u0000-\u001f\u007f]/.test(value)
  );
}

async function removeFileIfPresent(filePath: string): Promise<void> {
  try {
    await fs.promises.unlink(filePath);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return;
    throw error;
  }
}

export function createRoleDocumentsRouter(): express.Router {
  const router = express.Router();
  const db = getCoreDatabase();
  const storageDirectory = getStorageDirectory();
  const rawDocumentBody = express.raw({
    type: (req) =>
      ALLOWED_MIME_TYPES.has(
        String(req.headers['content-type'] || '')
          .split(';', 1)[0]
          .trim()
          .toLowerCase()
      ),
    limit: MAX_FILE_BYTES,
  });

  router.get('/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, service: 'role-documents' });
  });

  router.post('/session/logout', (req, res) => {
    if (!isSameOriginRequest(req)) {
      return res.status(403).json({ message: 'درخواست خروج معتبر نیست.' });
    }
    revokeAuthenticatedSession(req, res);
    return res.json({ ok: true });
  });

  router.post('/', (req, res, next) => {
    if (!isSameOriginRequest(req)) {
      return res.status(403).json({ message: 'مبدأ درخواست معتبر نیست.' });
    }
    const phone = getOtpVerifiedPhone(req);
    if (!phone) {
      return res.status(401).json({
        message: 'نشست ورود پیامکی معتبر نیست یا منقضی شده است؛ دوباره با کد پیامکی وارد شوید.',
      });
    }
    res.locals.verifiedPhone = phone;
    return next();
  }, rawDocumentBody, async (req, res) => {
    const mimeType = getContentType(req);
    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      return res.status(415).json({ message: 'فقط PDF و تصویر PNG، JPEG یا WebP پذیرفته می‌شود.' });
    }
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      return res.status(400).json({ message: 'فایل خالی یا نامعتبر است.' });
    }
    if (req.body.length > MAX_FILE_BYTES) {
      return res.status(413).json({ message: 'اندازهٔ هر فایل حداکثر ۱۰ مگابایت است.' });
    }
    if (!hasValidRoleDocumentSignature(mimeType, req.body)) {
      return res.status(415).json({ message: 'محتوای فایل با نوع اعلام‌شده مطابقت ندارد.' });
    }

    const cardId = req.query.cardId;
    const verdictId = req.query.verdictId;
    const requestedReplaceId =
      typeof req.query.replaceId === 'string' ? req.query.replaceId : '';
    if (!isSafeMetadata(cardId) || !isSafeMetadata(verdictId)) {
      return res.status(400).json({ message: 'شناسهٔ فعالیت یا مستند معتبر نیست.' });
    }

    const ownerPhone = String(res.locals.verifiedPhone || '');
    if (requestedReplaceId) {
      const previousDocument = db.getRoleDocument(requestedReplaceId);
      if (!previousDocument || previousDocument.ownerPhone !== ownerPhone) {
        return res.status(404).json({ message: 'مستند قبلی یافت نشد.' });
      }
    }

    const id = crypto.randomBytes(24).toString('hex');
    const fileName = sanitizeRoleDocumentFileName(
      typeof req.query.fileName === 'string' ? req.query.fileName : ''
    );
    const temporaryPath = path.join(storageDirectory, `${id}.tmp`);
    const filePath = path.join(storageDirectory, `${id}.bin`);
    const record: RoleDocumentFileRecord = {
      id,
      ownerPhone,
      fileName,
      mimeType,
      byteSize: req.body.length,
      cardId: cardId.trim(),
      verdictId: verdictId.trim(),
      createdAt: new Date().toISOString(),
    };

    try {
      await fs.promises.writeFile(temporaryPath, req.body, { flag: 'wx', mode: 0o600 });
      await fs.promises.rename(temporaryPath, filePath);
      db.saveRoleDocument(record, {
        excludingId: requestedReplaceId,
        maxCount: MAX_ACCOUNT_FILES,
        maxBytes: MAX_ACCOUNT_BYTES,
      });
    } catch (error) {
      try {
        await removeFileIfPresent(temporaryPath);
        await removeFileIfPresent(filePath);
      } catch (cleanupError) {
        console.error('Role document cleanup failed.', cleanupError);
      }
      if (error instanceof RoleDocumentQuotaExceeded) {
        return res.status(413).json({ message: error.message });
      }
      console.error('Role document upload failed.', error);
      return res.status(500).json({ message: 'ذخیرهٔ امن مستند انجام نشد.' });
    }

    res.setHeader('Cache-Control', 'no-store');
    return res.status(201).json({
      ok: true,
      documentId: id,
      fileName,
      mimeType,
      byteSize: req.body.length,
    });
  });

  router.get('/:id', (req, res) => {
    const id = String(req.params.id || '');
    if (!DOCUMENT_ID_PATTERN.test(id)) {
      return res.status(404).json({ message: 'مستند یافت نشد.' });
    }
    const phone = getOtpVerifiedPhone(req);
    const reviewer = isAuthorizedReviewer(req);
    if (!phone && !reviewer) {
      return res.status(401).json({ message: 'برای مشاهدهٔ مستند، ورود یا مجوز ارزیاب لازم است.' });
    }

    const document = db.getRoleDocument(id);
    if (!document || (!reviewer && document.ownerPhone !== phone)) {
      return res.status(404).json({ message: 'مستند یافت نشد.' });
    }
    const filePath = path.join(storageDirectory, `${document.id}.bin`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.type(document.mimeType);
    return res.download(filePath, document.fileName, (error) => {
      if (error && !res.headersSent) {
        console.error('Role document download failed.', error);
        res.status(500).json({ message: 'دریافت مستند انجام نشد.' });
      }
    });
  });

  router.delete('/:id', async (req, res) => {
    if (!isSameOriginRequest(req)) {
      return res.status(403).json({ message: 'مبدأ درخواست معتبر نیست.' });
    }
    const phone = getOtpVerifiedPhone(req);
    if (!phone) {
      return res.status(401).json({ message: 'نشست ورود پیامکی معتبر نیست یا منقضی شده است.' });
    }
    const id = String(req.params.id || '');
    if (!DOCUMENT_ID_PATTERN.test(id)) {
      return res.status(404).json({ message: 'مستند یافت نشد.' });
    }
    const document = db.getRoleDocument(id);
    if (!document || document.ownerPhone !== phone) {
      return res.status(404).json({ message: 'مستند یافت نشد.' });
    }
    try {
      await removeFileIfPresent(path.join(storageDirectory, `${id}.bin`));
    } catch (error) {
      console.error('Role document could not be removed from storage.', error);
      return res.status(500).json({ message: 'حذف مستند از فضای امن انجام نشد.' });
    }
    if (!db.deleteRoleDocument(id, phone)) {
      return res.status(404).json({ message: 'مستند یافت نشد.' });
    }
    return res.json({ ok: true });
  });

  router.use((error: unknown, _req: Request, res: Response, next: express.NextFunction) => {
    const errorType =
      error instanceof Error ? (error as Error & { type?: string }).type : undefined;
    if (errorType === 'entity.too.large') {
      return res.status(413).json({ message: 'اندازهٔ هر فایل حداکثر ۱۰ مگابایت است.' });
    }
    return next(error);
  });

  return router;
}
