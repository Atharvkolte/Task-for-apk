package com.taskly.personal;

import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

@CapacitorPlugin(name = "SessionVault")
public class SessionVaultPlugin extends Plugin {
    private static final String ALIAS = "taskly.refresh.v1";
    private static final String TRANSFORM = "AES/GCM/NoPadding";
    private static final int IV_BYTES = 12;

    private AtomicFile file() {
        return new AtomicFile(new File(getContext().getNoBackupFilesDir(), ALIAS));
    }

    private SecretKey key() throws GeneralSecurityException, IOException {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(ALIAS)) return (SecretKey) store.getKey(ALIAS, null);
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256).build());
        return generator.generateKey();
    }

    @PluginMethod
    public synchronized void save(PluginCall call) {
        String token = call.getString("token");
        if (token == null || token.isEmpty()) {
            call.reject("Missing refresh token");
            return;
        }
        AtomicFile target = file();
        FileOutputStream out = null;
        try {
            Cipher cipher = Cipher.getInstance(TRANSFORM);
            cipher.init(Cipher.ENCRYPT_MODE, key());
            byte[] encrypted = cipher.doFinal(token.getBytes(StandardCharsets.UTF_8));
            out = target.startWrite();
            out.write(cipher.getIV());
            out.write(encrypted);
            target.finishWrite(out);
            call.resolve();
        } catch (GeneralSecurityException | IOException e) {
            if (out != null) target.failWrite(out);
            call.reject("Cannot save session");
        }
    }

    @PluginMethod
    public synchronized void read(PluginCall call) {
        AtomicFile source = file();
        JSObject result = new JSObject();
        if (!source.getBaseFile().exists()) {
            call.resolve(result);
            return;
        }
        try {
            byte[] data = source.readFully();
            if (data.length <= IV_BYTES) throw new IOException();
            Cipher cipher = Cipher.getInstance(TRANSFORM);
            cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, data, 0, IV_BYTES));
            byte[] plain = cipher.doFinal(data, IV_BYTES, data.length - IV_BYTES);
            result.put("token", new String(plain, StandardCharsets.UTF_8));
            call.resolve(result);
        } catch (GeneralSecurityException | IOException e) {
            call.reject("Cannot read session");
        }
    }

    @PluginMethod
    public synchronized void clear(PluginCall call) {
        file().delete();
        if (file().getBaseFile().exists()) call.reject("Cannot clear session");
        else call.resolve();
    }
}
