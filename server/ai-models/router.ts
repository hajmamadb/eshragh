import express from 'express';
import {
  AiModelCreateInput,
  AiModelUpdateInput,
  GAPGPT_DEFAULT_BASE_URL,
} from '../../src/types/ai-model';
import { discoverRemoteModels, testAiModelConnection } from './client';
import { getAiModelsRepository } from './database';
import { requireAccess } from '../auth/access-matrix';
import { EshraghCoreDatabase, getCoreDatabase } from '../database/core';
import { sendError, sendInternalError } from '../http/response';
import { requireJsonObject, ValidationError } from '../http/validation';

export function createAiModelsRouter(
  db: EshraghCoreDatabase = getCoreDatabase()
): express.Router {
  const router = express.Router();
  const repo = getAiModelsRepository();
  const requireAdmin = requireAccess('admin', () => db);

  // All AI model routes require an authenticated admin session (default-closed)
  router.use(requireAdmin);

  router.get('/', (_req, res) => {
    try {
      const records = repo.listRecords();
      res.json({
        ok: true,
        models: repo.listPublicModels(),
        summary: repo.getSummary(records),
      });
    } catch (err) {
      sendInternalError(res, err, 'خطا در خواندن فهرست مدل‌های هوش مصنوعی.', 'AI_MODELS');
    }
  });

  router.post('/', (req, res) => {
    try {
      const body = requireJsonObject(req.body, 'اطلاعات مدل') as unknown as AiModelCreateInput;
      const created = repo.createModel(body);
      const records = repo.listRecords();
      res.status(201).json({
        ok: true,
        model: created,
        models: repo.listPublicModels(),
        summary: repo.getSummary(records),
      });
    } catch (err) {
      if (err instanceof ValidationError) {
        sendError(res, 400, err.code, err.message, { details: err.details });
        return;
      }
      sendError(res, 400, 'VALIDATION_ERROR', err instanceof Error ? err.message : 'خطا در افزودن مدل جدید.');
    }
  });

  router.patch('/:id', (req, res) => {
    try {
      const { id } = req.params;
      const body = requireJsonObject(req.body, 'اطلاعات بروزرسانی مدل') as unknown as AiModelUpdateInput;
      const updated = repo.updateModel(id, body);
      if (!updated) {
        sendError(res, 404, 'NOT_FOUND', 'مدل مورد نظر در دیتابیس یافت نشد.');
        return;
      }
      const records = repo.listRecords();
      res.json({
        ok: true,
        model: updated,
        models: repo.listPublicModels(),
        summary: repo.getSummary(records),
      });
    } catch (err) {
      if (err instanceof ValidationError) {
        sendError(res, 400, err.code, err.message, { details: err.details });
        return;
      }
      sendError(res, 400, 'VALIDATION_ERROR', err instanceof Error ? err.message : 'خطا در ویرایش تنظیمات مدل.');
    }
  });

  router.patch('/:id/toggle', requireAdmin, (req, res) => {
    try {
      const { id } = req.params;
      const { enabled } = (req.body || {}) as { enabled?: boolean };
      const existing = repo.getRecordById(id);
      if (!existing) {
        sendError(res, 404, 'NOT_FOUND', 'مدل مورد نظر یافت نشد.');
        return;
      }
      const nextEnabled = enabled !== undefined ? Boolean(enabled) : !existing.enabled;
      const updated = repo.updateModel(id, { enabled: nextEnabled });
      const records = repo.listRecords();
      res.json({
        ok: true,
        model: updated,
        models: repo.listPublicModels(),
        summary: repo.getSummary(records),
      });
    } catch (err) {
      sendError(res, 400, 'VALIDATION_ERROR', err instanceof Error ? err.message : 'خطا در تغییر وضعیت فعال/غیرفعال مدل.');
    }
  });

  router.post('/:id/default', requireAdmin, (req, res) => {
    try {
      const { id } = req.params;
      const updated = repo.setDefaultModel(id);
      if (!updated) {
        sendError(res, 404, 'NOT_FOUND', 'مدل مورد نظر یافت نشد.');
        return;
      }
      const records = repo.listRecords();
      res.json({
        ok: true,
        model: updated,
        models: repo.listPublicModels(),
        summary: repo.getSummary(records),
      });
    } catch (err) {
      sendError(res, 400, 'VALIDATION_ERROR', err instanceof Error ? err.message : 'خطا در تنظیم مدل پیش‌فرض.');
    }
  });

  router.delete('/:id', requireAdmin, (req, res) => {
    try {
      const { id } = req.params;
      const deleted = repo.deleteModel(id);
      if (!deleted) {
        sendError(res, 404, 'NOT_FOUND', 'مدل مورد نظر یافت نشد.');
        return;
      }
      const records = repo.listRecords();
      res.json({
        ok: true,
        deleted: true,
        models: repo.listPublicModels(),
        summary: repo.getSummary(records),
      });
    } catch (err) {
      sendError(res, 400, 'VALIDATION_ERROR', err instanceof Error ? err.message : 'خطا در حذف مدل.');
    }
  });

  router.post('/:id/test', requireAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      const record = repo.getRecordById(id);
      if (!record) {
        sendError(res, 404, 'NOT_FOUND', 'مدل مورد نظر یافت نشد.');
        return;
      }
      const result = await testAiModelConnection(record);
      repo.recordTestResult(id, result.ok ? 'ok' : 'error', result.message);
      const records = repo.listRecords();
      res.json({
        ok: true,
        result,
        models: repo.listPublicModels(),
        summary: repo.getSummary(records),
      });
    } catch (err) {
      sendInternalError(res, err, 'خطا در اجرای تست اتصال مدل.', 'AI_MODELS_TEST');
    }
  });

  router.post('/discover', requireAdmin, async (req, res) => {
    try {
      const { baseUrl, apiKey, modelRecordId } = (req.body || {}) as {
        baseUrl?: string;
        apiKey?: string;
        modelRecordId?: string;
      };
      let resolvedBase = baseUrl?.trim() || GAPGPT_DEFAULT_BASE_URL;
      let resolvedKey = apiKey?.trim() || '';

      if (modelRecordId) {
        const existing = repo.getRecordById(modelRecordId);
        if (existing) {
          if (!baseUrl?.trim()) resolvedBase = existing.baseUrl;
          if (!resolvedKey) resolvedKey = existing.apiKey;
        }
      }

      const discovered = await discoverRemoteModels(resolvedBase, resolvedKey);
      res.json({
        ok: true,
        baseUrl: resolvedBase,
        count: discovered.length,
        models: discovered,
      });
    } catch (err) {
      sendError(res, 400, 'VALIDATION_ERROR', err instanceof Error ? err.message : 'خطا در دریافت لیست مدل‌ها از درگاه.');
    }
  });

  return router;
}
