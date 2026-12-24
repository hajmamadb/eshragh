import express from 'express';
import { getRoleSkillsRepository, RoleSkillsSqliteRepository } from './database';
import { sendError, sendInternalError } from '../http/response';
import { isJsonObject } from '../http/validation';

export function createRoleSkillsRouter(
  repo: RoleSkillsSqliteRepository = getRoleSkillsRepository()
): express.Router {
  const router = express.Router();

  router.get('/', (_req, res) => {
    try {
      const entries = repo.listEntries();
      const stats = repo.getStats(entries);
      const roleBank = repo.toRoleBankDataset(entries);
      res.json({ entries, stats, roleBank });
    } catch (err) {
      sendInternalError(
        res,
        err,
        'خطا در خواندن جدول نقش-مهارت از دیتابیس.',
        'ROLE_SKILLS_LIST'
      );
    }
  });

  router.post('/', (req, res) => {
    try {
      const body = (isJsonObject(req.body) ? req.body : {}) as {
        role?: string;
        domain?: string;
        specialty?: string;
        tendency?: string;
        roleSkillTitle?: string;
      };
      const { role, domain, specialty, tendency, roleSkillTitle } = body;
      if (!role || !role.trim()) {
        sendError(res, 400, 'VALIDATION_ERROR', 'ستون «نقش» الزامی است.');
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
      sendInternalError(res, err, 'خطا در ثبت ردیف جدید.', 'ROLE_SKILLS_CREATE');
    }
  });

  router.patch('/:id', (req, res) => {
    try {
      const { id } = req.params;
      if (!isJsonObject(req.body)) {
        sendError(res, 400, 'VALIDATION_ERROR', 'بدنه درخواست بروزرسانی معتبر نیست.');
        return;
      }
      const patch = req.body as {
        rowIndex?: number;
        role?: string;
        domain?: string;
        specialty?: string;
        tendency?: string;
        roleSkillTitle?: string;
      };
      const updated = repo.updateEntry(id, patch);
      if (!updated) {
        sendError(res, 404, 'NOT_FOUND', 'ردیف مورد نظر در دیتابیس یافت نشد.');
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
      sendInternalError(res, err, 'خطا در بروزرسانی ردیف.', 'ROLE_SKILLS_PATCH');
    }
  });

  router.put('/bulk', (req, res) => {
    try {
      const { updates } = (isJsonObject(req.body) ? req.body : {}) as {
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
        sendError(res, 400, 'VALIDATION_ERROR', 'آرایه updates الزامی است.');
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
      sendInternalError(res, err, 'خطا در بروزرسانی گروهی.', 'ROLE_SKILLS_BULK');
    }
  });

  router.post('/import-csv', (req, res) => {
    try {
      const { csvText, replaceAll } = (isJsonObject(req.body) ? req.body : {}) as {
        csvText?: string;
        replaceAll?: boolean;
      };
      if (!csvText || !csvText.trim()) {
        sendError(res, 400, 'VALIDATION_ERROR', 'محتوای CSV ارسال نشده است.');
        return;
      }
      const entries = repo.importCsv(csvText, replaceAll !== false);
      res.json({
        entries,
        stats: repo.getStats(entries),
        roleBank: repo.toRoleBankDataset(entries),
      });
    } catch (err) {
      sendInternalError(res, err, 'خطا در ورود فایل CSV.', 'ROLE_SKILLS_IMPORT');
    }
  });

  router.delete('/:id', (req, res) => {
    try {
      const ok = repo.deleteEntry(req.params.id);
      if (!ok) {
        sendError(res, 404, 'NOT_FOUND', 'ردیف مورد نظر یافت نشد.');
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
      sendInternalError(res, err, 'خطا در حذف ردیف.', 'ROLE_SKILLS_DELETE');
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
      sendInternalError(
        res,
        err,
        'خطا در بازنشانی جدول نقش-مهارت.',
        'ROLE_SKILLS_RESET'
      );
    }
  });

  return router;
}
