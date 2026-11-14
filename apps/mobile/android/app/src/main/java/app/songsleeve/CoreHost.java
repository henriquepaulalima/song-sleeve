package app.songsleeve;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;

import java.io.File;
import java.lang.ref.WeakReference;
import java.security.SecureRandom;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.atomic.AtomicBoolean;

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
        core = Mobile.start(c, new Bridge(new Documents(app), new Vault(app)), key);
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

    /** The core's side: events to the page, questions to the user, documents, credentials. */
    private static final class Bridge implements Platform {
        private final Documents docs;
        private final Vault vault;

        Bridge(Documents docs, Vault vault) {
            this.docs = docs;
            this.vault = vault;
        }

        @Override
        public void emit(String name, String data) {
            Events e = events;
            if (e != null) e.emit(name, data);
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
