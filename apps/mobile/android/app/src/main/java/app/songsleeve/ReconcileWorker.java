package app.songsleeve;

import android.content.Context;
import android.util.Log;

import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

/**
 * A catch-up with no UI open (§7.10, "Mobile suspended or deferred"): starts the
 * Go core if it isn't running and waits for one reconciliation, which applies the
 * changes, fixes the Songs folder and downloads what's missing. It shares the
 * app's coordinator, so it never runs alongside the app's own catch-up.
 */
public class ReconcileWorker extends Worker {
    static final String NAME = "song-sleeve-reconcile";
    /** WorkManager stops a job after 10 minutes; leave room to finish cleanly. */
    private static final long TIMEOUT_MS = 9 * 60 * 1000;

    public ReconcileWorker(@NonNull Context ctx, @NonNull WorkerParameters params) {
        super(ctx, params);
    }

    @NonNull
    @Override
    public Result doWork() {
        try {
            CoreHost.start(getApplicationContext()).reconcile(TIMEOUT_MS);
            return Result.success();
        } catch (Exception e) {
            Log.w("SongSleevePush", "background catch-up failed: " + e.getMessage());
            // A couple of retries with WorkManager's backoff; after that the next
            // push, open or resume catches up.
            return getRunAttemptCount() < 2 ? Result.retry() : Result.success();
        }
    }
}
