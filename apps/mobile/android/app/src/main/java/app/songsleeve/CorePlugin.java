package app.songsleeve;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.DocumentsContract;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.atomic.AtomicBoolean;

import app.songsleeve.gocore.mobile.Config;
import app.songsleeve.gocore.mobile.Core;
import app.songsleeve.gocore.mobile.Mobile;
import app.songsleeve.gocore.mobile.Platform;

/**
 * Starts the Go core (apps/desktop/mobile) and gives the page its loopback port
 * and the per-launch key; the core's events reach the page as "shell" events.
 * The core reaches the Song Sleeve folder and imported songs through Documents,
 * and keeps its session in the Vault. The page chooses the folder and picks songs
 * here (the system pickers need the activity).
 */
@CapacitorPlugin(name = "SongSleeveCore")
public class CorePlugin extends Plugin {
    private static Core core;
    private static String key;
    private Documents docs;
    private Vault vault;

    @Override
    public void load() {
        docs = new Documents(getContext());
        vault = new Vault(getContext());
    }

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

    // The Song Sleeve folder (§9.5) --------------------------------------------

    private JSObject folderState() {
        JSObject r = new JSObject();
        r.put("granted", docs.tree() != null);
        r.put("path", docs.label());
        return r;
    }

    @PluginMethod
    public void folderStatus(PluginCall call) {
        call.resolve(folderState());
    }

    /**
     * Opens the system folder picker at the top of the storage, where the user
     * creates or selects "Song Sleeve" (Android 11+ can't grant the root itself).
     */
    @PluginMethod
    public void chooseFolder(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
        i.putExtra(DocumentsContract.EXTRA_INITIAL_URI, DocumentsContract.buildDocumentUri(Documents.STORAGE_AUTHORITY, "primary:"));
        startActivityForResult(call, i, "folderChosen");
    }

    @ActivityCallback
    private void folderChosen(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri tree = result.getResultCode() == Activity.RESULT_OK && result.getData() != null ? result.getData().getData() : null;
        if (tree == null) {
            call.resolve(folderState()); // cancelled: nothing changes
            return;
        }
        if (!Documents.usable(tree)) {
            call.reject("Choose a folder on this phone's storage.", "unusable_folder");
            return;
        }
        try {
            docs.setTree(tree);
        } catch (SecurityException e) {
            call.reject("Song Sleeve didn't get access to that folder.", "no_access", e);
            return;
        }
        call.resolve(folderState());
    }

    // Picking songs to import (R-LOCAL-1) ---------------------------------------

    /** Files (audio, several at once) or a folder, read in place; returns their URIs. */
    @PluginMethod
    public void pickFiles(PluginCall call) {
        boolean folder = Boolean.TRUE.equals(call.getBoolean("folder", false));
        Intent i;
        if (folder) {
            i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
        } else {
            i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            i.addCategory(Intent.CATEGORY_OPENABLE);
            i.setType("audio/*");
            i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        }
        startActivityForResult(call, i, folder ? "folderPicked" : "filesPicked");
    }

    @ActivityCallback
    private void filesPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        List<String> paths = new ArrayList<>();
        Intent data = result.getData();
        if (result.getResultCode() == Activity.RESULT_OK && data != null) {
            ClipData clip = data.getClipData();
            if (clip != null) {
                for (int n = 0; n < clip.getItemCount(); n++) paths.add(clip.getItemAt(n).getUri().toString());
            } else if (data.getData() != null) {
                paths.add(data.getData().toString());
            }
        }
        for (String p : paths) docs.keep(Uri.parse(p));
        resolvePaths(call, paths);
    }

    @ActivityCallback
    private void folderPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri tree = result.getResultCode() == Activity.RESULT_OK && result.getData() != null ? result.getData().getData() : null;
        if (tree == null) {
            resolvePaths(call, new ArrayList<>());
            return;
        }
        docs.keep(tree);
        // Listing a big folder takes a moment: off the main thread.
        new Thread(() -> resolvePaths(call, docs.walk(tree))).start();
    }

    private static void resolvePaths(PluginCall call, List<String> paths) {
        JSObject r = new JSObject();
        r.put("paths", new JSArray(paths));
        call.resolve(r);
    }
}
