import { createHash, randomBytes } from 'crypto';
import { Request, Response } from 'express';
import { getCoreDatabase } from './database/core';
import type { EshraghCoreDatabase } from './database/core';

const ROLE_DOCUMENT_SESSION_COOKIE = 'eshragh_role_document_session';
const MESSAGING_SESSION_COOKIE = 'eshragh_messaging_session';
const SYSTEM_ADMIN_SESSION_COOKIE = 'eshragh_system_admin_session';
const APP_SESSION_COOKIE = 'eshragh_app_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const SESSION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

function getSessionToken(req: Request, cookieName: string): string {
  const cookieHeader = req.headers.cookie || '';
  const cookie = cookieHeader
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${cookieName}=`));
  const token = cookie?.slice(cookieName.length + 1) || '';
  return SESSION_TOKEN_PATTERN.test(token) ? token : '';
}

function hashSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function issueOtpVerifiedSession(res: Response, phone: string): void {
  const token = randomBytes(32).toString('base64url');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
  getCoreDatabase().createAuthSession(
    hashSessionToken(token),
    phone,
    now.toISOString(),
    expiresAt.toISOString()
  );

  for (const [cookieName, cookiePath] of [
    [ROLE_DOCUMENT_SESSION_COOKIE, '/api/role-documents'],
    [MESSAGING_SESSION_COOKIE, '/api/direct-messages'],
    [SYSTEM_ADMIN_SESSION_COOKIE, '/api/admin/announcements'],
    [APP_SESSION_COOKIE, '/api'],
  ]) {
    const cookieParts = [
      `${cookieName}=${token}`,
      'HttpOnly',
      'SameSite=Lax',
      `Path=${cookiePath}`,
      `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
      `Expires=${expiresAt.toUTCString()}`,
    ];
    if (process.env.NODE_ENV === 'production') cookieParts.push('Secure');
    res.append('Set-Cookie', cookieParts.join('; '));
  }
}

export function issuePasswordVerifiedSession(
  res: Response,
  phone: string,
  db: EshraghCoreDatabase = getCoreDatabase()
): void {
  const token = randomBytes(32).toString('base64url');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
  db.createAuthSession(
    hashSessionToken(token),
    phone,
    now.toISOString(),
    expiresAt.toISOString()
  );

  for (const [cookieName, cookiePath] of [
    [ROLE_DOCUMENT_SESSION_COOKIE, '/api/role-documents'],
    [MESSAGING_SESSION_COOKIE, '/api/direct-messages'],
    [SYSTEM_ADMIN_SESSION_COOKIE, '/api/admin/announcements'],
    [APP_SESSION_COOKIE, '/api'],
  ]) {
    const cookieParts = [
      `${cookieName}=${token}`,
      'HttpOnly',
      'SameSite=Lax',
      `Path=${cookiePath}`,
      `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
      `Expires=${expiresAt.toUTCString()}`,
    ];
    if (process.env.NODE_ENV === 'production') cookieParts.push('Secure');
    res.append('Set-Cookie', cookieParts.join('; '));
  }
}

export function getOtpVerifiedPhone(req: Request): string | null {
  const token = getSessionToken(req, ROLE_DOCUMENT_SESSION_COOKIE);
  if (!token) return null;
  return getCoreDatabase().getAuthSession(hashSessionToken(token))?.phone || null;
}

export function getMessagingVerifiedPhone(
  req: Request,
  db: EshraghCoreDatabase = getCoreDatabase()
): string | null {
  for (const cookieName of [MESSAGING_SESSION_COOKIE, APP_SESSION_COOKIE]) {
    const token = getSessionToken(req, cookieName);
    if (!token) continue;
    const phone = db.getAuthSession(hashSessionToken(token))?.phone;
    if (phone) return phone;
  }
  return null;
}

export function getAuthenticatedAppPhone(
  req: Request,
  db: EshraghCoreDatabase = getCoreDatabase()
): string | null {
  const token = getSessionToken(req, APP_SESSION_COOKIE);
  if (!token) return null;
  return db.getAuthSession(hashSessionToken(token))?.phone || null;
}

export function getSystemAdminVerifiedPhone(
  req: Request,
  db: EshraghCoreDatabase = getCoreDatabase()
): string | null {
  // Always prioritize the current active app session cookie so a stale
  // path-scoped cookie from a previously logged-in account cannot shadow it.
  for (const cookieName of [APP_SESSION_COOKIE, SYSTEM_ADMIN_SESSION_COOKIE]) {
    const token = getSessionToken(req, cookieName);
    if (!token) continue;
    const phone = db.getAuthSession(hashSessionToken(token))?.phone;
    if (phone) return phone;
  }
  return null;
}

export function revokeAuthenticatedSession(
  req: Request,
  res: Response,
  db: EshraghCoreDatabase = getCoreDatabase()
): void {
  const tokens = new Set([
    getSessionToken(req, ROLE_DOCUMENT_SESSION_COOKIE),
    getSessionToken(req, MESSAGING_SESSION_COOKIE),
    getSessionToken(req, SYSTEM_ADMIN_SESSION_COOKIE),
    getSessionToken(req, APP_SESSION_COOKIE),
  ]);
  for (const token of tokens) {
    if (token) db.deleteAuthSession(hashSessionToken(token));
  }
  for (const [cookieName, cookiePath] of [
    [ROLE_DOCUMENT_SESSION_COOKIE, '/api/role-documents'],
    [MESSAGING_SESSION_COOKIE, '/api/direct-messages'],
    [SYSTEM_ADMIN_SESSION_COOKIE, '/api/admin/announcements'],
    [APP_SESSION_COOKIE, '/api'],
  ]) {
    const cookieParts = [
      `${cookieName}=`,
      'HttpOnly',
      'SameSite=Lax',
      `Path=${cookiePath}`,
      'Max-Age=0',
      'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
    ];
    if (process.env.NODE_ENV === 'production') cookieParts.push('Secure');
    res.append('Set-Cookie', cookieParts.join('; '));
  }
}
