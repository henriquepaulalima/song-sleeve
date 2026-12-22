package app.songsleeve;

import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.UriPermission;
import android.database.Cursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.FileNotFoundException;
import java.util.ArrayList;
import java.util.List;

/**
 * The core's documents (§9.5): the Song Sleeve folder is a SAF tree the user
 * granted once ("saf:/a/b" is the document a/b inside it) and imported songs are
 * content:// URIs with a persisted read grant. Errors carry ENOENT, EACCES or
 * ENOFOLDER for the core (apps/desktop/mobile/files.go).
 *
 * The folder must be on the device's storage (ExternalStorageProvider), whose
 * document IDs are paths, so a child's ID is the parent's plus "/name".
 */
final class Documents {
    static final String STORAGE_AUTHORITY = "com.android.externalstorage.documents";
    private static final String PREFS = "song_sleeve_folder";
    private static final String KEY_TREE = "tree";
    private static final String[] COLUMNS = {
            Document.COLUMN_DISPLAY_NAME, Document.COLUMN_SIZE, Document.COLUMN_LAST_MODIFIED, Document.COLUMN_MIME_TYPE, Document.COLUMN_DOCUMENT_ID,
    };

    private final Context ctx;
    private final ContentResolver cr;

    Documents(Context ctx) {
        this.ctx = ctx.getApplicationContext();
        this.cr = this.ctx.getContentResolver();
    }

    // The folder ---------------------------------------------------------------

    private SharedPreferences prefs() {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** The granted tree, or null before the folder setup (or if the grant was revoked). */
    Uri tree() {
        String s = prefs().getString(KEY_TREE, null);
        if (s == null) return null;
        Uri u = Uri.parse(s);
        for (UriPermission p : cr.getPersistedUriPermissions()) {
            if (p.getUri().equals(u) && p.isReadPermission() && p.isWritePermission()) return u;
        }
        return null;
    }

    /** Keeps a newly granted tree (and releases the previous one). */
    void setTree(Uri u) {
        int flags = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
        cr.takePersistableUriPermission(u, flags);
        Uri old = tree();
        prefs().edit().putString(KEY_TREE, u.toString()).apply();
        if (old != null && !old.equals(u)) {
            try {
                cr.releasePersistableUriPermission(old, flags);
            } catch (SecurityException ignored) {
            }
        }
    }

    /** A tree can be the folder if it's on the device's storage. */
    static boolean usable(Uri tree) {
        return tree != null && STORAGE_AUTHORITY.equals(tree.getAuthority());
    }

    /** Where the folder is, for people: "/storage/emulated/0/Song Sleeve" style. */
    String label() {
        Uri t = tree();
        if (t == null) return "";
        String id = DocumentsContract.getTreeDocumentId(t);
        int colon = id.indexOf(':');
        String volume = colon < 0 ? id : id.substring(0, colon);
        String rel = colon < 0 ? "" : id.substring(colon + 1);
        String base = "primary".equals(volume) ? "/storage/emulated/0" : "/storage/" + volume;
        return rel.isEmpty() ? base : base + "/" + rel;
    }

    // Names --------------------------------------------------------------------

    private Uri treeOrThrow() throws FileNotFoundException {
        Uri t = tree();
        if (t == null) throw new FileNotFoundException("ENOFOLDER the Song Sleeve folder isn't chosen");
        return t;
    }

    /** "saf:/a/b" → its document ID inside the tree. */
    private String docId(String name) throws FileNotFoundException {
        String root = DocumentsContract.getTreeDocumentId(treeOrThrow());
        String rel = name.substring("saf:".length());
        while (rel.startsWith("/")) rel = rel.substring(1);
        while (rel.endsWith("/")) rel = rel.substring(0, rel.length() - 1);
        if (rel.contains("..")) throw new FileNotFoundException("ENOENT bad name " + name);
        return rel.isEmpty() ? root : root + "/" + rel;
    }

    private Uri uri(String name) throws FileNotFoundException {
        if (name.startsWith("saf:")) return DocumentsContract.buildDocumentUriUsingTree(treeOrThrow(), docId(name));
        return Uri.parse(name);
    }

    private static String parent(String name) {
        int i = name.lastIndexOf('/');
        return i <= "saf:".length() ? "saf:" : name.substring(0, i);
    }

    private static String base(String name) {
        return name.substring(name.lastIndexOf('/') + 1);
    }

    // Operations ---------------------------------------------------------------

    private JSONObject info(Cursor c) throws JSONException {
        JSONObject o = new JSONObject();
        o.put("name", c.getString(0));
        o.put("size", c.isNull(1) ? 0 : c.getLong(1));
        o.put("mtime", c.isNull(2) ? 0 : c.getLong(2));
        o.put("dir", Document.MIME_TYPE_DIR.equals(c.getString(3)));
        return o;
    }

    /** The document's row, or ENOENT. */
    private JSONObject statOrThrow(String name) throws Exception {
        Uri u = uri(name);
        try (Cursor c = cr.query(u, COLUMNS, null, null, null)) {
            if (c == null || !c.moveToFirst()) throw new FileNotFoundException("ENOENT " + name);
            return info(c);
        } catch (SecurityException e) {
            throw new SecurityException("EACCES " + name, e);
        } catch (FileNotFoundException e) {
            throw e;
        } catch (IllegalArgumentException | IllegalStateException e) {
            // ExternalStorageProvider reports a missing file this way.
            throw new FileNotFoundException("ENOENT " + name);
        }
    }

    private boolean exists(String name) {
        try {
            statOrThrow(name);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    String stat(String name) throws Exception {
        return statOrThrow(name).toString();
    }

    String list(String name) throws Exception {
        if (!name.startsWith("saf:")) throw new FileNotFoundException("ENOENT not a folder " + name);
        Uri t = treeOrThrow();
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(t, docId(name));
        JSONArray out = new JSONArray();
        try (Cursor c = cr.query(children, COLUMNS, null, null, null)) {
            if (c == null) throw new FileNotFoundException("ENOENT " + name);
            while (c.moveToNext()) out.put(info(c));
        } catch (IllegalArgumentException | IllegalStateException e) {
            throw new FileNotFoundException("ENOENT " + name);
        }
        return out.toString();
    }

    void mkdirs(String name) throws Exception {
        if (!name.startsWith("saf:")) throw new FileNotFoundException("ENOENT " + name);
        String rel = name.substring("saf:".length());
        String cur = "saf:";
        for (String seg : rel.split("/")) {
            if (seg.isEmpty()) continue;
            String next = cur + "/" + seg;
            if (!exists(next)) create(cur, seg, Document.MIME_TYPE_DIR, next);
            cur = next;
        }
    }

    /** Creates name in the folder parent and checks the provider kept the name exactly. */
    private Uri create(String parent, String display, String mime, String expected) throws Exception {
        Uri made = DocumentsContract.createDocument(cr, uri(parent), mime, display);
        if (made == null) throw new FileNotFoundException("ENOENT can't create " + expected);
        if (!DocumentsContract.getDocumentId(made).equals(docId(expected))) {
            // Renamed to avoid a clash ("x (1)"): not the file the core asked for.
            DocumentsContract.deleteDocument(cr, made);
            throw new IllegalStateException("couldn't create " + expected);
        }
        return made;
    }

    /** Opens a document and hands its file descriptor to the core, which closes it. */
    long open(String name, boolean write) throws Exception {
        Uri u;
        if (write && name.startsWith("saf:") && !exists(name)) {
            // octet-stream: the provider adds no extension of its own.
            u = create(parent(name), base(name), "application/octet-stream", name);
        } else {
            u = uri(name);
        }
        try {
            ParcelFileDescriptor pfd = cr.openFileDescriptor(u, write ? "rwt" : "r");
            if (pfd == null) throw new FileNotFoundException("ENOENT " + name);
            return pfd.detachFd();
        } catch (SecurityException e) {
            throw new SecurityException("EACCES " + name, e);
        } catch (FileNotFoundException e) {
            throw new FileNotFoundException("ENOENT " + name);
        }
    }

    void rename(String from, String to) throws Exception {
        if (!from.startsWith("saf:") || !to.startsWith("saf:")) throw new IllegalArgumentException("rename outside the folder");
        Uri src = uri(from);
        if (!exists(from)) throw new FileNotFoundException("ENOENT " + from);
        if (exists(to)) DocumentsContract.deleteDocument(cr, uri(to));
        String fromParent = parent(from), toParent = parent(to);
        if (!fromParent.equals(toParent)) {
            src = DocumentsContract.moveDocument(cr, src, uri(fromParent), uri(toParent));
            if (src == null) throw new IllegalStateException("couldn't move " + from);
        }
        if (!base(from).equals(base(to))) {
            Uri out = DocumentsContract.renameDocument(cr, src, base(to));
            if (out == null || !DocumentsContract.getDocumentId(out).equals(docId(to))) {
                throw new IllegalStateException("couldn't rename " + from + " to " + to);
            }
        }
    }

    void delete(String name) throws Exception {
        if (!exists(name)) throw new FileNotFoundException("ENOENT " + name);
        if (!DocumentsContract.deleteDocument(cr, uri(name))) throw new IllegalStateException("couldn't delete " + name);
    }

    /** "saf:/…" for a document inside the folder (a song picked from it), else the name. */
    String canonical(String name) {
        try {
            Uri t = tree();
            Uri u = Uri.parse(name);
            if (t == null || !STORAGE_AUTHORITY.equals(u.getAuthority())) return name;
            String root = DocumentsContract.getTreeDocumentId(t);
            String id = DocumentsContract.isDocumentUri(ctx, u) ? DocumentsContract.getDocumentId(u) : DocumentsContract.getTreeDocumentId(u);
            if (id.equals(root)) return "saf:/";
            if (id.startsWith(root + "/")) return "saf:/" + id.substring(root.length() + 1);
            return name;
        } catch (Exception e) {
            return name;
        }
    }

    // Imports ------------------------------------------------------------------

    /**
     * Gives back the read grants of imported songs (the last account left this
     * phone; nothing needs them). The Song Sleeve folder's grant stays.
     */
    void releaseImports() {
        Uri folder = tree();
        for (UriPermission p : cr.getPersistedUriPermissions()) {
            if (p.getUri().equals(folder)) continue;
            try {
                cr.releasePersistableUriPermission(p.getUri(), Intent.FLAG_GRANT_READ_URI_PERMISSION);
            } catch (SecurityException ignored) {
            }
        }
    }

    /** Keeps read access to picked songs across restarts (R-LOCAL-1). */
    void keep(Uri u) {
        try {
            cr.takePersistableUriPermission(u, Intent.FLAG_GRANT_READ_URI_PERMISSION);
        } catch (SecurityException ignored) {
            // Not persistable (some providers): it works until the app restarts.
        }
    }

    /** Every file under a picked folder, as document URIs (hidden folders skipped). */
    List<String> walk(Uri tree) {
        List<String> out = new ArrayList<>();
        walk(tree, DocumentsContract.getTreeDocumentId(tree), out, 0);
        return out;
    }

    private void walk(Uri tree, String id, List<String> out, int depth) {
        if (depth > 32) return;
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, id);
        try (Cursor c = cr.query(children, COLUMNS, null, null, null)) {
            if (c == null) return;
            while (c.moveToNext()) {
                String name = c.getString(0), child = c.getString(4);
                if (Document.MIME_TYPE_DIR.equals(c.getString(3))) {
                    if (name != null && !name.startsWith(".")) walk(tree, child, out, depth + 1);
                } else {
                    out.add(DocumentsContract.buildDocumentUriUsingTree(tree, child).toString());
                }
            }
        } catch (Exception ignored) {
        }
    }
}
