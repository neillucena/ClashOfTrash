package com.onrender.clashoftrash;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.PorterDuff;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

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
 *
 * While the check and the download run, a full-screen cover hides the game page, and the page itself waits
 * (GameApp.isUpdating(), see public/session.js) instead of signing in or opening the login screen. The page is
 * only reloaded while it is idle behind the cover, so the player never sees it flicker between login and game.
 * On a slow or missing connection the cover is lifted after CHECK_GRACE_MS and the game starts normally;
 * a download that finishes later is used on the next start.
 */
class GameUpdater {

    /* Same address as manifestUrl in electron/update-config.json. */
    private static final String MANIFEST_URL =
            "https://raw.githubusercontent.com/neillucena/ClashOfTrash/main/game-update/manifest.json";
    private static final String TAG = "GameUpdater";
    private static final String PREFS = "game-update";
    private static final AtomicBoolean BUSY = new AtomicBoolean(false);

    /* How long the player may wait for the manifest before the game starts anyway. */
    private static final long CHECK_GRACE_MS = 9000;
    /* After switching to the new copy, keep the cover up while the new page starts. */
    private static final long RELOAD_COVER_MS = 1800;

    /* True while the cover is up. Read by the page through GameApp.isUpdating() (MainActivity). */
    private static volatile boolean updating = false;

    static boolean isUpdating() {
        return updating;
    }

    private final Activity activity;
    private final Bridge bridge;
    private final File root;
    private final SharedPreferences prefs;

    private volatile boolean downloading = false; // a newer version was found; the cover stays until it is done
    private View cover;          // UI thread only
    private TextView coverText;  // UI thread only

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

        // Cover the page right away (start() runs on the UI thread, so this happens before the first frame).
        updating = true;
        showCover("Checking for updates\u2026");
        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            if (!downloading) endUpdate(0); // slow or no connection: let the player in
        }, CHECK_GRACE_MS);

        new Thread(() -> {
            boolean reloaded = false;
            try {
                removeOldCopies(current);
                reloaded = update(current);
            } catch (Exception e) {
                Log.w(TAG, "Update skipped: " + e);
            } finally {
                BUSY.set(false);
            }
            if (!reloaded) endUpdate(0); // up to date, offline or failed: keep the current copy and open the game
        }).start();
    }

    /* Returns true when a new copy was installed and the game was reloaded from it. */
    private boolean update(File current) throws Exception {
        String bust = "?t=" + System.currentTimeMillis();
        JSONObject manifest = new JSONObject(new String(download(MANIFEST_URL + bust, 4000, 4000), "UTF-8"));
        String version = manifest.getString("version");
        if (!version.matches("[0-9a-f]{8,64}")) throw new IOException("bad version");
        if (current != null && current.getName().equals(version)) return false; // up to date

        JSONObject files = manifest.getJSONObject("files");
        List<String> names = new ArrayList<>();
        for (Iterator<String> it = files.keys(); it.hasNext(); ) names.add(it.next());
        if (!names.contains("index.html")) throw new IOException("manifest has no index.html");

        downloading = true;
        setCoverText("Downloading the latest version.\nPlease wait\u2026");

        // Build a complete copy on the side, so a broken download never damages the game.
        File staging = new File(root, "staging");
        delete(staging);
        String base = MANIFEST_URL.substring(0, MANIFEST_URL.lastIndexOf('/') + 1) + "files/";
        for (String name : names) {
            String want = files.getJSONObject(name).getString("sha256");
            byte[] data = local(current, name); // unchanged files are copied, not downloaded
            if (!want.equals(sha256(data))) {
                data = download(base + Uri.encode(name, "/") + "?v=" + want, 10000, 20000);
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

        final boolean[] switched = {false};
        final Object lock = new Object();
        activity.runOnUiThread(() -> {
            // Switch while the player is still behind the cover. If the cover was already lifted (the app is
            // closing, or it was never needed), the new copy is simply used on the next start.
            if (!activity.isFinishing() && !activity.isDestroyed() && cover != null) {
                bridge.setServerBasePath(target.getAbsolutePath());
                switched[0] = true;
                endUpdate(RELOAD_COVER_MS);
            }
            synchronized (lock) { lock.notifyAll(); }
        });
        synchronized (lock) {
            if (!switched[0]) lock.wait(2000);
        }
        return switched[0];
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

    private static byte[] download(String address, int connectMs, int readMs) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) new URL(address).openConnection();
        connection.setConnectTimeout(connectMs);
        connection.setReadTimeout(readMs);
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

    /* ---------- the cover (full-screen, hides the game page while it updates) ---------- */

    private void showCover(String text) {
        activity.runOnUiThread(() -> {
            if (activity.isFinishing() || activity.isDestroyed() || cover != null) return;
            float d = activity.getResources().getDisplayMetrics().density;

            FrameLayout frame = new FrameLayout(activity);
            frame.setBackgroundColor(0xFF3F7A27);
            frame.setClickable(true); // swallow touches so nothing behind it can be pressed
            frame.setFocusable(true);

            LinearLayout box = new LinearLayout(activity);
            box.setOrientation(LinearLayout.VERTICAL);
            box.setGravity(Gravity.CENTER_HORIZONTAL);
            int pad = (int) (24 * d);
            box.setPadding(pad, pad, pad, pad);

            TextView title = new TextView(activity);
            title.setText("Clash of Trash");
            title.setTextColor(Color.WHITE);
            title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 30);
            title.setTypeface(Typeface.DEFAULT_BOLD);
            title.setGravity(Gravity.CENTER);
            box.addView(title);

            ProgressBar bar = new ProgressBar(activity);
            bar.setIndeterminate(true);
            bar.getIndeterminateDrawable().setColorFilter(Color.WHITE, PorterDuff.Mode.SRC_IN);
            LinearLayout.LayoutParams barParams = new LinearLayout.LayoutParams((int) (48 * d), (int) (48 * d));
            barParams.topMargin = (int) (20 * d);
            box.addView(bar, barParams);

            TextView label = new TextView(activity);
            label.setText(text);
            label.setTextColor(Color.WHITE);
            label.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
            label.setGravity(Gravity.CENTER);
            LinearLayout.LayoutParams labelParams = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            labelParams.topMargin = (int) (16 * d);
            box.addView(label, labelParams);

            frame.addView(box, new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER));
            activity.addContentView(frame, new ViewGroup.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            cover = frame;
            coverText = label;
        });
    }

    private void setCoverText(String text) {
        activity.runOnUiThread(() -> {
            if (coverText != null) coverText.setText(text);
        });
    }

    /* Lets the page continue (GameApp.isUpdating() turns false) and removes the cover, after delayMs. */
    private void endUpdate(long delayMs) {
        activity.runOnUiThread(() -> {
            updating = false;
            final View old = cover;
            cover = null;
            coverText = null;
            if (old == null) return;
            Runnable remove = () -> {
                ViewGroup parent = (ViewGroup) old.getParent();
                if (parent != null) parent.removeView(old);
            };
            if (delayMs > 0) old.postDelayed(remove, delayMs);
            else remove.run();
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
