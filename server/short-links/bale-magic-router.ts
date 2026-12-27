import express from 'express';
import { issuePasswordVerifiedSession } from '../auth-sessions';
import { EshraghCoreDatabase, getCoreDatabase } from '../database/core';

const LINK_PREVIEW_BOT_PATTERN =
  /Bale|TelegramBot|WhatsApp|Slackbot|Twitterbot|facebookexternalhit|Discordbot|LinkedInBot|Googlebot|bingbot|crawler|spider|preview|curl|wget|python-requests/i;

function appendAutoLoginFlag(targetPath: string): string {
  const clean = targetPath.startsWith('/') && !targetPath.startsWith('//') ? targetPath : '/dashboard';
  const [pathAndQuery, hashPart] = clean.split('#', 2);
  const sep = pathAndQuery.includes('?') ? '&' : '?';
  return `${pathAndQuery}${sep}bale_auto=1${hashPart ? `#${hashPart}` : ''}`;
}

export function createBaleMagicLinksRouter(
  db: EshraghCoreDatabase = getCoreDatabase()
): express.Router {
  const router = express.Router();

  router.get('/:code', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');

    const ua = String(req.get('user-agent') || '');
    // Do NOT consume magic links or issue cookies for link-preview crawlers or HEAD requests
    if (req.method === 'HEAD' || LINK_PREVIEW_BOT_PATTERN.test(ua)) {
      res
        .status(200)
        .type('text/html; charset=utf-8')
        .send(
          '<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>سامانه اشراق</title></head><body>مشاهده پیام در سامانه اشراق</body></html>'
        );
      return;
    }

    const code = String(req.params.code || '').trim();
    const result = db.consumeBaleMagicShortLink(code);
    if (!result.ok) {
      res.redirect(302, `/auth?bale_link=${encodeURIComponent(result.reason)}`);
      return;
    }

    // Issue verified HTTP-only session cookies for the Bale-authenticated user
    issuePasswordVerifiedSession(res, result.phone, db);
    res.redirect(302, appendAutoLoginFlag(result.targetPath));
  });

  return router;
}
