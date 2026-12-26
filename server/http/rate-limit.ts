import type { Request, RequestHandler } from 'express';
import { sendError } from './response';

export interface RateLimitOptions {
  bucketName: string;
  windowMs: number;
  maxRequests: number;
  messageFa?: string;
  keyGenerator?: (req: Request) => string;
}

interface BucketEntry {
  timestamps: number[];
}

export function createSlidingWindowRateLimiter(options: RateLimitOptions): RequestHandler & {
  reset: () => void;
} {
  const store = new Map<string, BucketEntry>();
  const { bucketName, windowMs, maxRequests } = options;
  const messageFa =
    options.messageFa ||
    'تعداد درخواست‌های شما بیش از حد مجاز است. لطفاً کمی بعد دوباره تلاش کنید.';

  const handler: RequestHandler = (req, res, next) => {
    const now = Date.now();
    const key = options.keyGenerator
      ? options.keyGenerator(req)
      : `${bucketName}:${req.ip || req.socket?.remoteAddress || 'unknown'}`;

    const entry = store.get(key) || { timestamps: [] };
    entry.timestamps = entry.timestamps.filter((ts) => now - ts < windowMs);

    if (entry.timestamps.length >= maxRequests) {
      const oldest = entry.timestamps[0] || now;
      const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      sendError(res, 429, 'RATE_LIMIT_EXCEEDED', messageFa, {
        details: { bucket: bucketName, retryAfterSeconds: retryAfterSec },
      });
      return;
    }

    entry.timestamps.push(now);
    store.set(key, entry);

    // Opportunistic cleanup to keep memory bounded
    if (store.size > 5000) {
      for (const [k, v] of store.entries()) {
        if (v.timestamps.length === 0 || now - v.timestamps[v.timestamps.length - 1] >= windowMs) {
          store.delete(k);
        }
      }
    }

    next();
  };

  const wrapped = handler as RequestHandler & { reset: () => void };
  wrapped.reset = () => store.clear();
  return wrapped;
}
