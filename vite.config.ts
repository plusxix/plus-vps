import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const rootDir = path.dirname(new URL(import.meta.url).pathname);
          const distDir = path.resolve(rootDir, 'dist');
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }

          // Also mirror static build into docs/ (preserving SETUP_GUIDE.md) so GitHub Pages
          // works whether configured via GitHub Actions or "Deploy from a branch (/docs)".
          const docsDir = path.resolve(rootDir, 'docs');
          if (fs.existsSync(distDir) && fs.existsSync(docsDir)) {
            const docsAssets = path.join(docsDir, 'assets');
            if (fs.existsSync(docsAssets)) {
              fs.rmSync(docsAssets, {recursive: true, force: true});
            }
            for (const entry of fs.readdirSync(distDir)) {
              if (entry === 'src') continue;
              fs.cpSync(path.join(distDir, entry), path.join(docsDir, entry), {
                recursive: true,
                force: true,
              });
            }
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.dirname(new URL(import.meta.url).pathname),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
