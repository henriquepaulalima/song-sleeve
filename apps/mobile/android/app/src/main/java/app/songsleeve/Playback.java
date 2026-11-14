package app.songsleeve;

import android.content.Context;

import androidx.annotation.OptIn;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;

/**
 * The one player of the app (§9.5): an ExoPlayer that keeps playing while the
 * WebView is in the background, shared by the page's engine (PlayerPlugin) and
 * the system's media session (PlaybackService). Main thread only.
 *
 * The page's player controller stays in charge of the queue and the modes, so
 * system commands (notification, lock screen, headset) are forwarded to it
 * (R-PLAY-4) and it drives this player like any other engine.
 */
final class Playback {
    /** Where system commands go: the page's controller, when the page is there. */
    interface Commands {
        void command(String name, double sec);
    }

    private static ExoPlayer player;
    private static Commands commands;

    private Playback() {}

    @OptIn(markerClass = UnstableApi.class)
    static ExoPlayer get(Context ctx) {
        if (player == null) {
            Context app = ctx.getApplicationContext();
            // The core's media server redirects a song that isn't in the Songs
            // folder yet to the storage URL (http → https in production).
            DefaultHttpDataSource.Factory http = new DefaultHttpDataSource.Factory().setAllowCrossProtocolRedirects(true);
            player = new ExoPlayer.Builder(app)
                    .setMediaSourceFactory(new DefaultMediaSourceFactory(new DefaultDataSource.Factory(app, http)))
                    .setAudioAttributes(new AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MUSIC).build(), true)
                    // Unplugged headphones or a disconnected Bluetooth device pause.
                    .setHandleAudioBecomingNoisy(true)
                    .setWakeMode(C.WAKE_MODE_NETWORK)
                    .build();
            player.setPlayWhenReady(false);
        }
        return player;
    }

    /** Called by the service when it's destroyed: the next use builds a new player. */
    static void release() {
        if (player != null) {
            player.release();
            player = null;
        }
    }

    static void setCommands(Commands c) {
        commands = c;
    }

    /** Sends a system command to the page; false if no page listens (then the player acts alone). */
    static boolean forward(String name, double sec) {
        Commands c = commands;
        if (c == null) return false;
        c.command(name, sec);
        return true;
    }
}
