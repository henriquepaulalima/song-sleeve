package app.songsleeve;

import android.app.AlertDialog;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.security.SecureRandom;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.atomic.AtomicBoolean;

import app.songsleeve.gocore.mobile.Config;
import app.songsleeve.gocore.mobile.Core;
import app.songsleeve.gocore.mobile.Mobile;
import app.songsleeve.gocore.mobile.Platform;

/**
 * Starts the Go core (apps/desktop/mobile) and gives the page its loopback port
 * and the per-launch key; the core's events reach the page as "shell" events.
 */
@CapacitorPlugin(name = "SongSleeveCore")
public class CorePlugin extends Plugin {
    private static Core core;
    private static String key;

    @PluginMethod
    public void start(PluginCall call) {
        try {
            startCore();
            JSObject r = new JSObject();
            r.put("port", core.port());
            r.put("key", key);
            call.resolve(r);
        } catch (Exception e) {
            call.reject("Song Sleeve couldn't start: " + e.getMessage(), e);
        }
    }

    private synchronized void startCore() throws Exception {
        if (core != null) return;
        byte[] b = new byte[32];
        new SecureRandom().nextBytes(b);
        StringBuilder sb = new StringBuilder();
        for (byte x : b) sb.append(String.format("%02x", x));
        key = sb.toString();

        Config c = new Config();
        c.setDataDir(new File(getContext().getFilesDir(), "core").getAbsolutePath());
        // Until the SAF folder grant (M5 step 2), the Songs folder lives in the
        // app's own external storage.
        File ext = getContext().getExternalFilesDir(null);
        c.setSleeveRoot(new File(ext != null ? ext : getContext().getFilesDir(), "Song Sleeve").getAbsolutePath());
        c.setAPIBase(BuildConfig.SONG_SLEEVE_API);
        c.setVersion(BuildConfig.VERSION_NAME);
        c.setOrigin("https://localhost");
        c.setDeviceLabel(Build.MANUFACTURER + " " + Build.MODEL);
        core = Mobile.start(c, new Bridge(), key);
    }

    /** The core's side of the plugin: events to the page, questions to the user. */
    private class Bridge implements Platform {
        @Override
        public void emit(String name, String data) {
            JSObject e = new JSObject();
            e.put("name", name);
            e.put("data", data);
            notifyListeners("shell", e);
        }

        @Override
        public boolean confirm(String title, String message) {
            CountDownLatch done = new CountDownLatch(1);
            AtomicBoolean yes = new AtomicBoolean(false);
            new Handler(Looper.getMainLooper()).post(() -> new AlertDialog.Builder(getActivity())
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
    }
}
