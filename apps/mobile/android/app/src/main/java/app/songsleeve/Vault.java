package app.songsleeve;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Session tokens (§7.12), encrypted with an AES key that lives in the Android
 * Keystore and never leaves it; only the ciphertext is stored, in app-private
 * preferences that are excluded from backups.
 */
final class Vault {
    private static final String ALIAS = "song-sleeve-credentials";
    private static final String PREFS = "song_sleeve_vault";

    private final SharedPreferences prefs;

    Vault(Context ctx) {
        prefs = ctx.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static SecretKey key() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (ks.containsAlias(ALIAS)) return ((KeyStore.SecretKeyEntry) ks.getEntry(ALIAS, null)).getSecretKey();
        KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        g.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build());
        return g.generateKey();
    }

    synchronized String get(String k) throws Exception {
        String stored = prefs.getString(k, null);
        if (stored == null) return "";
        byte[] raw = Base64.decode(stored, Base64.NO_WRAP);
        ByteBuffer b = ByteBuffer.wrap(raw);
        byte[] iv = new byte[b.get()];
        b.get(iv);
        byte[] ct = new byte[b.remaining()];
        b.get(ct);
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        try {
            c.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, iv));
            return new String(c.doFinal(ct), StandardCharsets.UTF_8);
        } catch (Exception e) {
            // The key is gone (restored backup, cleared Keystore): sign in again.
            prefs.edit().remove(k).apply();
            return "";
        }
    }

    synchronized void set(String k, String value) throws Exception {
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE, key());
        byte[] iv = c.getIV();
        byte[] ct = c.doFinal(value.getBytes(StandardCharsets.UTF_8));
        ByteBuffer b = ByteBuffer.allocate(1 + iv.length + ct.length);
        b.put((byte) iv.length).put(iv).put(ct);
        if (!prefs.edit().putString(k, Base64.encodeToString(b.array(), Base64.NO_WRAP)).commit()) {
            throw new IllegalStateException("couldn't save the credential");
        }
    }

    synchronized void delete(String k) {
        prefs.edit().remove(k).commit();
    }
}
