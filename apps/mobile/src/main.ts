// The Android app runs the installed-app screens (the desktop UI) with the
// modules that differ swapped in by vite.config.ts.
import './device';
import { App } from '@capacitor/app';
import { handleBack } from '@web/app/back';
import '@desktop/main';

// The phone's back button works like the app's: it closes what's open, then goes
// back; on Home the app moves to the background instead of closing.
void App.addListener('backButton', () => {
  if (!handleBack()) void App.minimizeApp();
});
