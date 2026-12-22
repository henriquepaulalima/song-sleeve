package app.songsleeve;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Build;
import android.os.Environment;
import android.os.StatFs;
import android.os.Handler;
import android.os.Looper;

import java.io.File;
import java.lang.ref.WeakReference;
import java.security.SecureRandom;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.atomic.AtomicBoolean;

import org.json.JSONObject;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import androidx.work.Constraints;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.WorkManager;

import app.songsleeve.gocore.mobile.Config;
import app.songsleeve.gocore.mobile.Core;
import app.songsleeve.gocore.mobile.Mobile;
import app.songsleeve.gocore.mobile.Platform;

/**
 * The process's one Go core (apps/desktop/mobile). The page starts it through
 * CorePlugin; a push or a background job starts it with no UI at all (§7.10),
 * and the page then finds it running. The core reaches the Song Sleeve folder and
 * imported songs through Documents and keeps its session in the Vault.
 */
final class CoreHost {
    /** Where the core's events go while the page is open. */
    interface Events {
        void emit(String name, String data);
    }

    private static Core core;
    private static String key;
    private static volatile Events events;
    private static volatile WeakReference<Activity> activity = new WeakReference<>(null);
    private static volatile String pushToken = "";

    private CoreHost() {}

    /** Starts the core once per process; later calls return it. */
    static synchronized Core start(Context ctx) throws Exception {
        if (core != null) return core;
        Context app = ctx.getApplicationContext();
        byte[] b = new byte[32];
        new SecureRandom().nextBytes(b);
        StringBuilder sb = new StringBuilder();
        for (byte x : b) sb.append(String.format("%02x", x));
        key = sb.toString();

        Config c = new Config();
        c.setDataDir(new File(app.getFilesDir(), "core").getAbsolutePath());
        c.setAPIBase(BuildConfig.SONG_SLEEVE_API);
        c.setVersion(BuildConfig.VERSION_NAME);
        c.setOrigin("https://localhost");
        c.setDeviceLabel(Build.MANUFACTURER + " " + Build.MODEL);
        core = Mobile.start(c, new Bridge(app, new Documents(app), new Vault(app)), key);
        watchNetwork(app);
        if (!pushToken.isEmpty()) core.setPushToken(pushToken);
        else PushService.fetchToken();
        return core;
    }

    static synchronized String key() {
        return key;
    }

    static void setEvents(Events e) {
        events = e;
    }

    static void setActivity(Activity a) {
        activity = new WeakReference<>(a);
    }

    /** The FCM token; registered for the signed-in account now or once the core starts. */
    static synchronized void setPushToken(String token) {
        pushToken = token == null ? "" : token;
        if (core != null) core.setPushToken(pushToken);
    }

    /** A new network or a change of metering lets downloads that waited for Wi-Fi start. */
    private static void watchNetwork(Context app) {
        ConnectivityManager cm = app.getSystemService(ConnectivityManager.class);
        cm.registerDefaultNetworkCallback(new ConnectivityManager.NetworkCallback() {
            private Boolean metered;

            @Override
            public void onCapabilitiesChanged(Network network, NetworkCapabilities caps) {
                boolean m = !caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED);
                if (metered == null || metered != m) {
                    metered = m;
                    Core c = core;
                    if (c != null) c.networkChanged();
                }
            }
        });
    }

    /**
     * Downloads wait for Wi-Fi or space (D-30): a catch-up runs once Android sees
     * an unmetered network or enough storage, even with the app closed.
     */
    private static void scheduleWhenAllowed(Context app, String reason) {
        Constraints.Builder c = new Constraints.Builder();
        if ("waiting_wifi".equals(reason)) c.setRequiredNetworkType(NetworkType.UNMETERED);
        else c.setRequiredNetworkType(NetworkType.CONNECTED).setRequiresStorageNotLow(true);
        OneTimeWorkRequest work = new OneTimeWorkRequest.Builder(ReconcileWorker.class).setConstraints(c.build()).build();
        WorkManager.getInstance(app).enqueueUniqueWork("song-sleeve-downloads-" + reason, ExistingWorkPolicy.KEEP, work);
    }

    /**
     * The transfer notification needs permission on Android 13+: asked once, the
     * first time a transfer starts while the app is open. Transfers run either way.
     */
    private static void askForNotificationsOnce(Context app) {
        if (Build.VERSION.SDK_INT < 33) return;
        if (ContextCompat.checkSelfPermission(app, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) return;
        android.content.SharedPreferences prefs = app.getSharedPreferences("song_sleeve_asked", Context.MODE_PRIVATE);
        Activity a = activity.get();
        if (a == null || a.isFinishing() || prefs.getBoolean("notifications", false)) return;
        prefs.edit().putBoolean("notifications", true).apply();
        new Handler(Looper.getMainLooper()).post(() -> ActivityCompat.requestPermissions(a, new String[] {Manifest.permission.POST_NOTIFICATIONS}, 71));
    }

    /** The core's side: events to the page, questions to the user, documents, credentials. */
    private static final class Bridge implements Platform {
        private final Context app;
        private final Documents docs;
        private final Vault vault;

        Bridge(Context app, Documents docs, Vault vault) {
            this.app = app;
            this.docs = docs;
            this.vault = vault;
        }

        @Override
        public void emit(String name, String data) {
            // Two events are for Android itself, not (only) the page.
            try {
                if ("transfers".equals(name)) {
                    int active = new JSONObject(data).optInt("active");
                    if (active > 0) askForNotificationsOnce(app);
                    TransferService.update(app, active);
                }
                else if ("downloads_waiting".equals(name)) scheduleWhenAllowed(app, new JSONObject(data).optString("reason"));
            } catch (Exception ignored) {
            }
            Events e = events;
            if (e != null) e.emit(name, data);
        }

        @Override
        public void releaseImports() {
            docs.releaseImports();
        }

        @Override
        public boolean metered() {
            ConnectivityManager cm = app.getSystemService(ConnectivityManager.class);
            return cm.isActiveNetworkMetered();
        }

        /** Free space on the device's own storage, where the Song Sleeve folder is. */
        @Override
        public long freeBytes() {
            try {
                return new StatFs(Environment.getExternalStorageDirectory().getPath()).getAvailableBytes();
            } catch (Exception e) {
                return Long.MAX_VALUE;
            }
        }

        /** Asks on screen; with no screen (background work) the answer is "not now". */
        @Override
        public boolean confirm(String title, String message) {
            Activity a = activity.get();
            if (a == null || a.isFinishing()) return false;
            CountDownLatch done = new CountDownLatch(1);
            AtomicBoolean yes = new AtomicBoolean(false);
            new Handler(Looper.getMainLooper()).post(() -> new AlertDialog.Builder(a)
                    .setTitle(title)
                    .setMessage(message)
                    .setPositiveButton(R.string.confirm_delete, (d, w) -> yes.set(true))
                    .setNegativeButton(R.string.confirm_keep, null)
                    .setOnDismissListener(d -> done.countDown())
                    .show());
            try {
                done.await();
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            return yes.get();
        }

        @Override
        public long fileOpen(String name, boolean write) throws Exception {
            return docs.open(name, write);
        }

        @Override
        public String fileStat(String name) throws Exception {
            return docs.stat(name);
        }

        @Override
        public String fileList(String name) throws Exception {
            return docs.list(name);
        }

        @Override
        public void fileMkdirs(String name) throws Exception {
            docs.mkdirs(name);
        }

        @Override
        public void fileRename(String from, String to) throws Exception {
            docs.rename(from, to);
        }

        @Override
        public void fileDelete(String name) throws Exception {
            docs.delete(name);
        }

        @Override
        public String fileCanonical(String name) {
            return docs.canonical(name);
        }

        @Override
        public String folderLabel() {
            return docs.label();
        }

        @Override
        public String vaultGet(String k) throws Exception {
            return vault.get(k);
        }

        @Override
        public void vaultSet(String k, String v) throws Exception {
            vault.set(k, v);
        }

        @Override
        public void vaultDelete(String k) {
            vault.delete(k);
        }
    }
}
