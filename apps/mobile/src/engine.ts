/**
 * The Android playback engine (§9.5): the native player (PlayerPlugin, an
 * ExoPlayer in a Media3 session service) plays from the core's loopback media
 * server, so music goes on with the screen off and the app in the background,
 * with the notification, lock screen and headset controls. As on the desktop, the
 * core pins the playing track (R-PIN-1).
 *
 * The controller keeps the queue: the system's play, pause, next, previous and
 * seek arrive as commands and go through the controller like the app's buttons
 * (R-PLAY-4). Replaces apps/desktop/frontend/src/engine.ts in the Android build,
 * under the same export name.
 */
import { registerPlugin } from '@capacitor/core';
import type { EngineEvents, PlayableTrack, PlaybackSource, PlayerEngine } from '@song-sleeve/core';
import { local } from './bridge';

interface StateEvent {
  type: 'time' | 'duration' | 'ended' | 'playing' | 'error';
  id: string | null;
  value?: number;
  playing?: boolean;
  error?: string;
}

interface PlayerPlugin {
  prepare(opts: { url: string; id: string; title?: string; artist?: string }): Promise<void>;
  play(): Promise<void>;
  pause(): Promise<void>;
  seek(opts: { sec: number }): Promise<void>;
  unload(): Promise<void>;
  setMetadata(opts: { title?: string; artist?: string }): Promise<void>;
  addListener(event: 'state', cb: (e: StateEvent) => void): Promise<unknown>;
  addListener(event: 'command', cb: (e: { command: string; sec: number }) => void): Promise<unknown>;
}

const Native = registerPlugin<PlayerPlugin>('SongSleevePlayer');

function meta(t: PlayableTrack | null) {
  return t ? { title: t.name, ...(t.artist ? { artist: t.artist } : {}) } : {};
}

export class DesktopAudioEngine implements PlayerEngine {
  private events: EngineEvents | null = null;
  private trackId: string | null = null;
  private meta: PlayableTrack | null = null;
  // Pin changes go out in order: a release must never overtake the next pin.
  private pinQueue: Promise<unknown> = Promise.resolve();

  /** Android decodes every format the app accepts (D-8), so no codec lookup is needed. */
  constructor(_formatOf?: unknown) {
    void Native.addListener('state', (e) => {
      const ev = this.events;
      // Events of a song that is no longer loaded are ignored.
      if (!ev || e.id !== this.trackId) return;
      switch (e.type) {
        case 'time':
          ev.onTime(e.value ?? 0);
          break;
        case 'duration':
          ev.onDuration(e.value ?? 0);
          break;
        case 'ended':
          ev.onEnded();
          break;
        case 'playing':
          ev.onPlaying(!!e.playing);
          break;
        case 'error':
          ev.onError(e.error ?? 'decode_error');
          break;
      }
    });
    void Native.addListener('command', (e) => void command(e.command, e.sec));
  }

  private pin(trackId: string | null): Promise<{ url?: string }> {
    const next = this.pinQueue.then(() => local<{ url?: string }>('POST', '/play', { track_id: trackId }));
    this.pinQueue = next.catch(() => undefined);
    return next;
  }

  async load(source: PlaybackSource, events: EngineEvents): Promise<void> {
    this.events = events;
    this.trackId = null;
    const { url } = await this.pin(source.trackId);
    if (!url) throw new Error('unavailable');
    if (this.events !== events) throw new DOMException('Aborted', 'AbortError');
    this.trackId = source.trackId;
    const m = this.meta?.id === source.trackId ? meta(this.meta) : {};
    try {
      await Native.prepare({ url, id: source.trackId, ...m });
    } catch (e) {
      if (this.events !== events || (e as { code?: string }).code === 'aborted') throw new DOMException('Aborted', 'AbortError');
      throw new Error('decode_error');
    }
  }

  async play(): Promise<void> {
    if (this.trackId) await Native.play();
  }

  pause(): void {
    void Native.pause();
  }

  seek(sec: number): void {
    if (this.trackId) void Native.seek({ sec });
  }

  unload(): void {
    this.events = null;
    this.trackId = null;
    void Native.unload();
    void this.pin(null).catch(() => undefined);
  }

  /** The notification and lock screen show the song (set before load, updated on edits). */
  setMetadata(t: PlayableTrack | null): void {
    this.meta = t;
    if (t && t.id === this.trackId) void Native.setMetadata(meta(t));
  }
}

/** A system command (notification, lock screen, headset) through the controller. */
async function command(name: string, sec: number) {
  const { player } = await import('@desktop/services');
  switch (name) {
    case 'play':
      await player.play();
      break;
    case 'pause':
      player.pause();
      break;
    case 'next':
      await player.next();
      break;
    case 'previous':
      await player.previous();
      break;
    case 'seek':
      player.seek(sec);
      break;
  }
}
