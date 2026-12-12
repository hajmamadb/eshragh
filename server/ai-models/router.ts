import express from 'express';
import {
  AiModelCreateInput,
  AiModelUpdateInput,
  GAPGPT_DEFAULT_BASE_URL,
} from '../../src/types/ai-model';
import { discoverRemoteModels, testAiModelConnection } from './client';
import { getAiModelsRepository } from './database';

export function createAiModelsRouter(): express.Router {
  const router = express.Router();
  const repo = getAiModelsRepository();

  router.get('/', (_req, res) => {
    try {
      const records = repo.listRecords();
      res.json({
        models: repo.listPublicModels(),
        summary: repo.getSummary(records),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'خطا در خواندن فهرست مدل‌های هوش مصنوعی.',
      });
    }
  });

  router.post('/', (req, res) => {
    try {
      const body = (req.body || {}) as AiModelCreateInput;
      const created = repo.createModel(body);
      const records = repo.listRecords();
      res.status(201).json({
        model: created,
        models: repo.listPublicModels(),
        summary: repo.getSummary(records),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'خطا در افزودن مدل جدید.',
      });
    }
  });

  router.patch('/:id', (req, res) => {
    try {
      const { id } = req.params;
      const body = (req.body || {}) as AiModelUpdateInput;
      const updated = repo.updateModel(id, body);
      if (!updated) {
        res.status(404).json({ error: 'مدل مورد نظر در دیتابیس یافت نشد.' });
        return;
      }
      const records = repo.listRecords();
      res.json({
        model: updated,
        models: repo.listPublicModels(),
        summary: repo.getSummary(records),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'خطا در ویرایش تنظیمات مدل.',
      });
    }
  });

  router.patch('/:id/toggle', (req, res) => {
    try {
      const { id } = req.params;
      const { enabled } = (req.body || {}) as { enabled?: boolean };
      const existing = repo.getRecordById(id);
      if (!existing) {
        res.status(404).json({ error: 'مدل مورد نظر یافت نشد.' });
        return;
      }
      const nextEnabled = enabled !== undefined ? Boolean(enabled) : !existing.enabled;
      const updated = repo.updateModel(id, { enabled: nextEnabled });
      const records = repo.listRecords();
      res.json({
        model: updated,
        models: repo.listPublicModels(),
        summary: repo.getSummary(records),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'خطا در تغییر وضعیت فعال/غیرفعال مدل.',
      });
    }
  });

  router.post('/:id/default', (req, res) => {
    try {
      const { id } = req.params;
      const updated = repo.setDefaultModel(id);
      if (!updated) {
        res.status(404).json({ error: 'مدل مورد نظر یافت نشد.' });
        return;
      }
      const records = repo.listRecords();
      res.json({
        model: updated,
        models: repo.listPublicModels(),
        summary: repo.getSummary(records),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'خطا در تنظیم مدل پیش‌فرض.',
      });
    }
  });

  router.delete('/:id', (req, res) => {
    try {
      const { id } = req.params;
      const deleted = repo.deleteModel(id);
      if (!deleted) {
        res.status(404).json({ error: 'مدل مورد نظر یافت نشد.' });
        return;
      }
      const records = repo.listRecords();
      res.json({
        deleted: true,
        models: repo.listPublicModels(),
        summary: repo.getSummary(records),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'خطا در حذف مدل.',
      });
    }
  });

  router.post('/:id/test', async (req, res) => {
    try {
      const { id } = req.params;
      const record = repo.getRecordById(id);
      if (!record) {
        res.status(404).json({ error: 'مدل مورد نظر یافت نشد.' });
        return;
      }
      const result = await testAiModelConnection(record);
      repo.recordTestResult(id, result.ok ? 'ok' : 'error', result.message);
      const records = repo.listRecords();
      res.json({
        result,
        models: repo.listPublicModels(),
        summary: repo.getSummary(records),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'خطا در اجرای تست اتصال مدل.',
      });
    }
  });

  router.post('/discover', async (req, res) => {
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
        baseUrl: resolvedBase,
        count: discovered.length,
        models: discovered,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'خطا در دریافت لیست مدل‌ها از درگاه.',
      });
    }
  });

  return router;
}
