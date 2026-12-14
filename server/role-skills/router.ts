import express from 'express';
import { getRoleSkillsRepository } from './database';

export function createRoleSkillsRouter(): express.Router {
  const router = express.Router();
  const repo = getRoleSkillsRepository();

  router.get('/', (_req, res) => {
    try {
      const entries = repo.listEntries();
      const stats = repo.getStats(entries);
      const roleBank = repo.toRoleBankDataset(entries);
      res.json({ entries, stats, roleBank });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'خطا در خواندن جدول نقش-مهارت از دیتابیس.',
      });
    }
  });

  router.post('/', (req, res) => {
    try {
      const { role, domain, specialty, tendency, roleSkillTitle } = (req.body || {}) as {
        role?: string;
        domain?: string;
        specialty?: string;
        tendency?: string;
        roleSkillTitle?: string;
      };
      if (!role || !role.trim()) {
        res.status(400).json({ error: 'ستون «نقش» الزامی است.' });
        return;
      }
      const created = repo.createEntry({
        role,
        domain,
        specialty,
        tendency,
        roleSkillTitle,
      });
      const entries = repo.listEntries();
      res.status(201).json({
        entry: created,
        entries,
        stats: repo.getStats(entries),
        roleBank: repo.toRoleBankDataset(entries),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'خطا در ثبت ردیف جدید.',
      });
    }
  });

  router.patch('/:id', (req, res) => {
    try {
      const { id } = req.params;
      const patch = (req.body || {}) as {
        rowIndex?: number;
        role?: string;
        domain?: string;
        specialty?: string;
        tendency?: string;
        roleSkillTitle?: string;
      };
      const updated = repo.updateEntry(id, patch);
      if (!updated) {
        res.status(404).json({ error: 'ردیف مورد نظر در دیتابیس یافت نشد.' });
        return;
      }
      const entries = repo.listEntries();
      res.json({
        entry: updated,
        entries,
        stats: repo.getStats(entries),
        roleBank: repo.toRoleBankDataset(entries),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'خطا در بروزرسانی ردیف.',
      });
    }
  });

  router.put('/bulk', (req, res) => {
    try {
      const { updates } = (req.body || {}) as {
        updates?: Array<{
          id: string;
          role?: string;
          domain?: string;
          specialty?: string;
          tendency?: string;
          roleSkillTitle?: string;
        }>;
      };
      if (!Array.isArray(updates)) {
        res.status(400).json({ error: 'آرایه updates الزامی است.' });
        return;
      }
      const updatedCount = repo.bulkUpdateEntries(updates);
      const entries = repo.listEntries();
      res.json({
        updatedCount,
        entries,
        stats: repo.getStats(entries),
        roleBank: repo.toRoleBankDataset(entries),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'خطا در بروزرسانی گروهی.',
      });
    }
  });

  router.post('/import-csv', (req, res) => {
    try {
      const { csvText, replaceAll } = (req.body || {}) as {
        csvText?: string;
        replaceAll?: boolean;
      };
      if (!csvText || !csvText.trim()) {
        res.status(400).json({ error: 'محتوای CSV ارسال نشده است.' });
        return;
      }
      const entries = repo.importCsv(csvText, replaceAll !== false);
      res.json({
        entries,
        stats: repo.getStats(entries),
        roleBank: repo.toRoleBankDataset(entries),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'خطا در ورود فایل CSV.',
      });
    }
  });

  router.delete('/:id', (req, res) => {
    try {
      const ok = repo.deleteEntry(req.params.id);
      if (!ok) {
        res.status(404).json({ error: 'ردیف مورد نظر یافت نشد.' });
        return;
      }
      const entries = repo.listEntries();
      res.json({
        deleted: true,
        entries,
        stats: repo.getStats(entries),
        roleBank: repo.toRoleBankDataset(entries),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'خطا در حذف ردیف.',
      });
    }
  });

  router.post('/reset', (_req, res) => {
    try {
      const entries = repo.seedFromExcel();
      res.json({
        entries,
        stats: repo.getStats(entries),
        roleBank: repo.toRoleBankDataset(entries),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'خطا در بازنشانی جدول نقش-مهارت.',
      });
    }
  });

  return router;
}
