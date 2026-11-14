package app.songsleeve;

import android.content.Context;
import android.util.Log;

import androidx.annotation.NonNull;
import androidx.work.Constraints;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.WorkManager;

import com.google.firebase.messaging.FirebaseMessaging;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

/**
 * Push hints (§9.5): the server says changes are available (never what they are,
 * R-EVT-2), and the app schedules a catch-up with WorkManager, which runs it when
 * the network allows, Doze included. A missed push costs nothing: the app catches
 * up on open and resume anyway; a repeated one only repeats a cheap catch-up.
 */
public class PushService extends FirebaseMessagingService {
    private static final String TAG = "SongSleevePush";

    @Override
    public void onNewToken(@NonNull String token) {
        CoreHost.setPushToken(token);
        // Start the core (in the background job) so the new token is registered.
        schedule(this);
    }

    @Override
    public void onMessageReceived(@NonNull RemoteMessage message) {
        schedule(this);
    }

    /** One catch-up at a time; a hint during a run queues one more after it. */
    static void schedule(Context ctx) {
        OneTimeWorkRequest work = new OneTimeWorkRequest.Builder(ReconcileWorker.class)
                .setConstraints(new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .build();
        WorkManager.getInstance(ctx).enqueueUniqueWork(ReconcileWorker.NAME, ExistingWorkPolicy.APPEND_OR_REPLACE, work);
    }

    /** Asks Firebase for this install's token; without Play services there's none (§9.5). */
    static void fetchToken() {
        try {
            FirebaseMessaging.getInstance().getToken().addOnSuccessListener(CoreHost::setPushToken);
        } catch (IllegalStateException e) {
            // No google-services.json in this build: no pushes.
            Log.i(TAG, "push hints unavailable: " + e.getMessage());
        }
    }
}
