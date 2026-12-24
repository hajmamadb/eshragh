import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { getAiModelsRepository } from '../ai-models/database';

export function createOperationalRouter(rootDir: string): express.Router {
  const router = express.Router();

  router.get('/app-version', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    try {
      if (process.env.NODE_ENV !== 'production') {
        const version = fs.readFileSync(path.resolve(rootDir, 'APP_VERSION'), 'utf8').trim();
        if (!/^mb_\d{3}\.\d{2}\.\d+$/.test(version)) throw new Error('Application version is invalid.');
        res.json({ version, buildId: process.env.GITHUB_SHA || process.env.BUILD_ID || 'development' });
        return;
      }
      const info = JSON.parse(fs.readFileSync(path.resolve(rootDir, 'dist', 'build-info.json'), 'utf8')) as { version?: unknown; buildId?: unknown };
      if (typeof info.version !== 'string' || !/^mb_\d{3}\.\d{2}\.\d+$/.test(info.version) || typeof info.buildId !== 'string' || !/^[A-Za-z0-9._-]{1,128}$/.test(info.buildId)) throw new Error('Build metadata is invalid.');
      res.json({ version: info.version, buildId: info.buildId });
    } catch (error) {
      console.error('Application metadata could not be loaded.', error instanceof Error ? error.message : 'Unknown error');
      res.status(503).json({ ok: false });
    }
  });

  router.get('/health', (_req, res) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    const aiSummary = getAiModelsRepository().getSummary();
    const hasManagedAi = aiSummary.readyCount > 0;
    res.json({
      ok: true,
      aiConfigured: Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY') || hasManagedAi,
      fallbackEngineReady: true,
      geminiConfigured: Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY'),
      ismcConfigured: hasManagedAi,
      ismcModel: aiSummary.defaultModelId || '',
      activeModel: aiSummary.defaultModelId,
      activeModelName: aiSummary.defaultModelName,
      activeProvider: aiSummary.defaultProvider,
      enabledModelsCount: aiSummary.enabledCount,
      readyModelsCount: aiSummary.readyCount,
      qwen38Enabled: aiSummary.qwen38Enabled,
      shahkarConfigured: Boolean(process.env.SHAHKAR_API_URL?.trim() && process.env.SHAHKAR_API_TOKEN?.trim()),
    });
  });
  return router;
}
