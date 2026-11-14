package app.songsleeve;

import android.content.ComponentName;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;

import androidx.annotation.NonNull;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.session.MediaController;
import androidx.media3.session.SessionToken;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.common.util.concurrent.ListenableFuture;

/**
 * The page's playback engine on Android (apps/mobile/src/engine.ts): loads the
 * song the controller picked from the core's media server and reports time,
 * duration, the end and errors back. System commands come back as "command"
 * events. Every player call runs on the main thread.
 */
@CapacitorPlugin(name = "SongSleevePlayer")
public class PlayerPlugin extends Plugin {
    private final Handler main = new Handler(Looper.getMainLooper());
    private ExoPlayer player;
    private ListenableFuture<MediaController> controller;
    /** The load waiting for the song to be ready (or to fail). */
    private PluginCall pending;
    private String currentId;

    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            if (player != null && player.isPlaying()) {
                emit("time", player.getCurrentPosition() / 1000.0);
                main.postDelayed(this, 250);
            }
        }
    };

    private final Player.Listener listener = new Player.Listener() {
        @Override
        public void onPlaybackStateChanged(int state) {
            if (state == Player.STATE_READY) {
                long d = player.getDuration();
                if (d != C.TIME_UNSET) emit("duration", d / 1000.0);
                if (pending != null) {
                    pending.resolve();
                    pending = null;
                }
            } else if (state == Player.STATE_ENDED) {
                emit("ended", 0);
            }
        }

        @Override
        public void onIsPlayingChanged(boolean playing) {
            if (playing) {
                main.removeCallbacks(tick);
                main.post(tick);
            }
            // The end is reported as "ended", not as a pause.
            if (playing || player.getPlaybackState() != Player.STATE_ENDED) emitPlaying(playing);
        }

        @Override
        public void onPlayerError(@NonNull PlaybackException error) {
            if (pending != null) {
                pending.reject("decode_error", "decode_error");
                pending = null;
            } else {
                JSObject e = event("error");
                e.put("error", "decode_error");
                notifyListeners("state", e);
            }
        }
    };

    @Override
    public void load() {
        Playback.setCommands((name, sec) -> {
            JSObject e = new JSObject();
            e.put("command", name);
            e.put("sec", sec);
            notifyListeners("command", e);
        });
    }

    @Override
    protected void handleOnDestroy() {
        Playback.setCommands(null);
        main.post(() -> {
            if (player != null) player.removeListener(listener);
            if (controller != null) MediaController.releaseFuture(controller);
        });
    }

    private JSObject event(String type) {
        JSObject e = new JSObject();
        e.put("type", type);
        e.put("id", currentId);
        return e;
    }

    private void emit(String type, double value) {
        JSObject e = event(type);
        e.put("value", value);
        notifyListeners("state", e);
    }

    private void emitPlaying(boolean playing) {
        JSObject e = event("playing");
        e.put("playing", playing);
        notifyListeners("state", e);
    }

    /** The player, and the session service bound so the system sees it. */
    private ExoPlayer player() {
        ExoPlayer p = Playback.get(getContext());
        if (p != player) {
            if (player != null) player.removeListener(listener);
            player = p;
            player.addListener(listener);
            if (controller != null) MediaController.releaseFuture(controller);
            SessionToken token = new SessionToken(getContext(), new ComponentName(getContext(), PlaybackService.class));
            controller = new MediaController.Builder(getContext(), token).buildAsync();
        }
        return player;
    }

    private static MediaMetadata metadata(PluginCall call) {
        return new MediaMetadata.Builder().setTitle(call.getString("title")).setArtist(call.getString("artist")).build();
    }

    /** Loads a song, paused; resolves once it can play. */
    @PluginMethod
    public void prepare(PluginCall call) {
        String url = call.getString("url"), id = call.getString("id");
        if (url == null || id == null) {
            call.reject("url and id are required");
            return;
        }
        main.post(() -> {
            ExoPlayer p = player();
            if (pending != null) pending.reject("aborted", "aborted");
            pending = call;
            currentId = id;
            p.setPlayWhenReady(false);
            p.setMediaItem(new MediaItem.Builder().setMediaId(id).setUri(Uri.parse(url)).setMediaMetadata(metadata(call)).build());
            p.prepare();
        });
    }

    @PluginMethod
    public void play(PluginCall call) {
        main.post(() -> {
            player().play();
            call.resolve();
        });
    }

    @PluginMethod
    public void pause(PluginCall call) {
        main.post(() -> {
            player().pause();
            call.resolve();
        });
    }

    @PluginMethod
    public void seek(PluginCall call) {
        double sec = call.getDouble("sec", 0.0);
        main.post(() -> {
            player().seekTo((long) (sec * 1000));
            emit("time", sec);
            call.resolve();
        });
    }

    /** Stops and lets go of the song (R-PLAY-2); the notification goes away. */
    @PluginMethod
    public void unload(PluginCall call) {
        main.post(() -> {
            if (pending != null) {
                pending.reject("aborted", "aborted");
                pending = null;
            }
            currentId = null;
            if (player != null) {
                player.stop();
                player.clearMediaItems();
            }
            call.resolve();
        });
    }

    /** The song's name and artist on the notification and lock screen. */
    @PluginMethod
    public void setMetadata(PluginCall call) {
        main.post(() -> {
            if (player != null && player.getMediaItemCount() > 0) {
                MediaItem item = player.getMediaItemAt(0);
                player.replaceMediaItem(0, item.buildUpon().setMediaMetadata(metadata(call)).build());
            }
            call.resolve();
        });
    }
}
