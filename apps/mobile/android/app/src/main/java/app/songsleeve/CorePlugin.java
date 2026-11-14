package app.songsleeve;

import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.provider.DocumentsContract;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.ArrayList;
import java.util.List;

import app.songsleeve.gocore.mobile.Core;

/**
 * The page's side of the Go core (CoreHost): starts it (or finds it running)
 * and gives the page its loopback port and the per-launch key; the core's events
 * reach the page as "shell" events. The page chooses the folder and picks songs
 * here (the system pickers need the activity).
 */
@CapacitorPlugin(name = "SongSleeveCore")
public class CorePlugin extends Plugin {
    private Documents docs;

    @Override
    public void load() {
        docs = new Documents(getContext());
        CoreHost.setActivity(getActivity());
        CoreHost.setEvents((name, data) -> {
            JSObject e = new JSObject();
            e.put("name", name);
            e.put("data", data);
            notifyListeners("shell", e);
        });
    }

    @Override
    protected void handleOnDestroy() {
        CoreHost.setEvents(null);
        CoreHost.setActivity(null);
    }

    @PluginMethod
    public void start(PluginCall call) {
        try {
            Core core = CoreHost.start(getContext());
            JSObject r = new JSObject();
            r.put("port", core.port());
            r.put("key", CoreHost.key());
            call.resolve(r);
        } catch (Exception e) {
            call.reject("Song Sleeve couldn't start: " + e.getMessage(), e);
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
