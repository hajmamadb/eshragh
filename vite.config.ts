import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(({ command, mode }) => {
  let appVersion = fs
    .readFileSync(path.resolve(__dirname, 'APP_VERSION'), 'utf8')
    .trim();
  if (!/^mb_\d{3}\.\d{2}\.\d+$/.test(appVersion)) {
    throw new Error('APP_VERSION must use the mb_000.00.0 format.');
  }
  if (command === 'build') {
    const match = /^mb_(\d{3})\.(\d{2})\.(\d+)$/.exec(appVersion);
    if (match) {
      appVersion = `mb_${match[1]}.${match[2]}.${Number(match[3]) + 1}`;
      fs.writeFileSync(
        path.resolve(__dirname, 'APP_VERSION'),
        `${appVersion}\n`,
        'utf8'
      );
      console.log(`APP_VERSION: ${appVersion}`);
    }
  }
  const buildId =
    process.env.GITHUB_SHA ||
    process.env.BUILD_ID ||
    (mode === 'production' ? Date.now().toString(36) : 'development');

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
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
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
