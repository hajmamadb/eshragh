import express from 'express';
import {
  HUB_SERVICE_CATEGORIES,
  HubServiceCategoryKey,
  HubServiceKind,
  HubServiceRequestStatus,
  HubServiceStatus,
} from '../../src/types/hub-services';
import { sendError, sendInternalError } from '../http/response';
import { getHubServicesRepository, HubServicesSqliteRepository } from './database';

const VALID_CATEGORIES = new Set<string>(HUB_SERVICE_CATEGORIES.map((c) => c.key));
const VALID_KINDS = new Set<string>(['space', 'service']);
const VALID_STATUSES = new Set<string>(['active', 'full', 'inactive']);
const VALID_REQ_STATUSES = new Set<string>(['pending', 'approved', 'rejected']);

function normalizeStringArray(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  return input
    .map((x) => (typeof x === 'string' ? x.trim() : ''))
    .filter((x) => x.length > 0 && x.length <= 120)
    .slice(0, 20);
}

export function createHubServicesRouter(
  repo?: HubServicesSqliteRepository
): express.Router {
  const router = express.Router();
  const db = repo || getHubServicesRepository();

  router.get('/', (req, res) => {
    try {
      const includeInactive = req.query.includeInactive === '1' || req.query.includeInactive === 'true';
      res.setHeader('Cache-Control', 'no-store');
      return res.json({
        ok: true,
        services: db.listServices(includeInactive),
      });
    } catch (error) {
      return sendInternalError(res, error, 'خطا در دریافت فهرست خدمات اشراق.', 'HUB_SERVICES_LIST');
    }
  });

  router.post('/', (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const title = String(body.title || '').trim();
      const description = String(body.description || '').trim();
      const kind = String(body.kind || 'service');
      const category = String(body.category || 'other');
      const status = String(body.status || 'active');

      if (!title || title.length > 140) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'عنوان خدمت الزامی است و حداکثر ۱۴۰ کاراکتر می‌تواند باشد.');
      }
      if (!description || description.length > 2000) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'توضیحات خدمت الزامی است.');
      }
      if (!VALID_KINDS.has(kind)) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'نوع خدمت معتبر نیست.');
      }
      if (!VALID_CATEGORIES.has(category)) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'دسته‌بندی خدمت معتبر نیست.');
      }
      if (!VALID_STATUSES.has(status)) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'وضعیت خدمت معتبر نیست.');
      }

      const saved = db.upsertService({
        id: typeof body.id === 'string' ? body.id.trim() : undefined,
        title,
        kind: kind as HubServiceKind,
        category: category as HubServiceCategoryKey,
        description,
        costPoints: Math.max(0, Math.round(Number(body.costPoints) || 0)),
        costPrefix: typeof body.costPrefix === 'string' ? body.costPrefix.slice(0, 20) : '',
        capacityLabel: typeof body.capacityLabel === 'string' ? body.capacityLabel.slice(0, 40) : '',
        tags: normalizeStringArray(body.tags),
        equipmentOptions: normalizeStringArray(body.equipmentOptions),
        deliveryEstimate: typeof body.deliveryEstimate === 'string' ? body.deliveryEstimate.slice(0, 80) : '',
        addonNote: typeof body.addonNote === 'string' ? body.addonNote.slice(0, 120) : '',
        status: status as HubServiceStatus,
        sortOrder: Number.isFinite(Number(body.sortOrder)) ? Math.round(Number(body.sortOrder)) : 100,
      });

      return res.json({ ok: true, service: saved });
    } catch (error) {
      return sendInternalError(res, error, 'خطا در ذخیره خدمت.', 'HUB_SERVICES_SAVE');
    }
  });

  router.delete('/:id', (req, res) => {
    try {
      const id = String(req.params.id || '').trim();
      if (!id) return sendError(res, 400, 'VALIDATION_ERROR', 'شناسه خدمت معتبر نیست.');
      const deleted = db.deleteService(id);
      if (!deleted) return sendError(res, 404, 'NOT_FOUND', 'خدمت موردنظر پیدا نشد.');
      return res.json({ ok: true });
    } catch (error) {
      return sendInternalError(res, error, 'خطا در حذف خدمت.', 'HUB_SERVICES_DELETE');
    }
  });

  router.get('/requests', (req, res) => {
    try {
      const userId = typeof req.query.userId === 'string' ? req.query.userId.trim() : '';
      res.setHeader('Cache-Control', 'no-store');
      return res.json({
        ok: true,
        requests: db.listRequests(userId || undefined),
      });
    } catch (error) {
      return sendInternalError(res, error, 'خطا در دریافت درخواست‌های خدمت.', 'HUB_SERVICE_REQ_LIST');
    }
  });

  router.post('/requests', (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const serviceId = String(body.serviceId || '').trim();
      const userId = String(body.userId || '').trim();
      const userFullName = String(body.userFullName || '').trim();

      if (!serviceId || !userId) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'اطلاعات خدمت یا کاربر ناقص است.');
      }

      const created = db.createRequest({
        serviceId,
        userId,
        userFullName: userFullName || 'کاربر اشراق',
        userPhone: typeof body.userPhone === 'string' ? body.userPhone.slice(0, 32) : '',
        selectedOptions: normalizeStringArray(body.selectedOptions),
        preferredSchedule:
          typeof body.preferredSchedule === 'string' ? body.preferredSchedule.slice(0, 140) : '',
        notes: typeof body.notes === 'string' ? body.notes.slice(0, 1000) : '',
      });

      if (!created) {
        return sendError(
          res,
          400,
          'SERVICE_UNAVAILABLE',
          'این خدمت در حال حاضر فعال نیست یا ظرفیت آن تکمیل شده است.'
        );
      }

      return res.json({ ok: true, request: created });
    } catch (error) {
      return sendInternalError(res, error, 'خطا در ثبت درخواست خدمت.', 'HUB_SERVICE_REQ_CREATE');
    }
  });

  router.patch('/requests/:id', (req, res) => {
    try {
      const id = String(req.params.id || '').trim();
      const body = (req.body || {}) as Record<string, unknown>;
      const status = String(body.status || '');
      if (!id || !VALID_REQ_STATUSES.has(status)) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'وضعیت درخواست معتبر نیست.');
      }
      const updated = db.updateRequestStatus(
        id,
        status as HubServiceRequestStatus,
        typeof body.adminNote === 'string' ? body.adminNote.slice(0, 500) : ''
      );
      if (!updated) return sendError(res, 404, 'NOT_FOUND', 'درخواست موردنظر پیدا نشد.');
      return res.json({ ok: true, request: updated });
    } catch (error) {
      return sendInternalError(res, error, 'خطا در به‌روزرسانی وضعیت درخواست.', 'HUB_SERVICE_REQ_UPDATE');
    }
  });

  return router;
}
