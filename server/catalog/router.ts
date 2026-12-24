import express from 'express';
import { EshraghCoreDatabase, getCoreDatabase } from '../database/core';
import { sendError, sendInternalError } from '../http/response';
import { isJsonObject } from '../http/validation';

export function createCatalogRouter(
  db: EshraghCoreDatabase = getCoreDatabase()
): express.Router {
  const router = express.Router();

  // Bootstrap ALL reference catalogs + live DB groups in one call
  router.get('/bootstrap', (_req, res) => {
    try {
      const catalogs = db.getAllReferenceCatalogs();
      const groups = db.listGroupsFromDb();
      res.json({
        catalogs,
        groups,
        syncedAt: new Date().toISOString(),
      });
    } catch (error) {
      sendInternalError(
        res,
        error,
        'خطا در بارگذاری کاتالوگ‌های مرجع از دیتابیس.',
        'CATALOG_BOOTSTRAP'
      );
    }
  });

  // Read single reference catalog
  router.get('/reference/:key', (req, res) => {
    try {
      const item = db.getReferenceCatalog(req.params.key);
      if (!item) {
        return sendError(res, 404, 'NOT_FOUND', 'کاتالوگ مرجع مورد نظر یافت نشد.');
      }
      return res.json(item);
    } catch (error) {
      return sendInternalError(res, error, 'خطا در خواندن کاتالوگ.', 'CATALOG_READ');
    }
  });

  // Update reference catalog in SQLite
  router.put('/reference/:key', (req, res) => {
    try {
      if (!isJsonObject(req.body)) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'بدنه درخواست کاتالوگ معتبر نیست.');
      }
      const body = req.body as { titleFa?: string; items?: unknown };
      db.upsertReferenceCatalog(req.params.key, body.titleFa || '', body.items ?? []);
      return res.json({ ok: true, key: req.params.key });
    } catch (error) {
      return sendInternalError(res, error, 'خطا در ذخیره کاتالوگ.', 'CATALOG_UPDATE');
    }
  });

  // List all groups from SQLite with real members & activities
  router.get('/groups', (_req, res) => {
    try {
      const groups = db.listGroupsFromDb();
      return res.json({ groups });
    } catch (error) {
      return sendInternalError(
        res,
        error,
        'خطا در خواندن فهرست گروه‌ها از دیتابیس.',
        'CATALOG_GROUPS_LIST'
      );
    }
  });

  // Resolve or auto-create a group by name from SQLite
  router.get('/groups/:name', (req, res) => {
    try {
      const name = decodeURIComponent(req.params.name || '').trim();
      if (!name) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'نام گروه مشخص نشده است.');
      }
      const group = db.ensureAndGetGroupByName(name);
      return res.json({ group });
    } catch (error) {
      return sendInternalError(
        res,
        error,
        'خطا در بازیابی پروفایل گروه از دیتابیس.',
        'CATALOG_GROUP_GET'
      );
    }
  });

  // Ensure/create a group in SQLite
  router.post('/groups', (req, res) => {
    try {
      const body = (isJsonObject(req.body) ? req.body : {}) as { name?: string };
      const name = String(body.name || '').trim();
      if (!name) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'نام گروه الزامی است.');
      }
      const group = db.ensureAndGetGroupByName(name);
      return res.status(201).json({ group });
    } catch (error) {
      return sendInternalError(
        res,
        error,
        'خطا در ثبت گروه جدید در دیتابیس.',
        'CATALOG_GROUP_CREATE'
      );
    }
  });

  // Save group header/avatar media directly into SQLite groups_registry
  router.put('/groups/:id/media', (req, res) => {
    try {
      if (!isJsonObject(req.body)) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'بدنه درخواست تصویر گروه معتبر نیست.');
      }
      const body = req.body as {
        headerDataUrl?: string | null;
        avatarDataUrl?: string | null;
      };
      const ok = db.updateGroupMedia(req.params.id, body);
      if (!ok) {
        return sendError(res, 404, 'NOT_FOUND', 'گروه مورد نظر در دیتابیس یافت نشد.');
      }
      return res.json({ ok: true });
    } catch (error) {
      return sendInternalError(
        res,
        error,
        'خطا در ذخیره تصویر گروه در دیتابیس.',
        'CATALOG_GROUP_MEDIA'
      );
    }
  });

  return router;
}
