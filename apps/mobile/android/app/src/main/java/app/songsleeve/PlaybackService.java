package app.songsleeve;

import android.app.PendingIntent;
import android.content.Intent;

import androidx.annotation.NonNull;
import androidx.annotation.OptIn;
import androidx.media3.common.ForwardingSimpleBasePlayer;
import androidx.media3.common.Player;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.session.DefaultMediaNotificationProvider;
import androidx.media3.session.MediaSession;
import androidx.media3.session.MediaSessionService;

import com.google.common.util.concurrent.Futures;
import com.google.common.util.concurrent.ListenableFuture;

/**
 * The media session (§9.5): the notification, the lock screen, headset buttons
 * and other apps' controllers. Media3 keeps it a foreground service while music
 * plays, so the process (the Go core included) isn't frozen in the background.
 */
@OptIn(markerClass = UnstableApi.class)
public class PlaybackService extends MediaSessionService {
    private MediaSession session;

    @Override
    public void onCreate() {
        super.onCreate();
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent tap = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        session = new MediaSession.Builder(this, new SystemCommands(Playback.get(this))).setSessionActivity(tap).build();
        // The app's own icon in the status bar instead of Media3's default.
        DefaultMediaNotificationProvider notifications = new DefaultMediaNotificationProvider.Builder(this).build();
        notifications.setSmallIcon(R.drawable.ic_stat_song_sleeve);
        setMediaNotificationProvider(notifications);
    }

    @Override
    public MediaSession onGetSession(@NonNull MediaSession.ControllerInfo controller) {
        return session;
    }

    @Override
    public void onDestroy() {
        if (session != null) {
            session.release();
            session = null;
        }
        Playback.release();
        super.onDestroy();
    }

    /**
     * What the system sees: the app's player, always with previous and next (the
     * queue lives in the page), and commands that go to the page's controller so
     * they follow the same rules as the app's own buttons (R-PLAY-4).
     */
    private static final class SystemCommands extends ForwardingSimpleBasePlayer {
        SystemCommands(Player player) {
            super(player);
        }

        @NonNull
        @Override
        protected State getState() {
            State s = super.getState();
            Player.Commands commands = s.availableCommands.buildUpon()
                    .addAll(COMMAND_PLAY_PAUSE, COMMAND_SEEK_TO_NEXT, COMMAND_SEEK_TO_NEXT_MEDIA_ITEM, COMMAND_SEEK_TO_PREVIOUS,
                            COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM, COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM)
                    .build();
            return s.buildUpon().setAvailableCommands(commands).build();
        }

        @NonNull
        @Override
        protected ListenableFuture<?> handleSetPlayWhenReady(boolean playWhenReady) {
            if (Playback.forward(playWhenReady ? "play" : "pause", 0)) return Futures.immediateVoidFuture();
            return super.handleSetPlayWhenReady(playWhenReady);
        }

        @NonNull
        @Override
        protected ListenableFuture<?> handleSeek(int mediaItemIndex, long positionMs, int seekCommand) {
            switch (seekCommand) {
                case COMMAND_SEEK_TO_NEXT:
                case COMMAND_SEEK_TO_NEXT_MEDIA_ITEM:
                    if (Playback.forward("next", 0)) return Futures.immediateVoidFuture();
                    break;
                case COMMAND_SEEK_TO_PREVIOUS:
                case COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM:
                    if (Playback.forward("previous", 0)) return Futures.immediateVoidFuture();
                    break;
                default:
                    if (Playback.forward("seek", Math.max(0, positionMs) / 1000.0)) return Futures.immediateVoidFuture();
            }
            return super.handleSeek(mediaItemIndex, positionMs, seekCommand);
        }
    }
}
