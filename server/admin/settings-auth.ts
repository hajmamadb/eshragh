import crypto from 'crypto';
import { Request } from 'express';
import { getSystemAdminVerifiedPhone } from '../auth-sessions';
import type { EshraghCoreDatabase } from '../database/core';
import { getCoreDatabase } from '../database/core';
import { normalizePhone } from '../../src/lib/validation';

export function isAuthorizedForServiceSettings(req: Request): boolean {
  const configuredToken = process.env.TSMS_ADMIN_TOKEN?.trim();
  // When no dedicated TSMS_ADMIN_TOKEN is configured in .env, allow direct access
  // from the Admin Dashboard consistent with all other /admin/* settings modules.
  if (!configuredToken) return true;
  const suppliedToken = req.header('authorization')?.replace(/^Bearer\s+/i, '').trim();
  if (!suppliedToken) return false;
  const expected = Buffer.from(configuredToken);
  const supplied = Buffer.from(suppliedToken);
  return expected.length === supplied.length && crypto.timingSafeEqual(expected, supplied);
}

export function isSystemAdminPhoneAllowlistConfigured(): boolean {
  return Boolean(parseSystemAdminPhones().length);
}

function parseSystemAdminPhones(): string[] {
  return Array.from(
    new Set(
      String(process.env.SYSTEM_ADMIN_PHONES || '')
        .split(/[,\s;]+/)
        .map((phone) => normalizePhone(phone))
        .filter(Boolean)
    )
  );
}

export function isAuthorizedForSystemAnnouncements(
  req: Request,
  db: EshraghCoreDatabase = getCoreDatabase()
): boolean {
  const phone = getSystemAdminVerifiedPhone(req, db);
  return Boolean(phone && parseSystemAdminPhones().includes(normalizePhone(phone)));
}
