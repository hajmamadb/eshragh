import express from 'express';
import { getCoreDatabase } from '../database/core';

export function createCatalogRouter(): express.Router {
  const router = express.Router();
  const db = getCoreDatabase();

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
      res.status(500).json({
        error:
          error instanceof Error
            ? error.message
            : 'خطا در بارگذاری کاتالوگ‌های مرجع از دیتابیس.',
      });
    }
  });

  // Read single reference catalog
  router.get('/reference/:key', (req, res) => {
    try {
      const item = db.getReferenceCatalog(req.params.key);
      if (!item) {
        return res.status(404).json({ error: 'کاتالوگ مرجع مورد نظر یافت نشد.' });
      }
      return res.json(item);
    } catch (error) {
      return res.status(500).json({
        error: error instanceof Error ? error.message : 'خطا در خواندن کاتالوگ.',
      });
    }
  });

  // Update reference catalog in SQLite
  router.put('/reference/:key', (req, res) => {
    try {
      const body = (req.body || {}) as { titleFa?: string; items?: unknown };
      db.upsertReferenceCatalog(req.params.key, body.titleFa || '', body.items ?? []);
      return res.json({ ok: true, key: req.params.key });
    } catch (error) {
      return res.status(500).json({
        error: error instanceof Error ? error.message : 'خطا در ذخیره کاتالوگ.',
      });
    }
  });

  // List all groups from SQLite with real members & activities
  router.get('/groups', (_req, res) => {
    try {
      const groups = db.listGroupsFromDb();
      return res.json({ groups });
    } catch (error) {
      return res.status(500).json({
        error: error instanceof Error ? error.message : 'خطا در خواندن فهرست گروه‌ها از دیتابیس.',
      });
    }
  });

  // Resolve or auto-create a group by name from SQLite
  router.get('/groups/:name', (req, res) => {
    try {
      const name = decodeURIComponent(req.params.name || '').trim();
      if (!name) {
        return res.status(400).json({ error: 'نام گروه مشخص نشده است.' });
      }
      const group = db.ensureAndGetGroupByName(name);
      return res.json({ group });
    } catch (error) {
      return res.status(500).json({
        error: error instanceof Error ? error.message : 'خطا در بازیابی پروفایل گروه از دیتابیس.',
      });
    }
  });

  // Ensure/create a group in SQLite
  router.post('/groups', (req, res) => {
    try {
      const body = (req.body || {}) as { name?: string };
      const name = String(body.name || '').trim();
      if (!name) {
        return res.status(400).json({ error: 'نام گروه الزامی است.' });
      }
      const group = db.ensureAndGetGroupByName(name);
      return res.status(201).json({ group });
    } catch (error) {
      return res.status(500).json({
        error: error instanceof Error ? error.message : 'خطا در ثبت گروه جدید در دیتابیس.',
      });
    }
  });

  // Save group header/avatar media directly into SQLite groups_registry
  router.put('/groups/:id/media', (req, res) => {
    try {
      const body = (req.body || {}) as {
        headerDataUrl?: string | null;
        avatarDataUrl?: string | null;
      };
      const ok = db.updateGroupMedia(req.params.id, body);
      if (!ok) {
        return res.status(404).json({ error: 'گروه مورد نظر در دیتابیس یافت نشد.' });
      }
      return res.json({ ok: true });
    } catch (error) {
      return res.status(500).json({
        error: error instanceof Error ? error.message : 'خطا در ذخیره تصویر گروه در دیتابیس.',
      });
    }
  });

  return router;
}
