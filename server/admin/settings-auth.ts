import crypto from 'crypto';
import { Request } from 'express';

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

export function isAuthorizedForSystemAnnouncements(req: Request): boolean {
  const configuredToken = process.env.TSMS_ADMIN_TOKEN?.trim();
  const suppliedToken = req.header('authorization')?.replace(/^Bearer\s+/i, '').trim();
  if (!configuredToken || !suppliedToken) return false;
  const expected = Buffer.from(configuredToken);
  const supplied = Buffer.from(suppliedToken);
  return expected.length === supplied.length && crypto.timingSafeEqual(expected, supplied);
}
