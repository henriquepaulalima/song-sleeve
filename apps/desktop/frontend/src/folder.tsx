/**
 * The Song Sleeve folder's setup. The desktop creates it in the home folder by
 * itself, so there is nothing to set up or change here; Android swaps in
 * apps/mobile/src/folder.tsx (the folder setup screen and Change folder).
 */

/** Opens the system folder picker; null where the folder can't be changed. */
export const changeFolder: (() => Promise<{ granted: boolean; path: string } | null>) | null = null;

/** Blocks the app until the folder is chosen (Android). */
export function FolderGate() {
  return null;
}
