import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { createAiActivityRouter } from './server/activity/ai-activity-router';
import { createAiModelsRouter } from './server/ai-models/router';
import {
  createAdminAnnouncementsRouter,
  createAnnouncementsRouter,
} from './server/announcements/router';
import { createOtpRouter } from './server/auth/otp-router';
import { createPasswordSessionRouter } from './server/auth/router';
import { createShahkarRouter } from './server/auth/shahkar-router';
import { createBaleAdminRouter } from './server/bale/admin-router';
import { dispatchBaleNotificationOutbox } from './server/bale/notification-outbox';
import { createBaleRouter } from './server/bale/router';
import { createCatalogRouter } from './server/catalog/router';
import { createDiagnosticsRouter } from './server/diagnostics/router';
import { createDirectMessagesRouter } from './server/direct-messages/router';
import { runExpiryReminderScan } from './server/evaluation-policy/expiry-dispatcher';
import { createEvaluationPolicyRouter } from './server/evaluation-policy/router';
import { createFeedbackRouter } from './server/feedback/router';
import { createGamificationRouter } from './server/gamification/router';
import { createHubServicesRouter } from './server/hub-services/router';
import { createOperationalRouter } from './server/ops/router';
import { createRoleDocumentsRouter } from './server/role-documents/router';
import { createRoleSkillsRouter } from './server/role-skills/router';
import { createShortLinksRouter } from './server/short-links/router';
import { createBaleMagicLinksRouter } from './server/short-links/bale-magic-router';
import { createSmartDossierRouter } from './server/smart-dossier/router';
import { createTsmsAdminRouter } from './server/sms/router';
import { createStateRouter } from './server/state/router';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use('/api', createOperationalRouter(__dirname));
app.use(
  '/api/diagnostics',
  express.json({ limit: '4kb' }),
  createDiagnosticsRouter()
);
app.use(express.json({ limit: '16mb' }));
app.use('/api/auth', createPasswordSessionRouter());
app.use('/api/auth', createOtpRouter());
app.use('/api/auth', createShahkarRouter());
app.use('/api/ai-models', createAiModelsRouter());
app.use('/api/bale', createBaleRouter());
app.use('/api/catalog', createCatalogRouter());
app.use('/api/direct-messages', createDirectMessagesRouter());
app.use('/api/feedback', createFeedbackRouter());
app.use('/api/evaluation-policy', createEvaluationPolicyRouter());
app.use('/api/smart-dossier', createSmartDossierRouter());
app.use('/r', createShortLinksRouter());
app.use('/l', createBaleMagicLinksRouter());
app.use('/api/gamification', createGamificationRouter());
app.use('/api/hub-services', createHubServicesRouter());
app.use('/api/role-skills', createRoleSkillsRouter());
app.use('/api/role-documents', createRoleDocumentsRouter());
app.use('/api/state', createStateRouter());
app.use('/api/admin/bale', createBaleAdminRouter());
app.use('/api/admin/tsms', createTsmsAdminRouter());
app.use('/api/admin/announcements', createAdminAnnouncementsRouter());
app.use('/api/announcements', createAnnouncementsRouter());
app.use('/api', createAiActivityRouter());

const PORT = Number(process.env.PORT) || 6500;

async function startServer() {
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const appVersion = fs
      .readFileSync(path.resolve(__dirname, 'APP_VERSION'), 'utf8')
      .trim();
    const buildId =
      process.env.GITHUB_SHA ||
      process.env.BUILD_ID ||
      'development';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      define: {
        __APP_VERSION__: JSON.stringify(appVersion),
        __APP_BUILD_ID__: JSON.stringify(buildId),
      },
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(`
const sheetsMap = new Map();
function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style && style.parentNode) {
    style.parentNode.removeChild(style);
    sheetsMap.delete(id);
  }
}
function createHotContext() {
  return {
    data: {},
    accept() {},
    prune() {},
    dispose() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
function injectQuery(url, queryToInject) {
  if (!url || (url[0] !== '.' && url[0] !== '/')) return url;
  const pathname = url.replace(/[?#].*$/, '');
  const search = url.includes('?') ? url.slice(url.indexOf('?') + 1).split('#')[0] : '';
  const hash = url.includes('#') ? url.slice(url.indexOf('#')) : '';
  return pathname + '?' + queryToInject + (search ? '&' + search : '') + hash;
}
class ErrorOverlay extends HTMLElement {}
export { ErrorOverlay, createHotContext, injectQuery, removeStyle, updateStyle };
`);
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.get('/sw.js', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Service-Worker-Allowed', '/');
      res.sendFile(path.join(distPath, 'sw.js'));
    });
    app.get('/manifest.webmanifest', (_req, res) => {
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distPath, 'manifest.webmanifest'));
    });
    app.use(express.static(distPath));
    app.get('/assets/*', (_req, res) => {
      res.status(404).end();
    });
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Eshragh server listening on http://0.0.0.0:${PORT}`);
    const dispatchNotifications = () => {
      void dispatchBaleNotificationOutbox().catch((error) => {
        console.error(
          'Bale notification outbox could not be processed.',
          error instanceof Error ? error.message : 'Unknown error'
        );
      });
    };
    dispatchNotifications();
    const notificationTimer = setInterval(dispatchNotifications, 5_000);
    notificationTimer.unref();

    // Periodic multi-stage validity expiry reminder scanner (10, 7, 3, 1, 0 days)
    const runExpiryCheck = () => {
      void runExpiryReminderScan().catch((error) => {
        console.error(
          'Expiry reminder scan failed.',
          error instanceof Error ? error.message : 'Unknown error'
        );
      });
    };
    setTimeout(runExpiryCheck, 15_000).unref();
    const expiryTimer = setInterval(runExpiryCheck, 30 * 60 * 1000);
    expiryTimer.unref();
  });
}

startServer();
