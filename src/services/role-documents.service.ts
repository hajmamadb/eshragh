import { getTsmsAdminToken } from './tsms-admin.service';

export const MAX_ROLE_DOCUMENT_BYTES = 10 * 1024 * 1024;

const ALLOWED_ROLE_DOCUMENT_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export interface UploadedRoleDocument {
  documentId: string;
  fileName: string;
  mimeType: string;
  byteSize: number;
}

async function getErrorMessage(response: Response, fallback: string): Promise<string> {
  const data = (await response.json().catch(() => ({}))) as { message?: unknown };
  return typeof data.message === 'string' && data.message.trim()
    ? data.message
    : fallback;
}

export async function uploadRoleDocument(
  file: File,
  cardId: string,
  verdictId: string,
  replaceId?: string
): Promise<UploadedRoleDocument> {
  if (!ALLOWED_ROLE_DOCUMENT_TYPES.has(file.type)) {
    throw new Error('فقط فایل PDF و تصویر PNG، JPEG یا WebP پذیرفته می‌شود.');
  }
  if (file.size === 0 || file.size > MAX_ROLE_DOCUMENT_BYTES) {
    throw new Error('اندازهٔ هر فایل باید بیشتر از صفر و حداکثر ۱۰ مگابایت باشد.');
  }

  const query = new URLSearchParams({
    cardId,
    verdictId,
    fileName: file.name,
  });
  if (replaceId) query.set('replaceId', replaceId);
  const response = await fetch(`/api/role-documents?${query.toString()}`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': file.type },
    body: file,
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new Error(
      await getErrorMessage(response, 'بارگذاری امن مستند انجام نشد.')
    );
  }

  const data = (await response.json()) as Partial<UploadedRoleDocument> & {
    ok?: boolean;
  };
  if (
    data.ok !== true ||
    typeof data.documentId !== 'string' ||
    !/^[a-f0-9]{48}$/.test(data.documentId) ||
    typeof data.fileName !== 'string' ||
    typeof data.mimeType !== 'string' ||
    typeof data.byteSize !== 'number'
  ) {
    throw new Error('پاسخ سرور برای ذخیرهٔ مستند معتبر نیست.');
  }
  return {
    documentId: data.documentId,
    fileName: data.fileName,
    mimeType: data.mimeType,
    byteSize: data.byteSize,
  };
}

export async function deleteRoleDocument(documentId: string): Promise<void> {
  const response = await fetch(
    `/api/role-documents/${encodeURIComponent(documentId)}`,
    {
      method: 'DELETE',
      credentials: 'same-origin',
      cache: 'no-store',
    }
  );
  if (!response.ok) {
    throw new Error(
      await getErrorMessage(response, 'حذف مستند قبلی از فضای امن انجام نشد.')
    );
  }
}

export async function logoutRoleDocumentSession(): Promise<void> {
  const response = await fetch('/api/direct-messages/session/logout', {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new Error(
      await getErrorMessage(response, 'ابطال نشست امن مستندات انجام نشد.')
    );
  }
}

export async function downloadRoleDocument(
  documentId: string,
  fileName: string
): Promise<void> {
  const token = getTsmsAdminToken();
  if (!token) {
    throw new Error('برای مشاهدهٔ مستند، ابتدا دسترسی مدیریت سرویس‌ها را فعال کنید.');
  }
  const response = await fetch(
    `/api/role-documents/${encodeURIComponent(documentId)}`,
    {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    }
  );
  if (!response.ok) {
    throw new Error(
      await getErrorMessage(response, 'دریافت مستند امن انجام نشد.')
    );
  }

  const objectUrl = URL.createObjectURL(await response.blob());
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = fileName || 'role-document';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}
