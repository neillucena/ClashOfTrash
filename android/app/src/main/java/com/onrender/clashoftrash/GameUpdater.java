package com.onrender.clashoftrash;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import android.util.Log;

import com.getcapacitor.Bridge;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Over-the-air updates of the game files, using the same feed as the Windows launcher:
 * game-update/manifest.json + game-update/files/ on GitHub (built by electron/make-manifest.js).
 *
 * On every app start the newest downloaded copy is shown (or the files inside the APK when there is none),
 * then the manifest is checked. When a newer version was published, only the changed files are downloaded,
 * every file is checked against its SHA-256, and the game reloads from the new copy. If anything fails
 * (offline, GitHub down, a bad file) the player keeps the copy they already have.
 */
class GameUpdater {

    /* Same address as manifestUrl in electron/update-config.json. */
    private static final String MANIFEST_URL =
            "https://raw.githubusercontent.com/neillucena/ClashOfTrash/main/game-update/manifest.json";
    private static final String TAG = "GameUpdater";
    private static final String PREFS = "game-update";
    private static final AtomicBoolean BUSY = new AtomicBoolean(false);

    private final Activity activity;
    private final Bridge bridge;
    private final File root;
    private final SharedPreferences prefs;
    private AlertDialog dialog;

    GameUpdater(Activity activity, Bridge bridge) {
        this.activity = activity;
        this.bridge = bridge;
        this.root = new File(activity.getFilesDir(), "game-update");
        this.prefs = activity.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    void start() {
        // Installing a new APK drops the downloaded copy, so old files never hide the new ones.
        long apk = apkTime();
        if (prefs.getLong("apk", 0) != apk && !BUSY.get()) {
            delete(root);
            prefs.edit().clear().putLong("apk", apk).apply();
        }

        String version = prefs.getString("version", "");
        File saved = version.isEmpty() ? null : new File(root, version);
        final File current = saved != null && new File(saved, "index.html").isFile() ? saved : null;
        if (current != null) bridge.setServerBasePath(current.getAbsolutePath());

        if (!BUSY.compareAndSet(false, true)) return;
        new Thread(() -> {
            try {
                removeOldCopies(current);
                update(current);
            } catch (Exception e) {
                Log.w(TAG, "Update skipped: " + e);
                hideProgress();
            } finally {
                BUSY.set(false);
            }
        }).start();
    }

    private void update(File current) throws Exception {
        String bust = "?t=" + System.currentTimeMillis();
        JSONObject manifest = new JSONObject(new String(download(MANIFEST_URL + bust), "UTF-8"));
        String version = manifest.getString("version");
        if (!version.matches("[0-9a-f]{8,64}")) throw new IOException("bad version");
        if (current != null && current.getName().equals(version)) return; // up to date

        JSONObject files = manifest.getJSONObject("files");
        List<String> names = new ArrayList<>();
        for (Iterator<String> it = files.keys(); it.hasNext(); ) names.add(it.next());
        if (!names.contains("index.html")) throw new IOException("manifest has no index.html");

        // The "Updating" box only shows when the game itself changed, not just the version stamp.
        for (String name : names) {
            if (name.equals("update-stamp.json")) continue;
            String want = files.getJSONObject(name).getString("sha256");
            if (!want.equals(sha256(local(current, name)))) {
                showProgress();
                break;
            }
        }

        // Build a complete copy on the side, so a broken download never damages the game.
        File staging = new File(root, "staging");
        delete(staging);
        String base = MANIFEST_URL.substring(0, MANIFEST_URL.lastIndexOf('/') + 1) + "files/";
        for (String name : names) {
            String want = files.getJSONObject(name).getString("sha256");
            byte[] data = local(current, name); // unchanged files are copied, not downloaded
            if (!want.equals(sha256(data))) {
                data = download(base + Uri.encode(name, "/") + "?v=" + want);
                if (!want.equals(sha256(data))) throw new IOException("checksum mismatch: " + name);
            }
            File out = new File(staging, name);
            if (!out.getCanonicalPath().startsWith(staging.getCanonicalPath() + File.separator)) {
                throw new IOException("bad file name: " + name);
            }
            File dir = out.getParentFile();
            if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("cannot create " + dir);
            try (OutputStream stream = new FileOutputStream(out)) {
                stream.write(data);
            }
        }

        File target = new File(root, version);
        delete(target);
        if (!staging.renameTo(target)) throw new IOException("cannot save the update");
        prefs.edit().putString("version", version).apply();

        activity.runOnUiThread(() -> {
            // Reload only when the player saw the "Updating" box; otherwise the copy is used on the next start.
            boolean reload = dialog != null;
            if (activity.isFinishing() || activity.isDestroyed()) return;
            if (reload) {
                dialog.dismiss();
                dialog = null;
                bridge.setServerBasePath(target.getAbsolutePath());
            }
        });
    }

    /* The player's present copy of a file: the downloaded folder, else the one inside the APK. Null if missing. */
    private byte[] local(File current, String name) {
        try (InputStream in = current != null
                ? new FileInputStream(new File(current, name))
                : activity.getAssets().open("public/" + name)) {
            return readAll(in);
        } catch (IOException e) {
            return null;
        }
    }

    private static byte[] download(String address) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) new URL(address).openConnection();
        connection.setConnectTimeout(10000);
        connection.setReadTimeout(20000);
        connection.setUseCaches(false);
        try {
            int status = connection.getResponseCode();
            if (status != 200) throw new IOException("HTTP " + status + " for " + address);
            try (InputStream in = connection.getInputStream()) {
                return readAll(in);
            }
        } finally {
            connection.disconnect();
        }
    }

    private static byte[] readAll(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[16384];
        for (int n = in.read(buffer); n != -1; n = in.read(buffer)) out.write(buffer, 0, n);
        return out.toByteArray();
    }

    private static String sha256(byte[] data) throws Exception {
        if (data == null) return "";
        StringBuilder hex = new StringBuilder();
        for (byte b : MessageDigest.getInstance("SHA-256").digest(data)) hex.append(String.format("%02x", b & 0xff));
        return hex.toString();
    }

    private void showProgress() {
        activity.runOnUiThread(() -> {
            if (activity.isFinishing() || activity.isDestroyed()) return;
            dialog = new AlertDialog.Builder(activity)
                    .setTitle("Updating Clash of Trash")
                    .setMessage("Downloading the latest version. Please wait\u2026")
                    .setCancelable(false)
                    .show();
        });
    }

    private void hideProgress() {
        activity.runOnUiThread(() -> {
            if (dialog != null && !activity.isDestroyed()) dialog.dismiss();
            dialog = null;
        });
    }

    private void removeOldCopies(File current) {
        File[] children = root.listFiles();
        if (children == null) return;
        for (File child : children) {
            if (current == null || !child.getName().equals(current.getName())) delete(child);
        }
    }

    private static void delete(File file) {
        File[] children = file.listFiles();
        if (children != null) for (File child : children) delete(child);
        file.delete();
    }

    private long apkTime() {
        try {
            return activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0).lastUpdateTime;
        } catch (Exception e) {
            return 0;
        }
    }
}
