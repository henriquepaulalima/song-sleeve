package app.songsleeve;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.util.Log;

import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;

/**
 * Keeps the app running while songs upload or download (§9.5): a data-sync
 * foreground service with a notification, started when the first transfer begins
 * and stopped when the last one ends. Without it Android freezes the app in the
 * background and the transfer stalls until the next open.
 *
 * Android only lets an app start it while the app is in the foreground; a
 * transfer that starts in the background (a push catch-up) runs within that
 * job's own time instead. Android 15 limits data-sync services to about six hours
 * a day: past that the service stops and the transfers resume on the next open.
 */
public class TransferService extends Service {
    private static final String TAG = "SongSleeveTransfers";
    private static final String CHANNEL = "transfers";
    private static final int ID = 7;
    private static final String EXTRA_ACTIVE = "active";

    /** Called with the core's count of running transfers. */
    static void update(Context ctx, int active) {
        Context app = ctx.getApplicationContext();
        if (active <= 0) {
            app.stopService(new Intent(app, TransferService.class));
            return;
        }
        try {
            ContextCompat.startForegroundService(app, new Intent(app, TransferService.class).putExtra(EXTRA_ACTIVE, active));
        } catch (Exception e) {
            // In the background Android refuses (ForegroundServiceStartNotAllowedException).
            Log.i(TAG, "transfers continue without the service: " + e.getMessage());
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        int active = intent == null ? 1 : intent.getIntExtra(EXTRA_ACTIVE, 1);
        int type = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ? ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC : 0;
        try {
            ServiceCompat.startForeground(this, ID, notification(active), type);
        } catch (Exception e) {
            Log.i(TAG, "couldn't keep transfers in the foreground: " + e.getMessage());
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    /** Android 15+: the daily data-sync time is used up. */
    @Override
    public void onTimeout(int startId, int fgsType) {
        stopSelf();
    }

    private Notification notification(int active) {
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && nm.getNotificationChannel(CHANNEL) == null) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, getString(R.string.transfers_channel), NotificationManager.IMPORTANCE_LOW);
            ch.setShowBadge(false);
            nm.createNotificationChannel(ch);
        }
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent tap = PendingIntent.getActivity(this, 1, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new NotificationCompat.Builder(this, CHANNEL)
                .setSmallIcon(android.R.drawable.stat_sys_download)
                .setContentTitle(getResources().getQuantityString(R.plurals.transfers_title, active, active))
                .setProgress(0, 0, true)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setSilent(true)
                .setContentIntent(tap)
                .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
                .build();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
