import express from 'express';
import { EshraghCoreDatabase, getCoreDatabase } from '../database/core';
import { sendError } from '../http/response';

export function createShortLinksRouter(
  db: EshraghCoreDatabase = getCoreDatabase()
): express.Router {
  const router = express.Router();

  router.get('/:code', (req, res) => {
    const code = String(req.params.code || '').trim();
    if (!code || !/^[A-Za-z0-9_-]{3,32}$/.test(code)) {
      sendError(res, 404, 'NOT_FOUND', 'لینک کوتاه معتبر نیست.');
      return;
    }
    const targetUrl = db.resolveShortLink(code);
    if (!targetUrl) {
      res.redirect(302, '/my-page');
      return;
    }
    res.redirect(302, targetUrl);
  });

  return router;
}
