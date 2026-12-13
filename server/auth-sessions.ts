import { createHash, randomBytes } from 'crypto';
import { Request, Response } from 'express';
import { getCoreDatabase } from './database/core';

const SESSION_COOKIE = 'eshragh_role_document_session';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const SESSION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

function getSessionToken(req: Request): string {
  const cookieHeader = req.headers.cookie || '';
  const cookie = cookieHeader
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${SESSION_COOKIE}=`));
  const token = cookie?.slice(SESSION_COOKIE.length + 1) || '';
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

  const cookieParts = [
    `${SESSION_COOKIE}=${token}`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/api/role-documents',
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
    `Expires=${expiresAt.toUTCString()}`,
  ];
  if (process.env.NODE_ENV === 'production') cookieParts.push('Secure');
  res.append('Set-Cookie', cookieParts.join('; '));
}

export function getOtpVerifiedPhone(req: Request): string | null {
  const token = getSessionToken(req);
  if (!token) return null;
  return getCoreDatabase().getAuthSession(hashSessionToken(token))?.phone || null;
}

export function revokeOtpVerifiedSession(req: Request, res: Response): void {
  const token = getSessionToken(req);
  if (token) getCoreDatabase().deleteAuthSession(hashSessionToken(token));
  const cookieParts = [
    `${SESSION_COOKIE}=`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/api/role-documents',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
  ];
  if (process.env.NODE_ENV === 'production') cookieParts.push('Secure');
  res.append('Set-Cookie', cookieParts.join('; '));
}
