import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { getAiModelsRepository } from '../ai-models/database';
import { sendError } from '../http/response';

export const APP_VERSION_RE = /^mb_\d{3}\.\d{2}\.\d+$/;
export const COMMIT_SHA_RE = /^[0-9a-f]{40}$/i;

export function isValidCommitSha(value: unknown): value is string {
  return typeof value === 'string' && COMMIT_SHA_RE.test(value.trim());
}

export function readBuildMetadata(
  rootDir: string,
  nodeEnv: string = process.env.NODE_ENV || 'development'
): { version: string; buildId: string } {
  if (nodeEnv !== 'production') {
    const version = fs.readFileSync(path.resolve(rootDir, 'APP_VERSION'), 'utf8').trim();
    if (!APP_VERSION_RE.test(version)) {
      throw new Error('Application version is invalid.');
    }
    const envSha = (process.env.GITHUB_SHA || process.env.BUILD_ID || '').trim();
    return {
      version,
      buildId: isValidCommitSha(envSha) ? envSha.toLowerCase() : 'development',
    };
  }

  const info = JSON.parse(
    fs.readFileSync(path.resolve(rootDir, 'dist', 'build-info.json'), 'utf8')
  ) as { version?: unknown; buildId?: unknown };

  if (
    typeof info.version !== 'string' ||
    !APP_VERSION_RE.test(info.version) ||
    !isValidCommitSha(info.buildId)
  ) {
    throw new Error('Production build metadata is invalid (expected 40-char commit SHA).');
  }

  return {
    version: info.version,
    buildId: info.buildId.trim().toLowerCase(),
  };
}

export function createOperationalRouter(rootDir: string): express.Router {
  const router = express.Router();

  router.get('/app-version', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    try {
      const metadata = readBuildMetadata(rootDir, process.env.NODE_ENV);
      res.json(metadata);
    } catch (error) {
      console.error(
        'Application metadata could not be loaded.',
        error instanceof Error ? error.message : 'Unknown error'
      );
      sendError(
        res,
        503,
        'SERVICE_UNAVAILABLE',
        'اطلاعات نسخه و شناسه بیلد معتبر نیست.'
      );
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
      shahkarConfigured: Boolean(
        process.env.SHAHKAR_API_URL?.trim() && process.env.SHAHKAR_API_TOKEN?.trim()
      ),
    });
  });

  return router;
}
