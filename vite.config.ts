import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

const ROOT_DIR = import.meta.dirname;

export default defineConfig(({ mode }) => {
  const appVersion = fs
    .readFileSync(path.resolve(ROOT_DIR, 'APP_VERSION'), 'utf8')
    .trim();
  if (!/^mb_\d{3}\.\d{2}\.\d+$/.test(appVersion)) {
    throw new Error('APP_VERSION must use the mb_000.00.0 format.');
  }
  const COMMIT_SHA_RE = /^[0-9a-f]{40}$/i;
  const rawSha = (process.env.GITHUB_SHA || process.env.BUILD_ID || '').trim();
  let buildId: string;
  if (mode === 'production') {
    if (!COMMIT_SHA_RE.test(rawSha)) {
      throw new Error(
        `Production build requires a valid 40-character hex commit SHA in GITHUB_SHA (got "${rawSha || 'empty'}"). Timestamp or fallback buildId values are forbidden.`
      );
    }
    buildId = rawSha.toLowerCase();
  } else {
    buildId = COMMIT_SHA_RE.test(rawSha) ? rawSha.toLowerCase() : 'development';
  }
  let outputDirectory = path.resolve(ROOT_DIR, 'dist');

  return {
    define: {
      __APP_VERSION__: JSON.stringify(appVersion),
      __APP_BUILD_ID__: JSON.stringify(buildId),
    },
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        configResolved(config) {
          outputDirectory = path.resolve(config.root, config.build.outDir);
        },
        generateBundle() {
          this.emitFile({
            type: 'asset',
            fileName: 'build-info.json',
            source: JSON.stringify({ version: appVersion, buildId }),
          });
        },
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = outputDirectory;
          const srcAssets = path.resolve(ROOT_DIR, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(ROOT_DIR, '.'),
      },
    },
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'vendor-react',
                test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
                priority: 30,
              },
              {
                name: 'vendor-motion-icons',
                test: /node_modules[\\/](motion|framer-motion|lucide-react)[\\/]/,
                priority: 20,
              },
            ],
          },
        },
      },
    },
    server: {
      port: Number(process.env.PORT) || 6500,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
