import type { CapacitorConfig } from '@capacitor/cli';

// The page runs at https://localhost (Capacitor's Android default) and calls the
// Go core on a loopback port; the core admits only this origin (apps/desktop/mobile).
const config: CapacitorConfig = {
  appId: 'app.songsleeve',
  appName: 'Song Sleeve',
  webDir: 'dist',
  android: { path: 'android' },
};

export default config;
