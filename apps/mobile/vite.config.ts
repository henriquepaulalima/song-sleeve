import { fileURLToPath } from 'node:url';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const here = path.dirname(fileURLToPath(import.meta.url));
const web = path.resolve(here, '../web/src');
const desktop = path.resolve(here, '../desktop/frontend/src');
const own = path.resolve(here, 'src');

/**
 * The Android UI is the installed-app UI (the web screens with the desktop
 * modules swapped in, as in apps/desktop/frontend) with the few modules that
 * differ on Android swapped in again: the bridge to the core, which is a
 * loopback port here instead of the Wails asset server, the Song Sleeve
 * folder's setup, and the native player.
 */
const overrides: Record<string, string> = {
  [path.join(web, 'app/services.ts')]: path.join(desktop, 'services.ts'),
  [path.join(web, 'app/platform.ts')]: path.join(desktop, 'platform.ts'),
  [path.join(web, 'dialogs/AddSongsDialog.tsx')]: path.join(desktop, 'AddSongsDialog.tsx'),
  [path.join(desktop, 'bridge.ts')]: path.join(own, 'bridge.ts'),
  [path.join(desktop, 'folder.tsx')]: path.join(own, 'folder.tsx'),
  [path.join(desktop, 'engine.ts')]: path.join(own, 'engine.ts'),
};

function mobileOverrides(): Plugin {
  return {
    name: 'song-sleeve-mobile-overrides',
    enforce: 'pre',
    async resolveId(source, importer, opts) {
      if (!importer || !source.startsWith('.')) return null;
      // Android modules may import the originals they wrap.
      if (importer.startsWith(own)) return null;
      const r = await this.resolve(source, importer, { ...opts, skipSelf: true });
      if (r && overrides[r.id]) return overrides[r.id];
      return null;
    },
  };
}

export default defineConfig({
  plugins: [mobileOverrides(), react()],
  resolve: {
    alias: { '@web': web, '@desktop': desktop },
    dedupe: ['react', 'react-dom', 'react-router', '@song-sleeve/core', '@sentry/browser'],
  },
  worker: { format: 'es' },
  build: { outDir: 'dist', emptyOutDir: true, target: 'es2022' },
  define: {
    __APP_VERSION__: JSON.stringify(process.env.SONG_SLEEVE_VERSION ?? process.env.npm_package_version ?? '0.1.0'),
  },
});
