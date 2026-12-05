import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const androidDir = path.join(rootDir, 'android');
const javaPackagePath = path.join(
  androidDir,
  'app',
  'src',
  'main',
  'java',
  'com',
  'tnhac',
  'player'
);

const OFFLINE_MUSIC_PLUGIN_JAVA = `package com.tnhac.player;

import android.Manifest;
import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.database.ContentObserver;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.media.AudioDeviceCallback;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.util.Size;

import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;
import androidx.documentfile.provider.DocumentFile;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONArray;
import org.json.JSONObject;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.ConnectException;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Enumeration;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.lang.ref.WeakReference;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

import javax.xml.parsers.DocumentBuilderFactory;

@CapacitorPlugin(
    name = "OfflineMusic",
    permissions = {
        @Permission(
            alias = "audio",
            strings = { Manifest.permission.READ_MEDIA_AUDIO }
        ),
        @Permission(
            alias = "storage",
            strings = { Manifest.permission.READ_EXTERNAL_STORAGE }
        )
    }
)
public class OfflineMusicPlugin extends Plugin {
    private static final int DISCOVERY_PORT = 38471;
    private static final String DISCOVER_TOKEN = "TNHAC_SYNC_DISCOVER";
    private static final Set<String> AUDIO_EXTS = new HashSet<>();
    static {
        Collections.addAll(AUDIO_EXTS, "mp3", "flac", "wav", "ogg", "m4a", "aac", "webm", "opus");
    }

    private ServerSocket httpServerSocket;
    private int httpPort = 0;
    private volatile boolean serverRunning = false;
    private final ExecutorService executor = Executors.newCachedThreadPool();

    // Whitelisted content URIs exposed by /local and /cover
    private final Map<String, Uri> allowedContentUris = new ConcurrentHashMap<>();
    private final Map<String, String> trackMimeByUri = new ConcurrentHashMap<>();

    // Built-in Wi-Fi LAN Sync Room state (Zero external server required)
    private final Object syncLock = new Object();
    private volatile boolean lanRoomActive = false;
    private String lanRoomCode = "";
    private String lanHostName = "";
    private JSONObject lanRoomState = new JSONObject();
    private final Map<String, JSONObject> lanPeers = new LinkedHashMap<>();
    private final List<JSONObject> lanEvents = new ArrayList<>();
    private final AtomicLong lanEventSeq = new AtomicLong(0);
    private DatagramSocket discoveryResponderSocket;
    private final Object responderLock = new Object();
    private final AtomicInteger responderGen = new AtomicInteger(0);
    private BroadcastReceiver systemVolumeReceiver;
    private Object audioDeviceCallback;
    private ContentObserver systemVolumeObserver;
    private static volatile WeakReference<OfflineMusicPlugin> activeInstance = new WeakReference<>(null);

    @Override
    public void load() {
        super.load();
        activeInstance = new WeakReference<>(this);
        startLocalHttpServer();
        registerSystemVolumeListeners();
    }

    @Override
    protected void handleOnDestroy() {
        OfflineMusicPlugin cur = activeInstance.get();
        if (cur == this) {
            activeInstance = new WeakReference<>(null);
        }
        unregisterSystemVolumeListeners();
        try {
            Intent stopIntent = new Intent(getContext(), MusicPlaybackService.class);
            stopIntent.setAction(MusicPlaybackService.ACTION_STOP);
            getContext().stopService(stopIntent);
        } catch (Exception ignored) {}
        stopLanSyncRoomInternal();
        serverRunning = false;
        if (httpServerSocket != null) {
            try {
                httpServerSocket.close();
            } catch (IOException ignored) {}
        }
        executor.shutdownNow();
        super.handleOnDestroy();
    }

    private void registerSystemVolumeListeners() {
        try {
            Context ctx = getContext().getApplicationContext();
            AudioManager am = (AudioManager) ctx.getSystemService(Context.AUDIO_SERVICE);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && am != null && audioDeviceCallback == null) {
                AudioDeviceCallback cb = new AudioDeviceCallback() {
                    @Override
                    public void onAudioDevicesAdded(AudioDeviceInfo[] addedDevices) {
                        emitSystemVolumeChanged();
                    }

                    @Override
                    public void onAudioDevicesRemoved(AudioDeviceInfo[] removedDevices) {
                        emitSystemVolumeChanged();
                    }
                };
                am.registerAudioDeviceCallback(cb, new Handler(Looper.getMainLooper()));
                audioDeviceCallback = cb;
            }
            if (systemVolumeObserver == null) {
                systemVolumeObserver = new ContentObserver(new Handler(Looper.getMainLooper())) {
                    @Override
                    public void onChange(boolean selfChange) {
                        super.onChange(selfChange);
                        emitSystemVolumeChanged();
                    }
                };
                ctx.getContentResolver().registerContentObserver(
                        Settings.System.CONTENT_URI,
                        true,
                        systemVolumeObserver
                );
            }
            if (systemVolumeReceiver == null) {
                systemVolumeReceiver = new BroadcastReceiver() {
                    @Override
                    public void onReceive(Context context, Intent intent) {
                        emitSystemVolumeChanged();
                    }
                };
                IntentFilter filter = new IntentFilter();
                filter.addAction("android.media.VOLUME_CHANGED_ACTION");
                filter.addAction("android.media.STREAM_MUTE_CHANGED_ACTION");
                filter.addAction(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
                filter.addAction(AudioManager.ACTION_HEADSET_PLUG);
                if (Build.VERSION.SDK_INT >= 33) {
                    ctx.registerReceiver(systemVolumeReceiver, filter, Context.RECEIVER_EXPORTED);
                } else {
                    ctx.registerReceiver(systemVolumeReceiver, filter);
                }
            }
        } catch (Exception ignored) {}
    }

    private void unregisterSystemVolumeListeners() {
        try {
            Context ctx = getContext().getApplicationContext();
            if (systemVolumeObserver != null) {
                ctx.getContentResolver().unregisterContentObserver(systemVolumeObserver);
                systemVolumeObserver = null;
            }
            if (systemVolumeReceiver != null) {
                ctx.unregisterReceiver(systemVolumeReceiver);
                systemVolumeReceiver = null;
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && audioDeviceCallback != null) {
                AudioManager am = (AudioManager) ctx.getSystemService(Context.AUDIO_SERVICE);
                if (am != null) {
                    am.unregisterAudioDeviceCallback((AudioDeviceCallback) audioDeviceCallback);
                }
                audioDeviceCallback = null;
            }
        } catch (Exception ignored) {}
    }

    private JSObject buildSystemVolumeStatus() {
        JSObject ret = new JSObject();
        double norm = 0.85;
        int currentStep = 12;
        int maxStep = 15;
        int minStep = 0;
        boolean isMuted = false;
        boolean isBluetooth = false;
        String deviceName = "";
        try {
            AudioManager am = (AudioManager) getContext().getApplicationContext().getSystemService(Context.AUDIO_SERVICE);
            if (am != null) {
                currentStep = am.getStreamVolume(AudioManager.STREAM_MUSIC);
                maxStep = Math.max(1, am.getStreamMaxVolume(AudioManager.STREAM_MUSIC));
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    minStep = am.getStreamMinVolume(AudioManager.STREAM_MUSIC);
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    isMuted = am.isStreamMute(AudioManager.STREAM_MUSIC);
                }
                if (currentStep <= minStep) {
                    isMuted = true;
                }
                int span = Math.max(1, maxStep - minStep);
                norm = isMuted ? 0.0 : Math.max(0.0, Math.min(1.0, (double) (currentStep - minStep) / (double) span));

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    AudioDeviceInfo[] outputs = am.getDevices(AudioManager.GET_DEVICES_OUTPUTS);
                    if (outputs != null) {
                        for (AudioDeviceInfo dev : outputs) {
                            int type = dev.getType();
                            boolean btType = type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP
                                    || type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO
                                    || type == 23 // TYPE_HEARING_AID
                                    || type == 26 // TYPE_BLE_HEADSET
                                    || type == 27; // TYPE_BLE_SPEAKER
                            if (btType) {
                                isBluetooth = true;
                                CharSequence pname = dev.getProductName();
                                if (pname != null) {
                                    String candidate = pname.toString().trim();
                                    if (!candidate.isEmpty() && !candidate.equalsIgnoreCase(Build.MODEL)) {
                                        deviceName = candidate;
                                    }
                                }
                                if (type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP || type == 26 || type == 27) {
                                    break;
                                }
                            }
                        }
                    }
                }
                if (!isBluetooth && (am.isBluetoothA2dpOn() || am.isBluetoothScoOn())) {
                    isBluetooth = true;
                }
            }
        } catch (Exception ignored) {}

        if (isBluetooth && deviceName.isEmpty()) {
            deviceName = "Bluetooth Audio";
        }
        ret.put("volume", norm);
        ret.put("currentStep", currentStep);
        ret.put("maxStep", maxStep);
        ret.put("minStep", minStep);
        ret.put("isMuted", isMuted);
        ret.put("isBluetooth", isBluetooth);
        ret.put("deviceName", deviceName);
        return ret;
    }

    private void emitSystemVolumeChanged() {
        try {
            notifyListeners("systemVolumeChanged", buildSystemVolumeStatus());
        } catch (Exception ignored) {}
    }

    public static void notifyVolumeChanged() {
        OfflineMusicPlugin plugin = activeInstance.get();
        if (plugin != null) {
            plugin.emitSystemVolumeChanged();
        }
    }

    @PluginMethod
    public void getSystemVolume(PluginCall call) {
        call.resolve(buildSystemVolumeStatus());
    }

    @PluginMethod
    public void setSystemVolume(PluginCall call) {
        double requested = call.getDouble("volume", 0.85);
        boolean showUi = Boolean.TRUE.equals(call.getBoolean("showUi", false));
        double clamped = Math.max(0.0, Math.min(1.0, requested));
        try {
            AudioManager am = (AudioManager) getContext().getApplicationContext().getSystemService(Context.AUDIO_SERVICE);
            if (am != null) {
                int maxStep = Math.max(1, am.getStreamMaxVolume(AudioManager.STREAM_MUSIC));
                int minStep = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                        ? am.getStreamMinVolume(AudioManager.STREAM_MUSIC)
                        : 0;
                int span = Math.max(1, maxStep - minStep);
                int targetStep = minStep + (int) Math.round(clamped * span);
                targetStep = Math.max(minStep, Math.min(maxStep, targetStep));
                int flags = showUi ? AudioManager.FLAG_SHOW_UI : 0;
                if (targetStep > minStep && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && am.isStreamMute(AudioManager.STREAM_MUSIC)) {
                    am.adjustStreamVolume(AudioManager.STREAM_MUSIC, AudioManager.ADJUST_UNMUTE, 0);
                }
                am.setStreamVolume(AudioManager.STREAM_MUSIC, targetStep, flags);
            }
        } catch (Exception ignored) {}
        JSObject status = buildSystemVolumeStatus();
        emitSystemVolumeChanged();
        call.resolve(status);
    }

    private static String sanitizeLrcFileName(String raw) {
        String base = raw != null ? raw.trim() : "";
        int slash = Math.max(base.lastIndexOf('/'), base.lastIndexOf('\\\\'));
        if (slash >= 0) base = base.substring(slash + 1);
        base = base.replaceAll("[<>:\\"/\\\\\\\\|?*\\\\x00-\\\\x1f]", "_").trim();
        base = base.replaceFirst("(?i)\\\\.(mp3|flac|wav|ogg|opus|m4a|aac|webm|mp4|alac|lrc)$", "").trim();
        base = base.replaceAll("\\\\.+$", "").trim();
        if (base.isEmpty()) base = "lyrics";
        if (base.length() > 140) base = base.substring(0, 140);
        return base + ".lrc";
    }

    private File getAppTnhacDir() {
        File extDir = getContext().getExternalFilesDir(null);
        File dir = new File(extDir != null ? extDir : getContext().getFilesDir(), "tnhac");
        if (!dir.exists()) {
            dir.mkdirs();
        }
        return dir;
    }

    private String readTextFromFile(File f) {
        if (f == null || !f.exists() || !f.isFile() || f.length() <= 0 || f.length() > 1024 * 1024) {
            return null;
        }
        try (InputStream is = new FileInputStream(f)) {
            byte[] buf = new byte[(int) f.length()];
            int off = 0;
            while (off < buf.length) {
                int n = is.read(buf, off, buf.length - off);
                if (n <= 0) break;
                off += n;
            }
            String text = new String(buf, 0, off, StandardCharsets.UTF_8).trim();
            return text.isEmpty() ? null : text;
        } catch (Exception ignored) {
            return null;
        }
    }

    private List<String> buildLrcCandidates(String fileName, String title, String artist) {
        List<String> candidates = new ArrayList<>();
        if (fileName != null && !fileName.trim().isEmpty()) {
            String candidate = sanitizeLrcFileName(fileName);
            if (!candidates.contains(candidate)) candidates.add(candidate);
        }
        if (artist != null && !artist.trim().isEmpty() && title != null && !title.trim().isEmpty()) {
            String candidate = sanitizeLrcFileName(artist + " - " + title);
            if (!candidates.contains(candidate)) candidates.add(candidate);
        }
        if (title != null && !title.trim().isEmpty()) {
            String candidate = sanitizeLrcFileName(title);
            if (!candidates.contains(candidate)) candidates.add(candidate);
        }
        return candidates;
    }

    private String findExistingLrcContent(String fileName, String title, String artist) {
        List<String> candidates = buildLrcCandidates(fileName, title, artist);

        File appDir = getAppTnhacDir();
        for (String name : candidates) {
            String txt = readTextFromFile(new File(appDir, name));
            if (txt != null) return txt;
        }

        try {
            File extRoot = Environment.getExternalStorageDirectory();
            if (extRoot != null) {
                File[] dirs = new File[]{
                        new File(extRoot, "tnhac"),
                        new File(extRoot, "Download/tnhac"),
                        new File(extRoot, "Documents/tnhac")
                };
                for (File d : dirs) {
                    if (!d.exists() || !d.isDirectory()) continue;
                    for (String name : candidates) {
                        String txt = readTextFromFile(new File(d, name));
                        if (txt != null) return txt;
                    }
                }
            }
        } catch (Exception ignored) {}

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ContentResolver cr = getContext().getContentResolver();
            Uri filesUri = MediaStore.Files.getContentUri("external");
            for (String name : candidates) {
                try (Cursor c = cr.query(
                        filesUri,
                        new String[]{ MediaStore.MediaColumns._ID, MediaStore.MediaColumns.RELATIVE_PATH },
                        MediaStore.MediaColumns.DISPLAY_NAME + " = ? AND " + MediaStore.MediaColumns.RELATIVE_PATH + " LIKE ?",
                        new String[]{ name, "%tnhac%" },
                        null
                )) {
                    if (c != null && c.moveToFirst()) {
                        long id = c.getLong(0);
                        Uri uri = ContentUris.withAppendedId(filesUri, id);
                        try (InputStream is = cr.openInputStream(uri)) {
                            if (is != null) {
                                ByteArrayOutputStream baos = new ByteArrayOutputStream();
                                byte[] buf = new byte[8192];
                                int n;
                                while ((n = is.read(buf)) != -1) baos.write(buf, 0, n);
                                String txt = new String(baos.toByteArray(), StandardCharsets.UTF_8).trim();
                                if (!txt.isEmpty()) return txt;
                            }
                        }
                    }
                } catch (Exception ignored) {}
            }
        }
        return null;
    }

    @PluginMethod
    public void readLrcFile(PluginCall call) {
        String fileName = call.getString("fileName", "");
        String title = call.getString("title", "");
        String artist = call.getString("artist", "");
        executor.submit(() -> {
            String found = findExistingLrcContent(fileName, title, artist);
            JSObject ret = new JSObject();
            if (found != null && !found.isEmpty()) {
                ret.put("found", true);
                ret.put("content", found);
            } else {
                ret.put("found", false);
            }
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void saveLrcFile(PluginCall call) {
        String rawFileName = call.getString("fileName", "");
        String title = call.getString("title", "");
        String artist = call.getString("artist", "");
        String content = call.getString("content", "");
        if (content == null || content.trim().isEmpty()) {
            call.reject("Nội dung lời .lrc trống.");
            return;
        }
        String baseInput = !rawFileName.trim().isEmpty()
                ? rawFileName
                : (!artist.trim().isEmpty() && !title.trim().isEmpty() ? artist + " - " + title : title);
        String safeName = sanitizeLrcFileName(baseInput);
        byte[] bytes = content.getBytes(StandardCharsets.UTF_8);

        executor.submit(() -> {
            String displayPath = "tnhac/" + safeName;
            boolean savedAny = false;

            // 1. Always save reliable app-accessible copy in external files tnhac/
            try {
                File appFile = new File(getAppTnhacDir(), safeName);
                try (FileOutputStream fos = new FileOutputStream(appFile)) {
                    fos.write(bytes);
                }
                savedAny = true;
            } catch (Exception ignored) {}

            // 2. Save user-visible .lrc in public storage tnhac/ (Download/tnhac on Android 10+, /tnhac on older Android)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                try {
                    ContentResolver cr = getContext().getContentResolver();
                    Uri downloadsUri = MediaStore.Downloads.EXTERNAL_CONTENT_URI;
                    String relPath = Environment.DIRECTORY_DOWNLOADS + "/tnhac/";
                    try {
                        cr.delete(
                                downloadsUri,
                                MediaStore.MediaColumns.DISPLAY_NAME + " = ? AND " + MediaStore.MediaColumns.RELATIVE_PATH + " = ?",
                                new String[]{ safeName, relPath }
                        );
                    } catch (Exception ignored) {}

                    ContentValues values = new ContentValues();
                    values.put(MediaStore.MediaColumns.DISPLAY_NAME, safeName);
                    values.put(MediaStore.MediaColumns.MIME_TYPE, "text/plain");
                    values.put(MediaStore.MediaColumns.RELATIVE_PATH, relPath);
                    values.put(MediaStore.MediaColumns.IS_PENDING, 1);
                    Uri inserted = cr.insert(downloadsUri, values);
                    if (inserted != null) {
                        try (OutputStream os = cr.openOutputStream(inserted, "w")) {
                            if (os != null) {
                                os.write(bytes);
                                os.flush();
                            }
                        }
                        ContentValues doneVals = new ContentValues();
                        doneVals.put(MediaStore.MediaColumns.IS_PENDING, 0);
                        cr.update(inserted, doneVals, null, null);
                        displayPath = "Download/tnhac/" + safeName;
                        savedAny = true;
                    }
                } catch (Exception ignored) {}
            } else {
                try {
                    File pubDir = new File(Environment.getExternalStorageDirectory(), "tnhac");
                    if (!pubDir.exists()) pubDir.mkdirs();
                    if (pubDir.exists() && pubDir.canWrite()) {
                        File pubFile = new File(pubDir, safeName);
                        try (FileOutputStream fos = new FileOutputStream(pubFile)) {
                            fos.write(bytes);
                        }
                        displayPath = "tnhac/" + safeName;
                        savedAny = true;
                    }
                } catch (Exception ignored) {}
            }

            if (!savedAny) {
                call.reject("Không thể ghi tệp .lrc vào thư mục tnhac.");
                return;
            }
            JSObject ret = new JSObject();
            ret.put("ok", true);
            ret.put("fileName", safeName);
            ret.put("path", displayPath);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void deleteLrcFile(PluginCall call) {
        String rawFileName = call.getString("fileName", "");
        String title = call.getString("title", "");
        String artist = call.getString("artist", "");
        executor.submit(() -> {
            List<String> candidates = buildLrcCandidates(rawFileName, title, artist);
            boolean deleted = false;
            for (String lrcName : candidates) {
                try {
                    File appFile = new File(getAppTnhacDir(), lrcName);
                    if (appFile.exists() && appFile.delete()) deleted = true;
                } catch (Exception ignored) {}
                try {
                    File pubFile = new File(new File(Environment.getExternalStorageDirectory(), "tnhac"), lrcName);
                    if (pubFile.exists() && pubFile.delete()) deleted = true;
                } catch (Exception ignored) {}
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    try {
                        ContentResolver cr = getContext().getContentResolver();
                        Uri downloadsUri = MediaStore.Downloads.EXTERNAL_CONTENT_URI;
                        String relPath = Environment.DIRECTORY_DOWNLOADS + "/tnhac/";
                        int rows = cr.delete(
                                downloadsUri,
                                MediaStore.MediaColumns.DISPLAY_NAME + " = ? AND " + MediaStore.MediaColumns.RELATIVE_PATH + " = ?",
                                new String[]{ lrcName, relPath }
                        );
                        if (rows > 0) deleted = true;
                    } catch (Exception ignored) {}
                }
            }
            JSObject ret = new JSObject();
            ret.put("ok", true);
            ret.put("deleted", deleted);
            call.resolve(ret);
        });
    }

    public static void dispatchMediaAction(String action, long seekMs) {
        OfflineMusicPlugin plugin = activeInstance.get();
        if (plugin == null) return;
        JSObject data = new JSObject();
        data.put("action", action);
        if (seekMs >= 0) {
            data.put("seekSec", seekMs / 1000.0);
        }
        plugin.notifyListeners("mediaControlAction", data);
    }

    @PluginMethod
    public void setBackgroundPlaybackState(PluginCall call) {
        boolean playing = Boolean.TRUE.equals(call.getBoolean("playing", false));
        String title = call.getString("title", "TNhac");
        String artist = call.getString("artist", "Trình phát nhạc Hi-Res");
        String album = call.getString("album", "TNhac");
        double durationSec = call.getDouble("durationSec", 0.0);
        double positionSec = call.getDouble("positionSec", 0.0);

        try {
            Context ctx = getContext().getApplicationContext();
            Intent svc = new Intent(ctx, MusicPlaybackService.class);
            svc.setAction(MusicPlaybackService.ACTION_UPDATE);
            svc.putExtra("playing", playing);
            svc.putExtra("title", title);
            svc.putExtra("artist", artist);
            svc.putExtra("album", album);
            svc.putExtra("durationMs", (long) Math.max(0.0, durationSec * 1000.0));
            svc.putExtra("positionMs", (long) Math.max(0.0, positionSec * 1000.0));

            if (playing) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    ctx.startForegroundService(svc);
                } else {
                    ctx.startService(svc);
                }
            } else if (MusicPlaybackService.isRunning()) {
                ctx.startService(svc);
            }
        } catch (Exception ignored) {}

        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    private synchronized void startLocalHttpServer() {
        if (serverRunning && httpPort > 0) return;
        try {
            try {
                httpServerSocket = new ServerSocket();
                httpServerSocket.setReuseAddress(true);
                httpServerSocket.bind(new InetSocketAddress(InetAddress.getByName("0.0.0.0"), 38472), 64);
            } catch (IOException busy) {
                httpServerSocket = new ServerSocket(0, 64, InetAddress.getByName("0.0.0.0"));
            }
            httpPort = httpServerSocket.getLocalPort();
            serverRunning = true;
            executor.submit(() -> {
                while (serverRunning && httpServerSocket != null && !httpServerSocket.isClosed()) {
                    try {
                        Socket client = httpServerSocket.accept();
                        executor.submit(() -> handleHttpClient(client));
                    } catch (IOException ignored) {
                        if (!serverRunning) break;
                    }
                }
            });
        } catch (IOException e) {
            httpPort = 0;
        }
    }

    private String getDeviceRealName() {
        try {
            ContentResolver cr = getContext().getContentResolver();
            String devName = Settings.Global.getString(cr, "device_name");
            if (devName != null && !devName.trim().isEmpty()) {
                return devName.trim();
            }
            String btName = Settings.Secure.getString(cr, "bluetooth_name");
            if (btName != null && !btName.trim().isEmpty()) {
                return btName.trim();
            }
        } catch (Exception ignored) {}

        String manufacturer = Build.MANUFACTURER != null ? Build.MANUFACTURER.trim() : "";
        String model = Build.MODEL != null ? Build.MODEL.trim() : "Android";
        if (!manufacturer.isEmpty() && !model.toLowerCase(Locale.ROOT).startsWith(manufacturer.toLowerCase(Locale.ROOT))) {
            String cap = manufacturer.substring(0, 1).toUpperCase(Locale.ROOT) + manufacturer.substring(1);
            return cap + " " + model;
        }
        return model;
    }

    private String getLanIpv4Address() {
        String generalLan = null;
        String fallbackSiteLocal = null;
        try {
            Enumeration<NetworkInterface> interfaces = NetworkInterface.getNetworkInterfaces();
            while (interfaces != null && interfaces.hasMoreElements()) {
                NetworkInterface nif = interfaces.nextElement();
                if (!nif.isUp() || nif.isLoopback()) continue;
                String ifName = nif.getName() != null ? nif.getName().toLowerCase(Locale.ROOT) : "";
                boolean isCellularOrVpn = ifName.startsWith("rmnet") || ifName.startsWith("ccmni")
                        || ifName.startsWith("tun") || ifName.startsWith("ppp")
                        || ifName.startsWith("dummy") || ifName.startsWith("v4-");
                boolean isPreferredWifi = ifName.startsWith("wlan") || ifName.startsWith("ap")
                        || ifName.startsWith("swlan") || ifName.startsWith("softap")
                        || ifName.startsWith("wifi") || ifName.startsWith("eth");

                Enumeration<InetAddress> addrs = nif.getInetAddresses();
                while (addrs.hasMoreElements()) {
                    InetAddress addr = addrs.nextElement();
                    if (addr instanceof Inet4Address && !addr.isLoopbackAddress() && addr.isSiteLocalAddress()) {
                        String host = addr.getHostAddress();
                        if (isPreferredWifi) {
                            return host;
                        }
                        if (!isCellularOrVpn && generalLan == null) {
                            generalLan = host;
                        }
                        if (fallbackSiteLocal == null) {
                            fallbackSiteLocal = host;
                        }
                    }
                }
            }
        } catch (Exception ignored) {}

        try {
            WifiManager wm = (WifiManager) getContext().getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            if (wm != null) {
                WifiInfo info = wm.getConnectionInfo();
                if (info != null) {
                    int ipInt = info.getIpAddress();
                    if (ipInt != 0) {
                        return String.format(Locale.US, "%d.%d.%d.%d",
                                (ipInt & 0xff), (ipInt >> 8 & 0xff), (ipInt >> 16 & 0xff), (ipInt >> 24 & 0xff));
                    }
                }
            }
        } catch (Exception ignored) {}

        if (generalLan != null) return generalLan;
        if (fallbackSiteLocal != null) return fallbackSiteLocal;
        return "127.0.0.1";
    }

    @PluginMethod
    public void getServerInfo(PluginCall call) {
        startLocalHttpServer();
        String lanIp = getLanIpv4Address();
        JSObject ret = new JSObject();
        ret.put("port", httpPort);
        ret.put("lanIp", lanIp);
        ret.put("baseUrl", "http://127.0.0.1:" + httpPort);
        ret.put("lanBaseUrl", "http://" + lanIp + ":" + httpPort);
        ret.put("deviceName", getDeviceRealName());
        call.resolve(ret);
    }

    private static String fixMojibake(String raw) {
        if (raw == null) return "";
        String clean = raw.replace("\\0", "").trim();
        if (clean.isEmpty()) return "";
        boolean hasTelltale = false;
        for (int i = 0; i < clean.length(); i++) {
            char ch = clean.charAt(i);
            if (ch == 0x00C2 || ch == 0x00C3 || ch == 0x00C4 || ch == 0x00C5 || ch == 0x00E1 || ch == 0x00E2) {
                hasTelltale = true;
                break;
            }
        }
        if (hasTelltale) {
            try {
                byte[] latin1 = clean.getBytes(StandardCharsets.ISO_8859_1);
                String decoded = new String(latin1, StandardCharsets.UTF_8);
                if (!decoded.contains("\\uFFFD")) {
                    return decoded.trim();
                }
            } catch (Exception ignored) {}
        }
        return clean;
    }

    private static String normalizeAudioMime(String fileName, String rawMime) {
        String lowerName = fileName != null ? fileName.toLowerCase(Locale.ROOT) : "";
        String ext = "";
        int dot = lowerName.lastIndexOf('.');
        if (dot >= 0 && dot + 1 < lowerName.length()) {
            ext = lowerName.substring(dot + 1);
        }
        switch (ext) {
            case "mp3": return "audio/mpeg";
            case "flac": return "audio/flac";
            case "wav": return "audio/wav";
            case "ogg": return "audio/ogg";
            case "opus": return "audio/ogg";
            case "m4a":
            case "mp4": return "audio/mp4";
            case "aac": return "audio/aac";
            case "webm": return "audio/webm";
            default: break;
        }
        if (rawMime != null) {
            String m = rawMime.toLowerCase(Locale.ROOT);
            if (m.contains("mp3") || m.contains("mpeg")) return "audio/mpeg";
            if (m.contains("flac")) return "audio/flac";
            if (m.contains("wav")) return "audio/wav";
            if (m.contains("mp4") || m.contains("m4a")) return "audio/mp4";
            if (m.contains("aac")) return "audio/aac";
            if (m.contains("ogg") || m.contains("opus")) return "audio/ogg";
            if (m.contains("webm")) return "audio/webm";
            if (m.startsWith("audio/")) return m;
        }
        return "audio/mpeg";
    }

    private int[] extractAudioSpec(Uri uri, String fileName, long fileSize, double durationSec) {
        // Returns [sampleRate, bitDepth, bitrateKbps, isLossless (0/1)]
        int sampleRate = 0;
        int bitDepth = 0;
        int bitrateKbps = 0;
        int isLossless = 0;
        String lower = fileName != null ? fileName.toLowerCase(Locale.ROOT) : "";
        String ext = "";
        int dot = lower.lastIndexOf('.');
        if (dot >= 0 && dot + 1 < lower.length()) ext = lower.substring(dot + 1);

        int readSize = ("mp3".equals(ext) || "ogg".equals(ext) || "opus".equals(ext)) ? 4096 : 16384;
        byte[] buf = new byte[readSize];
        int readLen = 0;
        int start = 0;
        try (InputStream is = getContext().getContentResolver().openInputStream(uri)) {
            if (is != null) {
                byte[] hdr = new byte[10];
                int hRead = 0;
                while (hRead < 10) {
                    int n = is.read(hdr, hRead, 10 - hRead);
                    if (n <= 0) break;
                    hRead += n;
                }
                if (hRead == 10 && hdr[0] == 'I' && hdr[1] == 'D' && hdr[2] == '3') {
                    long tagSize = ((hdr[6] & 0x7fL) << 21) | ((hdr[7] & 0x7fL) << 14) | ((hdr[8] & 0x7fL) << 7) | (hdr[9] & 0x7fL);
                    long skipped = 0;
                    while (skipped < tagSize) {
                        long s = is.skip(tagSize - skipped);
                        if (s <= 0) break;
                        skipped += s;
                    }
                } else if (hRead > 0) {
                    System.arraycopy(hdr, 0, buf, 0, hRead);
                    readLen = hRead;
                }
                while (readLen < buf.length) {
                    int n = is.read(buf, readLen, buf.length - readLen);
                    if (n <= 0) break;
                    readLen += n;
                }
            }
        } catch (Exception ignored) {}

        if (("flac".equals(ext) || (start + 42 <= readLen && buf[start] == 'f' && buf[start + 1] == 'L' && buf[start + 2] == 'a' && buf[start + 3] == 'C'))
                && start + 42 <= readLen) {
            int blockType = buf[start + 4] & 0x7f;
            if (blockType == 0) {
                int s = start + 8;
                sampleRate = ((buf[s + 10] & 0xff) << 12) | ((buf[s + 11] & 0xff) << 4) | ((buf[s + 12] & 0xf0) >>> 4);
                bitDepth = (((buf[s + 12] & 0x01) << 4) | ((buf[s + 13] & 0xf0) >>> 4)) + 1;
                isLossless = 1;
            }
        } else if (("wav".equals(ext) || (readLen >= 36 && buf[0] == 'R' && buf[1] == 'I' && buf[2] == 'F' && buf[3] == 'F'))
                && readLen >= 36) {
            int off = 12;
            while (off + 8 <= readLen) {
                String cid = new String(buf, off, 4, StandardCharsets.US_ASCII);
                int csize = (buf[off + 4] & 0xff) | ((buf[off + 5] & 0xff) << 8) | ((buf[off + 6] & 0xff) << 16) | ((buf[off + 7] & 0xff) << 24);
                int dOff = off + 8;
                if ("fmt ".equals(cid) && dOff + 16 <= readLen) {
                    int fmt = (buf[dOff] & 0xff) | ((buf[dOff + 1] & 0xff) << 8);
                    sampleRate = (buf[dOff + 4] & 0xff) | ((buf[dOff + 5] & 0xff) << 8) | ((buf[dOff + 6] & 0xff) << 16) | ((buf[dOff + 7] & 0xff) << 24);
                    int byteRate = (buf[dOff + 8] & 0xff) | ((buf[dOff + 9] & 0xff) << 8) | ((buf[dOff + 10] & 0xff) << 16) | ((buf[dOff + 11] & 0xff) << 24);
                    bitDepth = (buf[dOff + 14] & 0xff) | ((buf[dOff + 15] & 0xff) << 8);
                    if (fmt == 0xfffe && csize >= 40 && dOff + 20 <= readLen) {
                        int validBits = (buf[dOff + 18] & 0xff) | ((buf[dOff + 19] & 0xff) << 8);
                        if (validBits > 0) bitDepth = validBits;
                    }
                    if (byteRate > 0) bitrateKbps = (int) Math.round((byteRate * 8.0) / 1000.0);
                    isLossless = (fmt == 1 || fmt == 3 || fmt == 0xfffe) ? 1 : 0;
                    break;
                }
                if (csize < 0) break;
                off = dOff + csize + (csize % 2);
            }
        } else if ("m4a".equals(ext) || "mp4".equals(ext) || "alac".equals(ext)) {
            for (int i = 0; i <= readLen - 32; i++) {
                if (buf[i] == 'a' && buf[i + 1] == 'l' && buf[i + 2] == 'a' && buf[i + 3] == 'c') {
                    int compat = buf[i + 12] & 0xff;
                    int bd = buf[i + 13] & 0xff;
                    int ch = buf[i + 17] & 0xff;
                    int sr = ((buf[i + 28] & 0xff) << 24) | ((buf[i + 29] & 0xff) << 16) | ((buf[i + 30] & 0xff) << 8) | (buf[i + 31] & 0xff);
                    if (compat == 0 && (bd == 16 || bd == 20 || bd == 24 || bd == 32) && ch >= 1 && ch <= 8 && sr >= 8000 && sr <= 384000) {
                        sampleRate = sr;
                        bitDepth = bd;
                        isLossless = 1;
                        break;
                    }
                }
            }
        } else if ("mp3".equals(ext) && start + 4 < readLen) {
            int[] sr1 = {44100, 48000, 32000, 0};
            int[] br1 = {0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0};
            int lim = Math.min(readLen - 4, start + 16384);
            for (int i = start; i < lim; i++) {
                if ((buf[i] & 0xff) == 0xff && (buf[i + 1] & 0xe0) == 0xe0) {
                    int ver = (buf[i + 1] >>> 3) & 0x03;
                    int brIdx = (buf[i + 2] >>> 4) & 0x0f;
                    int srIdx = (buf[i + 2] >>> 2) & 0x03;
                    if (ver == 3 && brIdx > 0 && brIdx < 15 && srIdx < 3) {
                        sampleRate = sr1[srIdx];
                        bitrateKbps = br1[brIdx];
                        break;
                    }
                }
            }
        }

        if (bitrateKbps <= 0 && durationSec > 0 && fileSize > 0) {
            bitrateKbps = (int) Math.round((fileSize * 8.0) / (durationSec * 1000.0));
        }
        return new int[]{sampleRate, bitDepth, bitrateKbps, isLossless};
    }

    private boolean hasAudioPermission() {
        if (Build.VERSION.SDK_INT >= 33) {
            return getPermissionState("audio") == PermissionState.GRANTED ||
                   ContextCompat.checkSelfPermission(getContext(), Manifest.permission.READ_MEDIA_AUDIO) == PackageManager.PERMISSION_GRANTED;
        }
        return getPermissionState("storage") == PermissionState.GRANTED ||
               ContextCompat.checkSelfPermission(getContext(), Manifest.permission.READ_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED;
    }

    @PluginMethod
    public void scanOfflineMusic(PluginCall call) {
        if (!hasAudioPermission()) {
            if (Build.VERSION.SDK_INT >= 33) {
                requestPermissionForAlias("audio", call, "audioPermissionCallback");
            } else {
                requestPermissionForAlias("storage", call, "audioPermissionCallback");
            }
            return;
        }
        performMediaStoreScan(call);
    }

    @PermissionCallback
    private void audioPermissionCallback(PluginCall call) {
        if (hasAudioPermission()) {
            performMediaStoreScan(call);
        } else {
            JSObject res = new JSObject();
            res.put("tracks", new JSArray());
            res.put("folderName", "Bộ nhớ điện thoại");
            res.put("needsPermission", true);
            res.put("message", "Cần cấp quyền đọc âm thanh để quét nhạc trên máy.");
            call.resolve(res);
        }
    }

    private void performMediaStoreScan(PluginCall call) {
        startLocalHttpServer();
        executor.submit(() -> {
            JSArray tracks = new JSArray();
            String lanIp = getLanIpv4Address();
            String localBase = "http://127.0.0.1:" + httpPort;
            String lanBase = "http://" + lanIp + ":" + httpPort;

            ContentResolver cr = getContext().getContentResolver();
            Uri collection = MediaStore.Audio.Media.EXTERNAL_CONTENT_URI;
            String[] projection = new String[]{
                    MediaStore.Audio.Media._ID,
                    MediaStore.Audio.Media.TITLE,
                    MediaStore.Audio.Media.ARTIST,
                    MediaStore.Audio.Media.ALBUM,
                    MediaStore.Audio.Media.DURATION,
                    MediaStore.Audio.Media.DISPLAY_NAME,
                    MediaStore.Audio.Media.SIZE,
                    MediaStore.Audio.Media.MIME_TYPE,
                    MediaStore.Audio.Media.IS_MUSIC
            };

            try (Cursor cursor = cr.query(collection, projection, null, null, MediaStore.Audio.Media.DATE_ADDED + " DESC")) {
                if (cursor != null) {
                    int totalCount = cursor.getCount();
                    JSArray batch = new JSArray();
                    int idCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media._ID);
                    int titleCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.TITLE);
                    int artistCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.ARTIST);
                    int albumCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.ALBUM);
                    int durCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.DURATION);
                    int nameCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.DISPLAY_NAME);
                    int sizeCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.SIZE);
                    int mimeCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.MIME_TYPE);

                    while (cursor.moveToNext()) {
                        long mediaId = cursor.getLong(idCol);
                        String fileName = cursor.getString(nameCol);
                        if (fileName == null) fileName = "track-" + mediaId + ".mp3";
                        long size = cursor.getLong(sizeCol);
                        long durationMs = cursor.getLong(durCol);
                        if (size < 10240) continue;

                        String rawMime = cursor.getString(mimeCol);
                        String mime = normalizeAudioMime(fileName, rawMime);
                        Uri contentUri = ContentUris.withAppendedId(collection, mediaId);
                        String id = "offline-ms-" + mediaId;

                        allowedContentUris.put(id, contentUri);
                        trackMimeByUri.put(id, mime);

                        String title = fixMojibake(cursor.getString(titleCol));
                        if (title.isEmpty()) {
                            title = fileName.replaceFirst("\\\\.[^.]+$", "");
                        }
                        String artist = fixMojibake(cursor.getString(artistCol));
                        if (artist.isEmpty() || "<unknown>".equalsIgnoreCase(artist)) {
                            artist = "Nghệ sĩ chưa xác định";
                        }
                        String album = fixMojibake(cursor.getString(albumCol));
                        if (album.isEmpty()) album = "Bộ nhớ điện thoại";

                        String ext = "AUDIO";
                        int dot = fileName.lastIndexOf('.');
                        if (dot >= 0 && dot + 1 < fileName.length()) {
                            ext = fileName.substring(dot + 1).toUpperCase(Locale.ROOT);
                        }

                        double durationSec = Math.max(0, durationMs / 1000.0);
                        int[] spec = extractAudioSpec(contentUri, fileName, size, durationSec);
                        String qId = URLEncoder.encode(id, "UTF-8");
                        JSObject item = new JSObject();
                        item.put("id", id);
                        item.put("title", title);
                        item.put("artist", artist);
                        item.put("album", album);
                        item.put("duration", durationSec);
                        item.put("format", ext);
                        item.put("fileName", fileName);
                        item.put("fileSize", size);
                        item.put("mimeType", mime);
                        if (spec[0] > 0) item.put("sampleRate", spec[0]);
                        if (spec[1] > 0) item.put("bitDepth", spec[1]);
                        if (spec[2] > 0) item.put("bitrateKbps", spec[2]);
                        item.put("isLossless", spec[3] == 1);
                        item.put("localObjectUrl", localBase + "/local?id=" + qId);
                        item.put("lanStreamUrl", lanBase + "/local?id=" + qId);
                        item.put("coverUrl", localBase + "/cover?id=" + qId);
                        item.put("lanCoverUrl", lanBase + "/cover?id=" + qId);
                        tracks.put(item);
                        batch.put(item);

                        if (batch.length() >= 40) {
                            JSObject ev = new JSObject();
                            ev.put("scanned", tracks.length());
                            ev.put("total", Math.max(totalCount, tracks.length()));
                            ev.put("folderName", "Bộ nhớ điện thoại");
                            ev.put("currentFileName", fileName);
                            ev.put("batchTracks", batch);
                            notifyListeners("offlineScanProgress", ev);
                            batch = new JSArray();
                        }
                    }

                    if (batch.length() > 0) {
                        JSObject ev = new JSObject();
                        ev.put("scanned", tracks.length());
                        ev.put("total", Math.max(totalCount, tracks.length()));
                        ev.put("folderName", "Bộ nhớ điện thoại");
                        ev.put("batchTracks", batch);
                        notifyListeners("offlineScanProgress", ev);
                    }
                }
            } catch (Exception ignored) {}

            JSObject res = new JSObject();
            res.put("tracks", tracks);
            res.put("folderName", "Bộ nhớ điện thoại");
            res.put("needsPermission", false);
            call.resolve(res);
        });
    }

    @PluginMethod
    public void pickFolderAndScan(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        startActivityForResult(call, intent, "folderPickCallback");
    }

    @ActivityCallback
    private void folderPickCallback(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            JSObject res = new JSObject();
            res.put("tracks", new JSArray());
            res.put("folderName", "Thư mục đã chọn");
            res.put("canceled", true);
            call.resolve(res);
            return;
        }
        Uri treeUri = result.getData().getData();
        if (treeUri == null) {
            JSObject res = new JSObject();
            res.put("tracks", new JSArray());
            res.put("folderName", "Thư mục đã chọn");
            res.put("canceled", true);
            call.resolve(res);
            return;
        }
        try {
            getContext().getContentResolver().takePersistableUriPermission(
                    treeUri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
        } catch (Exception ignored) {}

        startLocalHttpServer();
        executor.submit(() -> {
            JSArray tracks = new JSArray();
            String lanIp = getLanIpv4Address();
            String localBase = "http://127.0.0.1:" + httpPort;
            String lanBase = "http://" + lanIp + ":" + httpPort;

            DocumentFile root = DocumentFile.fromTreeUri(getContext(), treeUri);
            String folderName = root != null && root.getName() != null ? root.getName() : "Thư mục nhạc";
            JSArray[] batchRef = new JSArray[]{ new JSArray() };
            if (root != null) {
                scanDocumentFolder(root, tracks, batchRef, folderName, localBase, lanBase, 0);
            }
            if (batchRef[0].length() > 0) {
                JSObject ev = new JSObject();
                ev.put("scanned", tracks.length());
                ev.put("total", tracks.length());
                ev.put("folderName", folderName);
                ev.put("batchTracks", batchRef[0]);
                notifyListeners("offlineScanProgress", ev);
            }

            JSObject res = new JSObject();
            res.put("tracks", tracks);
            res.put("folderName", folderName);
            res.put("canceled", false);
            call.resolve(res);
        });
    }

    private void scanDocumentFolder(DocumentFile dir, JSArray out, JSArray[] batchRef, String rootFolderName, String localBase, String lanBase, int depth) {
        if (depth > 4 || dir == null) return;
        DocumentFile[] children = dir.listFiles();
        for (DocumentFile f : children) {
            if (f.isDirectory()) {
                scanDocumentFolder(f, out, batchRef, rootFolderName, localBase, lanBase, depth + 1);
                continue;
            }
            String name = f.getName();
            if (name == null) continue;
            int dot = name.lastIndexOf('.');
            String ext = dot >= 0 ? name.substring(dot + 1).toLowerCase(Locale.ROOT) : "";
            if (!AUDIO_EXTS.contains(ext)) continue;

            Uri fileUri = f.getUri();
            String id = "offline-saf-" + Integer.toHexString(fileUri.toString().hashCode());
            String mime = normalizeAudioMime(name, f.getType());
            allowedContentUris.put(id, fileUri);
            trackMimeByUri.put(id, mime);

            String title = fixMojibake(name.replaceFirst("\\\\.[^.]+$", ""));
            String artist = "Nghệ sĩ chưa xác định";
            double durationSec = 0;

            MediaMetadataRetriever mmr = new MediaMetadataRetriever();
            try {
                mmr.setDataSource(getContext(), fileUri);
                String t = fixMojibake(mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE));
                String a = fixMojibake(mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST));
                String d = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION);
                if (!t.isEmpty()) title = t;
                if (!a.isEmpty()) artist = a;
                if (d != null) durationSec = Math.max(0, Long.parseLong(d) / 1000.0);
            } catch (Exception ignored) {
            } finally {
                try { mmr.release(); } catch (Exception ignored) {}
            }

            try {
                int[] spec = extractAudioSpec(fileUri, name, f.length(), durationSec);
                String qId = URLEncoder.encode(id, "UTF-8");
                JSObject item = new JSObject();
                item.put("id", id);
                item.put("title", title);
                item.put("artist", artist);
                item.put("album", dir.getName() != null ? dir.getName() : "Thư mục trên máy");
                item.put("duration", durationSec);
                item.put("format", ext.toUpperCase(Locale.ROOT));
                item.put("fileName", name);
                item.put("fileSize", f.length());
                item.put("mimeType", mime);
                if (spec[0] > 0) item.put("sampleRate", spec[0]);
                if (spec[1] > 0) item.put("bitDepth", spec[1]);
                if (spec[2] > 0) item.put("bitrateKbps", spec[2]);
                item.put("isLossless", spec[3] == 1);
                item.put("localObjectUrl", localBase + "/local?id=" + qId);
                item.put("lanStreamUrl", lanBase + "/local?id=" + qId);
                item.put("coverUrl", localBase + "/cover?id=" + qId);
                item.put("lanCoverUrl", lanBase + "/cover?id=" + qId);
                out.put(item);
                batchRef[0].put(item);
                if (batchRef[0].length() >= 30) {
                    JSObject ev = new JSObject();
                    ev.put("scanned", out.length());
                    ev.put("total", out.length());
                    ev.put("folderName", rootFolderName);
                    ev.put("currentFileName", name);
                    ev.put("batchTracks", batchRef[0]);
                    notifyListeners("offlineScanProgress", ev);
                    batchRef[0] = new JSArray();
                }
            } catch (Exception ignored) {}
        }
    }

    // ---------------- Built-in Wi-Fi LAN Sync Room (Zero Server) ----------------

    @PluginMethod
    public void startLanSyncRoom(PluginCall call) {
        startLocalHttpServer();
        String roomCode = call.getString("roomCode", "NGHECHUNG").trim().toUpperCase(Locale.ROOT);
        if (roomCode.isEmpty()) roomCode = "NGHECHUNG";
        String hostName = call.getString("hostName", getDeviceRealName());
        String clientId = call.getString("clientId", "host");

        stopLanSyncRoomInternal();
        synchronized (syncLock) {
            lanRoomCode = roomCode;
            lanHostName = hostName;
            lanPeers.clear();
            lanEvents.clear();
            lanEventSeq.set(0);
            lanRoomState = new JSONObject();
            try {
                JSONObject hostPeer = new JSONObject();
                hostPeer.put("clientId", clientId);
                hostPeer.put("deviceName", hostName);
                hostPeer.put("role", "host");
                hostPeer.put("joinedAt", System.currentTimeMillis());
                lanPeers.put(clientId, hostPeer);
            } catch (Exception ignored) {}
            lanRoomActive = true;
        }

        startLanRoomDiscoveryResponder();

        String lanIp = getLanIpv4Address();
        JSObject ret = new JSObject();
        ret.put("ok", true);
        ret.put("roomCode", roomCode);
        ret.put("lanIp", lanIp);
        ret.put("port", httpPort);
        ret.put("hostUrl", "http://" + lanIp + ":" + httpPort);
        call.resolve(ret);
    }

    @PluginMethod
    public void stopLanSyncRoom(PluginCall call) {
        stopLanSyncRoomInternal();
        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    private void stopLanSyncRoomInternal() {
        lanRoomActive = false;
        responderGen.incrementAndGet();
        synchronized (responderLock) {
            if (discoveryResponderSocket != null) {
                try { discoveryResponderSocket.close(); } catch (Exception ignored) {}
                discoveryResponderSocket = null;
            }
        }
        synchronized (syncLock) {
            lanPeers.clear();
            lanEvents.clear();
            lanRoomCode = "";
        }
    }

    private void startLanRoomDiscoveryResponder() {
        final int myGen = responderGen.incrementAndGet();
        executor.submit(() -> {
            WifiManager.MulticastLock lock = acquireMulticastLock();
            DatagramSocket sock = null;
            try {
                synchronized (responderLock) {
                    if (responderGen.get() != myGen || !lanRoomActive) return;
                    if (discoveryResponderSocket != null) {
                        try { discoveryResponderSocket.close(); } catch (Exception ignored) {}
                        discoveryResponderSocket = null;
                    }
                    sock = new DatagramSocket(null);
                    sock.setReuseAddress(true);
                    sock.setBroadcast(true);
                    try {
                        sock.bind(new InetSocketAddress(DISCOVERY_PORT));
                    } catch (IOException firstErr) {
                        try { Thread.sleep(120); } catch (InterruptedException ignored) {}
                        sock.bind(new InetSocketAddress(DISCOVERY_PORT));
                    }
                    discoveryResponderSocket = sock;
                }
                byte[] buf = new byte[1024];
                while (lanRoomActive && responderGen.get() == myGen && !sock.isClosed()) {
                    DatagramPacket pkt = new DatagramPacket(buf, buf.length);
                    sock.receive(pkt);
                    String msg = new String(pkt.getData(), 0, pkt.getLength(), StandardCharsets.UTF_8).trim();
                    if (!msg.startsWith(DISCOVER_TOKEN)) continue;

                    String lanIp = getLanIpv4Address();
                    JSONObject reply = new JSONObject();
                    reply.put("app", "TNhac");
                    reply.put("type", "apk-room");
                    reply.put("roomCode", lanRoomCode);
                    reply.put("hostName", lanHostName);
                    reply.put("hostUrl", "http://" + lanIp + ":" + httpPort);
                    reply.put("peerCount", lanPeers.size());
                    byte[] out = reply.toString().getBytes(StandardCharsets.UTF_8);
                    DatagramPacket resp = new DatagramPacket(out, out.length, pkt.getAddress(), pkt.getPort());
                    sock.send(resp);
                }
            } catch (Exception ignored) {
            } finally {
                if (sock != null) {
                    synchronized (responderLock) {
                        if (discoveryResponderSocket == sock) {
                            discoveryResponderSocket = null;
                        }
                    }
                    try { sock.close(); } catch (Exception ignored) {}
                }
                releaseMulticastLock(lock);
            }
        });
    }

    @PluginMethod
    public void discoverLanSyncRooms(PluginCall call) {
        int timeoutMs = call.getInt("timeoutMs", 2000);
        executor.submit(() -> {
            final JSArray rooms = new JSArray();
            final JSArray serverUrls = new JSArray();
            final Set<String> seenRooms = new HashSet<>();
            final Set<String> seenServers = new HashSet<>();
            final Object mergeLock = new Object();
            Set<String> localIps = new HashSet<>();
            List<String> subnetPrefixes = new ArrayList<>();
            Set<String> seenPrefixes = new HashSet<>();
            WifiManager.MulticastLock lock = acquireMulticastLock();

            try (DatagramSocket sock = new DatagramSocket()) {
                sock.setBroadcast(true);
                sock.setSoTimeout(260);
                byte[] query = DISCOVER_TOKEN.getBytes(StandardCharsets.UTF_8);

                List<InetAddress> targets = new ArrayList<>();
                Set<String> seenTargets = new HashSet<>();
                InetAddress bcastAll = InetAddress.getByName("255.255.255.255");
                targets.add(bcastAll);
                seenTargets.add(bcastAll.getHostAddress());

                Enumeration<NetworkInterface> nifs = NetworkInterface.getNetworkInterfaces();
                while (nifs != null && nifs.hasMoreElements()) {
                    NetworkInterface nif = nifs.nextElement();
                    if (!nif.isUp() || nif.isLoopback()) continue;
                    String ifName = nif.getName() != null ? nif.getName().toLowerCase(Locale.ROOT) : "";
                    boolean isCellularOrVpn = ifName.startsWith("rmnet") || ifName.startsWith("ccmni")
                            || ifName.startsWith("tun") || ifName.startsWith("ppp")
                            || ifName.startsWith("dummy") || ifName.startsWith("v4-");
                    for (InterfaceAddress ia : nif.getInterfaceAddresses()) {
                        InetAddress bc = ia.getBroadcast();
                        if (bc != null && !isCellularOrVpn && seenTargets.add(bc.getHostAddress())) {
                            targets.add(bc);
                        }
                        InetAddress addr = ia.getAddress();
                        if (addr instanceof Inet4Address && !addr.isLoopbackAddress() && addr.isSiteLocalAddress() && !isCellularOrVpn) {
                            byte[] raw = addr.getAddress();
                            String hostIp = addr.getHostAddress();
                            if (hostIp != null) {
                                localIps.add(hostIp);
                            }
                            String prefixStr = String.format(Locale.US, "%d.%d.%d.",
                                    raw[0] & 0xff, raw[1] & 0xff, raw[2] & 0xff);
                            if (seenPrefixes.add(prefixStr)) {
                                subnetPrefixes.add(prefixStr);
                            }
                            short prefix = ia.getNetworkPrefixLength();
                            if (bc == null && prefix > 0 && prefix < 32) {
                                int ipInt = ((raw[0] & 0xff) << 24) | ((raw[1] & 0xff) << 16)
                                        | ((raw[2] & 0xff) << 8) | (raw[3] & 0xff);
                                int mask = (int) (0xffffffffL << (32 - prefix));
                                int derived = ipInt | ~mask;
                                String derivedStr = String.format(Locale.US, "%d.%d.%d.%d",
                                        (derived >> 24) & 0xff, (derived >> 16) & 0xff,
                                        (derived >> 8) & 0xff, derived & 0xff);
                                if (seenTargets.add(derivedStr)) {
                                    targets.add(InetAddress.getByName(derivedStr));
                                }
                            }
                            if ((raw[3] & 0xff) != 1) {
                                String gwIp = prefixStr + "1";
                                if (seenTargets.add(gwIp)) {
                                    targets.add(InetAddress.getByName(gwIp));
                                }
                            }
                        }
                    }
                }

                // Also inspect WifiManager IP in case NetworkInterface omitted wlan0
                try {
                    WifiManager wm = (WifiManager) getContext().getApplicationContext().getSystemService(Context.WIFI_SERVICE);
                    if (wm != null) {
                        WifiInfo wInfo = wm.getConnectionInfo();
                        if (wInfo != null) {
                            int ipInt = wInfo.getIpAddress();
                            if (ipInt != 0) {
                                String wifiIp = String.format(Locale.US, "%d.%d.%d.%d",
                                        (ipInt & 0xff), (ipInt >> 8 & 0xff), (ipInt >> 16 & 0xff), (ipInt >> 24 & 0xff));
                                localIps.add(wifiIp);
                                String wifiPrefix = String.format(Locale.US, "%d.%d.%d.",
                                        (ipInt & 0xff), (ipInt >> 8 & 0xff), (ipInt >> 16 & 0xff));
                                if (seenPrefixes.add(wifiPrefix)) {
                                    subnetPrefixes.add(0, wifiPrefix);
                                }
                            }
                        }
                    }
                } catch (Exception ignored) {}

                long start = System.currentTimeMillis();
                long deadline = start + Math.max(700, Math.min(timeoutMs, 1600));
                int pulsesSent = 0;
                byte[] recvBuf = new byte[4096];

                while (System.currentTimeMillis() < deadline) {
                    long elapsed = System.currentTimeMillis() - start;
                    if (pulsesSent == 0 || (pulsesSent == 1 && elapsed >= 200) || (pulsesSent == 2 && elapsed >= 450)) {
                        for (InetAddress target : targets) {
                            try {
                                sock.send(new DatagramPacket(query, query.length, target, DISCOVERY_PORT));
                            } catch (Exception ignored) {}
                        }
                        pulsesSent++;
                    }
                    try {
                        DatagramPacket pkt = new DatagramPacket(recvBuf, recvBuf.length);
                        sock.receive(pkt);
                        String body = new String(pkt.getData(), 0, pkt.getLength(), StandardCharsets.UTF_8).trim();
                        JSONObject json = new JSONObject(body);
                        if (!"TNhac".equals(json.optString("app"))) continue;

                        String type = json.optString("type");
                        if ("node-server".equals(type)) {
                            String url = json.optString("serverUrl");
                            synchronized (mergeLock) {
                                if (!url.isEmpty() && seenServers.add(url)) {
                                    serverUrls.put(url);
                                }
                                JSONArray srvRooms = json.optJSONArray("rooms");
                                if (srvRooms != null) {
                                    for (int i = 0; i < srvRooms.length(); i++) {
                                        JSONObject r = srvRooms.getJSONObject(i);
                                        String code = r.optString("code");
                                        if (!code.isEmpty() && seenRooms.add(code + "@" + url)) {
                                            JSObject jsRoom = new JSObject();
                                            jsRoom.put("roomCode", code);
                                            jsRoom.put("hostName", r.optString("hostName", "TNhac Server"));
                                            jsRoom.put("hostUrl", url);
                                            jsRoom.put("peerCount", r.optInt("peerCount", 1));
                                            rooms.put(jsRoom);
                                        }
                                    }
                                }
                            }
                        } else if ("apk-room".equals(type)) {
                            String code = json.optString("roomCode");
                            String hostUrl = json.optString("hostUrl");
                            synchronized (mergeLock) {
                                if (!code.isEmpty() && !hostUrl.isEmpty() && seenRooms.add(code + "@" + hostUrl)) {
                                    JSObject jsRoom = new JSObject();
                                    jsRoom.put("roomCode", code);
                                    jsRoom.put("hostName", json.optString("hostName", "Thiết bị TNhac"));
                                    jsRoom.put("hostUrl", hostUrl);
                                    jsRoom.put("peerCount", json.optInt("peerCount", 1));
                                    rooms.put(jsRoom);
                                }
                            }
                        }
                    } catch (SocketTimeoutException ignored) {
                        // Continue loop to send next UDP pulse / listen until deadline
                    } catch (IOException err) {
                        break;
                    } catch (Exception ignored) {}
                }
            } catch (Exception ignored) {
            } finally {
                releaseMulticastLock(lock);
            }

            // Parallel HTTP /24 subnet scan fallback when routers or hotspots block UDP broadcasts
            if (rooms.length() == 0 && !subnetPrefixes.isEmpty()) {
                List<String> probeIps = new ArrayList<>();
                Set<String> seenProbeIps = new HashSet<>();
                int maxPrefixes = Math.min(2, subnetPrefixes.size());
                for (int pIdx = 0; pIdx < maxPrefixes; pIdx++) {
                    String gwIp = subnetPrefixes.get(pIdx) + "1";
                    if (!localIps.contains(gwIp) && seenProbeIps.add(gwIp)) {
                        probeIps.add(gwIp);
                    }
                }
                for (int pIdx = 0; pIdx < maxPrefixes; pIdx++) {
                    String prefix = subnetPrefixes.get(pIdx);
                    for (int hostNum = 2; hostNum <= 254; hostNum++) {
                        String ip = prefix + hostNum;
                        if (!localIps.contains(ip) && seenProbeIps.add(ip)) {
                            probeIps.add(ip);
                        }
                    }
                }

                if (!probeIps.isEmpty()) {
                    ExecutorService probePool = Executors.newFixedThreadPool(32);
                    CountDownLatch latch = new CountDownLatch(probeIps.size());
                    for (String targetIp : probeIps) {
                        probePool.submit(() -> {
                            try {
                                String candidateBase = "http://" + targetIp + ":38472";
                                boolean hostAlive = false;
                                HttpURLConnection conn = null;
                                try {
                                    conn = (HttpURLConnection) new URL(candidateBase + "/sync-room/info").openConnection();
                                    conn.setConnectTimeout(170);
                                    conn.setReadTimeout(240);
                                    int code = conn.getResponseCode();
                                    hostAlive = true;
                                    if (code == 200) {
                                        try (InputStream is = conn.getInputStream()) {
                                            ByteArrayOutputStream baos = new ByteArrayOutputStream();
                                            byte[] b = new byte[1024];
                                            int n;
                                            while ((n = is.read(b)) != -1) baos.write(b, 0, n);
                                            JSONObject info = new JSONObject(new String(baos.toByteArray(), StandardCharsets.UTF_8));
                                            if (info.optBoolean("ok", false)) {
                                                String rCode = info.optString("roomCode", "");
                                                String hUrl = info.optString("hostUrl", candidateBase);
                                                synchronized (mergeLock) {
                                                    if (!rCode.isEmpty() && seenRooms.add(rCode + "@" + hUrl)) {
                                                        JSObject jsRoom = new JSObject();
                                                        jsRoom.put("roomCode", rCode);
                                                        jsRoom.put("hostName", info.optString("hostName", "Thiết bị TNhac"));
                                                        jsRoom.put("hostUrl", hUrl);
                                                        jsRoom.put("peerCount", info.optInt("peerCount", 1));
                                                        rooms.put(jsRoom);
                                                    }
                                                }
                                            }
                                        }
                                    }
                                } catch (ConnectException ce) {
                                    // Host is reachable on Wi-Fi, port 38472 is just not listening -> check Node server :3000
                                    hostAlive = true;
                                } catch (Exception ignored) {
                                } finally {
                                    if (conn != null) conn.disconnect();
                                }

                                if (hostAlive) {
                                    String nodeBase = "http://" + targetIp + ":3000";
                                    HttpURLConnection nodeConn = null;
                                    try {
                                        nodeConn = (HttpURLConnection) new URL(nodeBase + "/api/sync/info").openConnection();
                                        nodeConn.setConnectTimeout(160);
                                        nodeConn.setReadTimeout(240);
                                        if (nodeConn.getResponseCode() == 200) {
                                            try (InputStream is = nodeConn.getInputStream()) {
                                                ByteArrayOutputStream baos = new ByteArrayOutputStream();
                                                byte[] b = new byte[2048];
                                                int n;
                                                while ((n = is.read(b)) != -1) baos.write(b, 0, n);
                                                JSONObject info = new JSONObject(new String(baos.toByteArray(), StandardCharsets.UTF_8));
                                                JSONArray activeRooms = info.optJSONArray("activeRooms");
                                                synchronized (mergeLock) {
                                                    if (seenServers.add(nodeBase)) {
                                                        serverUrls.put(nodeBase);
                                                    }
                                                    if (activeRooms != null) {
                                                        for (int i = 0; i < activeRooms.length(); i++) {
                                                            JSONObject r = activeRooms.getJSONObject(i);
                                                            String rCode = r.optString("code");
                                                            if (!rCode.isEmpty() && seenRooms.add(rCode + "@" + nodeBase)) {
                                                                JSObject jsRoom = new JSObject();
                                                                jsRoom.put("roomCode", rCode);
                                                                jsRoom.put("hostName", r.optString("hostName", "TNhac Server"));
                                                                jsRoom.put("hostUrl", nodeBase);
                                                                jsRoom.put("peerCount", r.optInt("peerCount", 1));
                                                                rooms.put(jsRoom);
                                                            }
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    } catch (Exception ignored) {
                                    } finally {
                                        if (nodeConn != null) nodeConn.disconnect();
                                    }
                                }
                            } finally {
                                latch.countDown();
                            }
                        });
                    }
                    try {
                        latch.await(1900, TimeUnit.MILLISECONDS);
                    } catch (InterruptedException ignored) {
                    } finally {
                        probePool.shutdownNow();
                    }
                }
            }

            JSObject res = new JSObject();
            synchronized (mergeLock) {
                res.put("rooms", rooms);
                res.put("serverUrls", serverUrls);
            }
            call.resolve(res);
        });
    }

    // ---------------- Native DLNA/UPnP Discovery & Cast ----------------

    @PluginMethod
    public void discoverDlnaDevices(PluginCall call) {
        int timeoutMs = call.getInt("timeoutMs", 3000);
        executor.submit(() -> {
            JSArray outDevices = new JSArray();
            Set<String> seenLocations = new HashSet<>();
            WifiManager.MulticastLock lock = acquireMulticastLock();

            try (DatagramSocket sock = new DatagramSocket()) {
                sock.setSoTimeout(Math.max(800, Math.min(timeoutMs, 4500)));
                String[] searchTargets = new String[]{
                        "urn:schemas-upnp-org:device:MediaRenderer:1",
                        "urn:schemas-upnp-org:service:AVTransport:1"
                };
                InetAddress ssdpAddr = InetAddress.getByName("239.255.255.250");
                for (String st : searchTargets) {
                    String msearch = "M-SEARCH * HTTP/1.1\\r\\n"
                            + "HOST: 239.255.255.250:1900\\r\\n"
                            + "MAN: \\"ssdp:discover\\"\\r\\n"
                            + "MX: 2\\r\\n"
                            + "ST: " + st + "\\r\\n\\r\\n";
                    byte[] bytes = msearch.getBytes(StandardCharsets.UTF_8);
                    sock.send(new DatagramPacket(bytes, bytes.length, ssdpAddr, 1900));
                }

                long deadline = System.currentTimeMillis() + Math.max(1000, timeoutMs);
                byte[] buf = new byte[4096];
                while (System.currentTimeMillis() < deadline) {
                    try {
                        DatagramPacket pkt = new DatagramPacket(buf, buf.length);
                        sock.receive(pkt);
                        String raw = new String(pkt.getData(), 0, pkt.getLength(), StandardCharsets.UTF_8);
                        String location = extractHeader(raw, "location");
                        if (location != null && seenLocations.add(location)) {
                            JSObject device = fetchDlnaDescription(location);
                            if (device != null) {
                                outDevices.put(device);
                            }
                        }
                    } catch (IOException e) {
                        break;
                    }
                }
            } catch (Exception ignored) {
            } finally {
                releaseMulticastLock(lock);
            }

            JSObject res = new JSObject();
            res.put("devices", outDevices);
            call.resolve(res);
        });
    }

    private static String extractHeader(String headers, String target) {
        for (String line : headers.split("\\r?\\n")) {
            int idx = line.indexOf(':');
            if (idx > 0) {
                String k = line.substring(0, idx).trim().toLowerCase(Locale.ROOT);
                if (k.equals(target)) {
                    return line.substring(idx + 1).trim();
                }
            }
        }
        return null;
    }

    private JSObject fetchDlnaDescription(String locationUrl) {
        try {
            URL url = new URL(locationUrl);
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setConnectTimeout(2500);
            conn.setReadTimeout(2500);
            try (InputStream is = conn.getInputStream()) {
                DocumentBuilderFactory dbf = DocumentBuilderFactory.newInstance();
                dbf.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
                Document doc = dbf.newDocumentBuilder().parse(is);

                String friendlyName = getTagText(doc, "friendlyName");
                String manufacturer = getTagText(doc, "manufacturer");
                String modelName = getTagText(doc, "modelName");
                String avControl = null;
                String renderControl = null;

                NodeList services = doc.getElementsByTagName("service");
                for (int i = 0; i < services.getLength(); i++) {
                    Element el = (Element) services.item(i);
                    String serviceType = getChildText(el, "serviceType");
                    String controlURL = getChildText(el, "controlURL");
                    if (controlURL == null || controlURL.isEmpty()) continue;
                    String resolved = new URL(url, controlURL).toString();
                    if (serviceType != null && serviceType.contains("AVTransport")) {
                        avControl = resolved;
                    } else if (serviceType != null && serviceType.contains("RenderingControl")) {
                        renderControl = resolved;
                    }
                }

                if (avControl == null) return null;
                JSObject dev = new JSObject();
                dev.put("id", locationUrl);
                dev.put("name", friendlyName != null && !friendlyName.isEmpty() ? friendlyName : url.getHost());
                dev.put("manufacturer", manufacturer != null ? manufacturer : "");
                dev.put("modelName", modelName != null ? modelName : "");
                dev.put("controlUrl", avControl);
                if (renderControl != null) dev.put("renderingControlUrl", renderControl);
                dev.put("location", locationUrl);
                dev.put("ip", url.getHost());
                return dev;
            }
        } catch (Exception e) {
            return null;
        }
    }

    private static String getTagText(Document doc, String tag) {
        NodeList list = doc.getElementsByTagName(tag);
        if (list.getLength() > 0 && list.item(0).getTextContent() != null) {
            return list.item(0).getTextContent().trim();
        }
        return null;
    }

    private static String getChildText(Element parent, String tag) {
        NodeList list = parent.getElementsByTagName(tag);
        if (list.getLength() > 0 && list.item(0).getTextContent() != null) {
            return list.item(0).getTextContent().trim();
        }
        return null;
    }

    private static String escapeXml(String s) {
        if (s == null) return "";
        return s.replace("&", "&amp;")
                .replace("<", "&lt;")
                .replace(">", "&gt;")
                .replace("\\"", "&quot;")
                .replace("'", "&apos;");
    }

    private void sendSoapRequest(String controlUrl, String serviceType, String action, String bodyInner) throws IOException {
        String envelope = "<?xml version=\\"1.0\\" encoding=\\"utf-8\\"?>"
                + "<s:Envelope xmlns:s=\\"http://schemas.xmlsoap.org/soap/envelope/\\" s:encodingStyle=\\"http://schemas.xmlsoap.org/soap/encoding/\\">"
                + "<s:Body><u:" + action + " xmlns:u=\\"" + serviceType + "\\">"
                + bodyInner
                + "</u:" + action + "></s:Body></s:Envelope>";
        HttpURLConnection conn = (HttpURLConnection) new URL(controlUrl).openConnection();
        conn.setRequestMethod("POST");
        conn.setConnectTimeout(4000);
        conn.setReadTimeout(4000);
        conn.setDoOutput(true);
        conn.setRequestProperty("Content-Type", "text/xml; charset=\\"utf-8\\"");
        conn.setRequestProperty("SOAPACTION", "\\"" + serviceType + "#" + action + "\\"");
        try (OutputStream os = conn.getOutputStream()) {
            os.write(envelope.getBytes(StandardCharsets.UTF_8));
        }
        int code = conn.getResponseCode();
        if (code < 200 || code >= 300) {
            throw new IOException("DLNA SOAP HTTP " + code);
        }
    }

    @PluginMethod
    public void castToDlnaDevice(PluginCall call) {
        String controlUrl = call.getString("controlUrl", "");
        String streamUrl = call.getString("streamUrl", "");
        String title = call.getString("title", "TNhac Track");
        String artist = call.getString("artist", "TNhac");
        String album = call.getString("album", "TNhac");
        String mimeType = call.getString("mimeType", "audio/mpeg");

        if (controlUrl.isEmpty() || streamUrl.isEmpty()) {
            call.reject("Thiếu controlUrl hoặc streamUrl.");
            return;
        }

        executor.submit(() -> {
            try {
                String didl = "<DIDL-Lite xmlns=\\"urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/\\" "
                        + "xmlns:dc=\\"http://purl.org/dc/elements/1.1/\\" "
                        + "xmlns:upnp=\\"urn:schemas-upnp-org:metadata-1-0/upnp/\\">"
                        + "<item id=\\"0\\" parentID=\\"-1\\" restricted=\\"1\\">"
                        + "<dc:title>" + escapeXml(title) + "</dc:title>"
                        + "<dc:creator>" + escapeXml(artist) + "</dc:creator>"
                        + "<upnp:album>" + escapeXml(album) + "</upnp:album>"
                        + "<upnp:class>object.item.audioItem.musicTrack</upnp:class>"
                        + "<res protocolInfo=\\"http-get:*:" + escapeXml(mimeType) + ":*\\">" + escapeXml(streamUrl) + "</res>"
                        + "</item></DIDL-Lite>";

                String avSvc = "urn:schemas-upnp-org:service:AVTransport:1";
                sendSoapRequest(controlUrl, avSvc, "SetAVTransportURI",
                        "<InstanceID>0</InstanceID><CurrentURI>" + escapeXml(streamUrl) + "</CurrentURI>"
                                + "<CurrentURIMetaData>" + escapeXml(didl) + "</CurrentURIMetaData>");
                sendSoapRequest(controlUrl, avSvc, "Play", "<InstanceID>0</InstanceID><Speed>1</Speed>");

                JSObject res = new JSObject();
                res.put("ok", true);
                call.resolve(res);
            } catch (Exception e) {
                call.reject("Lỗi phát DLNA: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void dlnaControl(PluginCall call) {
        String controlUrl = call.getString("controlUrl", "");
        String renderingControlUrl = call.getString("renderingControlUrl", "");
        String action = call.getString("action", "");
        double seekSec = call.getDouble("seekSec", 0.0);
        int volume = call.getInt("volume", 50);

        executor.submit(() -> {
            try {
                String avSvc = "urn:schemas-upnp-org:service:AVTransport:1";
                String rcSvc = "urn:schemas-upnp-org:service:RenderingControl:1";
                switch (action) {
                    case "pause":
                        sendSoapRequest(controlUrl, avSvc, "Pause", "<InstanceID>0</InstanceID>");
                        break;
                    case "resume":
                        sendSoapRequest(controlUrl, avSvc, "Play", "<InstanceID>0</InstanceID><Speed>1</Speed>");
                        break;
                    case "stop":
                        sendSoapRequest(controlUrl, avSvc, "Stop", "<InstanceID>0</InstanceID>");
                        break;
                    case "seek":
                        int total = Math.max(0, (int) Math.floor(seekSec));
                        String hms = String.format(Locale.US, "%02d:%02d:%02d", total / 3600, (total % 3600) / 60, total % 60);
                        sendSoapRequest(controlUrl, avSvc, "Seek",
                                "<InstanceID>0</InstanceID><Unit>REL_TIME</Unit><Target>" + hms + "</Target>");
                        break;
                    case "volume":
                        String targetRc = renderingControlUrl.isEmpty() ? controlUrl : renderingControlUrl;
                        sendSoapRequest(targetRc, rcSvc, "SetVolume",
                                "<InstanceID>0</InstanceID><Channel>Master</Channel><DesiredVolume>"
                                        + Math.max(0, Math.min(100, volume)) + "</DesiredVolume>");
                        break;
                    default:
                        call.reject("Lệnh DLNA không hợp lệ.");
                        return;
                }
                JSObject res = new JSObject();
                res.put("ok", true);
                call.resolve(res);
            } catch (Exception e) {
                call.reject("Lỗi điều khiển DLNA: " + e.getMessage());
            }
        });
    }

    private WifiManager.MulticastLock acquireMulticastLock() {
        try {
            WifiManager wm = (WifiManager) getContext().getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            if (wm != null) {
                WifiManager.MulticastLock lock = wm.createMulticastLock("TNhacLock");
                lock.setReferenceCounted(false);
                lock.acquire();
                return lock;
            }
        } catch (Exception ignored) {}
        return null;
    }

    private void releaseMulticastLock(WifiManager.MulticastLock lock) {
        if (lock != null) {
            try {
                if (lock.isHeld()) lock.release();
            } catch (Exception ignored) {}
        }
    }

    // ---------------- Embedded HTTP Server (/local, /cover, /sync-room/*) ----------------

    private void handleHttpClient(Socket socket) {
        try (Socket s = socket) {
            s.setSoTimeout(15000);
            BufferedInputStream in = new BufferedInputStream(s.getInputStream());
            OutputStream out = s.getOutputStream();

            String requestLine = readAsciiLine(in);
            if (requestLine == null || requestLine.isEmpty()) return;
            String[] parts = requestLine.split(" ");
            if (parts.length < 2) return;
            String method = parts[0].toUpperCase(Locale.ROOT);
            String fullPath = parts[1];

            Map<String, String> headers = new HashMap<>();
            String line;
            while ((line = readAsciiLine(in)) != null && !line.isEmpty()) {
                int idx = line.indexOf(':');
                if (idx > 0) {
                    headers.put(line.substring(0, idx).trim().toLowerCase(Locale.ROOT),
                            line.substring(idx + 1).trim());
                }
            }

            if ("OPTIONS".equals(method)) {
                sendCorsResponse(out, "204 No Content", "text/plain", new byte[0]);
                return;
            }

            String path = fullPath;
            String query = "";
            int qIdx = fullPath.indexOf('?');
            if (qIdx >= 0) {
                path = fullPath.substring(0, qIdx);
                query = fullPath.substring(qIdx + 1);
            }
            Map<String, String> params = parseQuery(query);

            if ("/local".equals(path)) {
                serveLocalAudio(out, method, params.get("id"), headers.get("range"));
                return;
            }
            if ("/cover".equals(path)) {
                serveLocalCover(out, method, params.get("id"));
                return;
            }
            if (path.startsWith("/sync-room/")) {
                byte[] bodyBytes = new byte[0];
                if ("POST".equals(method)) {
                    int len = 0;
                    try {
                        len = Integer.parseInt(headers.getOrDefault("content-length", "0"));
                    } catch (Exception ignored) {}
                    if (len > 0 && len <= 4 * 1024 * 1024) {
                        bodyBytes = readExactBytes(in, len);
                    }
                }
                handleSyncRoomHttp(out, method, path, params, new String(bodyBytes, StandardCharsets.UTF_8));
                return;
            }

            sendCorsResponse(out, "404 Not Found", "application/json; charset=utf-8",
                    "{\\"error\\":\\"Not found\\"}".getBytes(StandardCharsets.UTF_8));
        } catch (Exception ignored) {}
    }

    private void handleSyncRoomHttp(OutputStream out, String method, String path, Map<String, String> params, String bodyText) throws IOException {
        if ("/sync-room/info".equals(path) && "GET".equals(method)) {
            JSONObject resp = new JSONObject();
            synchronized (syncLock) {
                try {
                    resp.put("ok", lanRoomActive && !lanRoomCode.isEmpty());
                    resp.put("roomCode", lanRoomCode);
                    resp.put("hostName", lanHostName);
                    resp.put("hostUrl", "http://" + getLanIpv4Address() + ":" + httpPort);
                    resp.put("peerCount", lanPeers.size());
                } catch (Exception ignored) {}
            }
            sendCorsResponse(out, "200 OK", "application/json; charset=utf-8",
                    resp.toString().getBytes(StandardCharsets.UTF_8));
            return;
        }

        if ("/sync-room/join".equals(path) && "POST".equals(method)) {
            try {
                JSONObject req = new JSONObject(bodyText.isEmpty() ? "{}" : bodyText);
                String clientId = req.optString("clientId", "guest-" + System.currentTimeMillis());
                String name = req.optString("deviceName", "Thiết bị TNhac");
                String reqRole = req.optString("role", "guest");
                String reqRoomCode = req.optString("roomCode", "").trim().toUpperCase(Locale.ROOT);

                JSONObject resp = new JSONObject();
                synchronized (syncLock) {
                    if (!lanRoomActive || lanRoomCode.isEmpty()) {
                        JSONObject err = new JSONObject();
                        err.put("ok", false);
                        err.put("error", "Phòng chưa được mở trên thiết bị phát.");
                        sendCorsResponse(out, "404 Not Found", "application/json; charset=utf-8",
                                err.toString().getBytes(StandardCharsets.UTF_8));
                        return;
                    }
                    if (!"host".equals(reqRole) && !reqRoomCode.isEmpty() && !reqRoomCode.equalsIgnoreCase(lanRoomCode)) {
                        JSONObject err = new JSONObject();
                        err.put("ok", false);
                        err.put("error", "Không tìm thấy phòng \\"" + reqRoomCode + "\\" (đang mở: " + lanRoomCode + ").");
                        sendCorsResponse(out, "404 Not Found", "application/json; charset=utf-8",
                                err.toString().getBytes(StandardCharsets.UTF_8));
                        return;
                    }
                    String assignedRole = "host".equals(reqRole) ? "host" : "guest";
                    JSONObject peer = new JSONObject();
                    peer.put("clientId", clientId);
                    peer.put("deviceName", name);
                    peer.put("role", assignedRole);
                    peer.put("joinedAt", System.currentTimeMillis());
                    lanPeers.put(clientId, peer);

                    resp.put("ok", true);
                    resp.put("roomCode", lanRoomCode);
                    resp.put("role", assignedRole);
                    resp.put("peers", new JSONArray(lanPeers.values()));
                    resp.put("state", lanRoomState);
                }
                sendCorsResponse(out, "200 OK", "application/json; charset=utf-8",
                        resp.toString().getBytes(StandardCharsets.UTF_8));
                return;
            } catch (Exception e) {
                sendCorsResponse(out, "400 Bad Request", "application/json; charset=utf-8",
                        "{\\"error\\":\\"Invalid JSON\\"}".getBytes(StandardCharsets.UTF_8));
                return;
            }
        }

        if ("/sync-room/poll".equals(path) && "GET".equals(method)) {
            long since = 0;
            try { since = Long.parseLong(params.getOrDefault("since", "0")); } catch (Exception ignored) {}
            JSONObject resp = new JSONObject();
            synchronized (syncLock) {
                try {
                    resp.put("active", lanRoomActive);
                    resp.put("roomCode", lanRoomCode);
                    resp.put("hostName", lanHostName);
                    resp.put("peers", new JSONArray(lanPeers.values()));
                    JSONArray evArr = new JSONArray();
                    for (JSONObject ev : lanEvents) {
                        if (ev.optLong("seq", 0) > since) {
                            evArr.put(ev);
                        }
                    }
                    resp.put("events", evArr);
                } catch (Exception ignored) {}
            }
            sendCorsResponse(out, "200 OK", "application/json; charset=utf-8",
                    resp.toString().getBytes(StandardCharsets.UTF_8));
            return;
        }

        if ("/sync-room/event".equals(path) && "POST".equals(method)) {
            try {
                JSONObject req = new JSONObject(bodyText.isEmpty() ? "{}" : bodyText);
                String type = req.optString("type", "");
                String fromId = req.optString("clientId", "");
                synchronized (syncLock) {
                    if ("sync:command".equals(type)) {
                        String action = req.optString("action", "play");
                        double currentTime = req.optDouble("currentTime", 0.0);
                        boolean isPlaying = req.optBoolean("isPlaying", false);
                        if (req.has("track") && !req.isNull("track")) {
                            lanRoomState.put("track", req.getJSONObject("track"));
                        }
                        lanRoomState.put("currentTime", currentTime);
                        lanRoomState.put("isPlaying", isPlaying);
                        lanRoomState.put("updatedAt", System.currentTimeMillis());
                        lanRoomState.put("hostClientId", fromId);

                        JSONObject payload = new JSONObject();
                        payload.put("state", new JSONObject(lanRoomState.toString()));
                        payload.put("action", action);
                        payload.put("serverTime", System.currentTimeMillis());
                        appendSyncEvent("sync:state", fromId, payload);
                    } else if ("sync:signal".equals(type)) {
                        JSONObject payload = new JSONObject();
                        payload.put("toClientId", req.optString("toClientId", ""));
                        payload.put("signalType", req.optString("signalType", ""));
                        payload.put("data", req.opt("data"));
                        appendSyncEvent("sync:signal", fromId, payload);
                    } else if ("sync:p2p_tunnel".equals(type)) {
                        JSONObject payload = new JSONObject();
                        payload.put("toClientId", req.optString("toClientId", ""));
                        payload.put("payload", req.opt("payload"));
                        appendSyncEvent("sync:p2p_tunnel", fromId, payload);
                    }
                }
                sendCorsResponse(out, "200 OK", "application/json; charset=utf-8",
                        "{\\"ok\\":true}".getBytes(StandardCharsets.UTF_8));
                return;
            } catch (Exception e) {
                sendCorsResponse(out, "400 Bad Request", "application/json; charset=utf-8",
                        "{\\"error\\":\\"Invalid event\\"}".getBytes(StandardCharsets.UTF_8));
                return;
            }
        }

        if ("/sync-room/leave".equals(path) && "POST".equals(method)) {
            try {
                JSONObject req = new JSONObject(bodyText.isEmpty() ? "{}" : bodyText);
                String cid = req.optString("clientId", "");
                synchronized (syncLock) {
                    lanPeers.remove(cid);
                }
            } catch (Exception ignored) {}
            sendCorsResponse(out, "200 OK", "application/json; charset=utf-8",
                    "{\\"ok\\":true}".getBytes(StandardCharsets.UTF_8));
            return;
        }

        sendCorsResponse(out, "404 Not Found", "application/json; charset=utf-8",
                "{\\"error\\":\\"Unknown sync endpoint\\"}".getBytes(StandardCharsets.UTF_8));
    }

    private void appendSyncEvent(String type, String fromClientId, JSONObject payload) {
        try {
            JSONObject ev = new JSONObject();
            ev.put("seq", lanEventSeq.incrementAndGet());
            ev.put("type", type);
            ev.put("fromClientId", fromClientId);
            ev.put("payload", payload);
            lanEvents.add(ev);
            while (lanEvents.size() > 350) {
                lanEvents.remove(0);
            }
        } catch (Exception ignored) {}
    }

    private Uri resolveAuthorizedAudioUri(String id) {
        if (id == null) return null;
        Uri cached = allowedContentUris.get(id);
        if (cached != null) return cached;
        if (id.startsWith("offline-ms-") && hasAudioPermission()) {
            try {
                long mediaId = Long.parseLong(id.substring("offline-ms-".length()));
                Uri contentUri = ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, mediaId);
                try (Cursor c = getContext().getContentResolver().query(
                        contentUri,
                        new String[]{ MediaStore.Audio.Media.DISPLAY_NAME, MediaStore.Audio.Media.MIME_TYPE },
                        null, null, null)) {
                    if (c != null && c.moveToFirst()) {
                        String fileName = c.getString(0);
                        String rawMime = c.getString(1);
                        allowedContentUris.put(id, contentUri);
                        trackMimeByUri.put(id, normalizeAudioMime(fileName, rawMime));
                        return contentUri;
                    }
                }
            } catch (Exception ignored) {}
        }
        return null;
    }

    private void serveLocalAudio(OutputStream out, String method, String id, String rangeHeader) throws IOException {
        Uri uri = resolveAuthorizedAudioUri(id);
        if (uri == null) {
            sendCorsResponse(out, "404 Not Found", "text/plain", "Not found".getBytes(StandardCharsets.UTF_8));
            return;
        }
        String mime = trackMimeByUri.getOrDefault(id, "audio/mpeg");
        ContentResolver cr = getContext().getContentResolver();

        long fileSize = -1;
        try (Cursor c = cr.query(uri, new String[]{OpenableColumns.SIZE}, null, null, null)) {
            if (c != null && c.moveToFirst()) {
                int idx = c.getColumnIndex(OpenableColumns.SIZE);
                if (idx >= 0) fileSize = c.getLong(idx);
            }
        } catch (Exception ignored) {}

        if (fileSize <= 0) {
            try (InputStream is = cr.openInputStream(uri)) {
                if (is == null) {
                    sendCorsResponse(out, "404 Not Found", "text/plain", new byte[0]);
                    return;
                }
                ByteArrayOutputStream baos = new ByteArrayOutputStream();
                byte[] buf = new byte[16384];
                int n;
                while ((n = is.read(buf)) != -1) baos.write(buf, 0, n);
                byte[] full = baos.toByteArray();
                sendCorsResponse(out, "200 OK", mime, "HEAD".equals(method) ? new byte[0] : full, full.length);
                return;
            }
        }

        long start = 0;
        long end = fileSize - 1;
        boolean isRange = false;
        if (rangeHeader != null && rangeHeader.startsWith("bytes=")) {
            isRange = true;
            String spec = rangeHeader.substring(6).trim();
            int dash = spec.indexOf('-');
            if (dash >= 0) {
                String sPart = spec.substring(0, dash).trim();
                String ePart = spec.substring(dash + 1).trim();
                if (!sPart.isEmpty()) start = Long.parseLong(sPart);
                if (!ePart.isEmpty()) end = Math.min(fileSize - 1, Long.parseLong(ePart));
            }
        }
        if (start >= fileSize) start = 0;
        if (end < start) end = fileSize - 1;
        long contentLen = end - start + 1;

        StringBuilder hdr = new StringBuilder();
        hdr.append("HTTP/1.1 ").append(isRange ? "206 Partial Content" : "200 OK").append("\\r\\n");
        hdr.append("Content-Type: ").append(mime).append("\\r\\n");
        hdr.append("Accept-Ranges: bytes\\r\\n");
        hdr.append("Content-Length: ").append(contentLen).append("\\r\\n");
        if (isRange) {
            hdr.append("Content-Range: bytes ").append(start).append("-").append(end).append("/").append(fileSize).append("\\r\\n");
        }
        hdr.append("Access-Control-Allow-Origin: *\\r\\n");
        hdr.append("Access-Control-Expose-Headers: Content-Length, Content-Range, Accept-Ranges\\r\\n");
        hdr.append("Connection: close\\r\\n\\r\\n");
        out.write(hdr.toString().getBytes(StandardCharsets.US_ASCII));

        if (!"HEAD".equals(method)) {
            try (InputStream is = cr.openInputStream(uri)) {
                if (is != null) {
                    long toSkip = start;
                    while (toSkip > 0) {
                        long skipped = is.skip(toSkip);
                        if (skipped <= 0) {
                            if (is.read() == -1) break;
                            toSkip -= 1;
                        } else {
                            toSkip -= skipped;
                        }
                    }
                    byte[] buf = new byte[32768];
                    long remaining = contentLen;
                    while (remaining > 0) {
                        int n = is.read(buf, 0, (int) Math.min(buf.length, remaining));
                        if (n == -1) break;
                        out.write(buf, 0, n);
                        remaining -= n;
                    }
                }
            }
        }
        out.flush();
    }

    private void serveLocalCover(OutputStream out, String method, String id) throws IOException {
        Uri uri = resolveAuthorizedAudioUri(id);
        if (uri == null) {
            sendCorsResponse(out, "404 Not Found", "text/plain", new byte[0]);
            return;
        }
        byte[] art = null;
        MediaMetadataRetriever mmr = new MediaMetadataRetriever();
        try {
            mmr.setDataSource(getContext(), uri);
            art = mmr.getEmbeddedPicture();
        } catch (Exception ignored) {
        } finally {
            try { mmr.release(); } catch (Exception ignored) {}
        }

        if (art == null && Build.VERSION.SDK_INT >= 29) {
            try {
                Bitmap bmp = getContext().getContentResolver().loadThumbnail(uri, new Size(512, 512), null);
                if (bmp != null) {
                    ByteArrayOutputStream baos = new ByteArrayOutputStream();
                    bmp.compress(Bitmap.CompressFormat.JPEG, 86, baos);
                    art = baos.toByteArray();
                    bmp.recycle();
                }
            } catch (Exception ignored) {}
        }

        if (art == null && id != null && id.startsWith("offline-ms-")) {
            try {
                try (Cursor ac = getContext().getContentResolver().query(
                        uri,
                        new String[]{ MediaStore.Audio.Media.ALBUM_ID },
                        null, null, null)) {
                    if (ac != null && ac.moveToFirst()) {
                        long albumId = ac.getLong(0);
                        if (albumId > 0) {
                            Uri artUri = ContentUris.withAppendedId(
                                    Uri.parse("content://media/external/audio/albumart"), albumId);
                            try (InputStream ais = getContext().getContentResolver().openInputStream(artUri)) {
                                if (ais != null) {
                                    ByteArrayOutputStream baos = new ByteArrayOutputStream();
                                    byte[] buf = new byte[16384];
                                    int n;
                                    while ((n = ais.read(buf)) != -1) baos.write(buf, 0, n);
                                    byte[] loaded = baos.toByteArray();
                                    if (loaded.length > 0) art = loaded;
                                }
                            }
                        }
                    }
                }
            } catch (Exception ignored) {}
        }

        if (art == null || art.length == 0) {
            sendCorsResponse(out, "404 Not Found", "text/plain", new byte[0]);
            return;
        }
        sendCorsResponse(out, "200 OK", "image/jpeg", "HEAD".equals(method) ? new byte[0] : art, art.length);
    }

    private void sendCorsResponse(OutputStream out, String status, String contentType, byte[] body) throws IOException {
        sendCorsResponse(out, status, contentType, body, body.length);
    }

    private void sendCorsResponse(OutputStream out, String status, String contentType, byte[] body, int declaredLength) throws IOException {
        String hdr = "HTTP/1.1 " + status + "\\r\\n"
                + "Content-Type: " + contentType + "\\r\\n"
                + "Content-Length: " + declaredLength + "\\r\\n"
                + "Accept-Ranges: bytes\\r\\n"
                + "Access-Control-Allow-Origin: *\\r\\n"
                + "Access-Control-Allow-Methods: GET, HEAD, POST, OPTIONS\\r\\n"
                + "Access-Control-Allow-Headers: Content-Type, Range\\r\\n"
                + "Access-Control-Expose-Headers: Content-Length, Content-Range, Accept-Ranges\\r\\n"
                + "Connection: close\\r\\n\\r\\n";
        out.write(hdr.getBytes(StandardCharsets.US_ASCII));
        if (body.length > 0) {
            out.write(body);
        }
        out.flush();
    }

    private static String readAsciiLine(InputStream in) throws IOException {
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        int prev = -1;
        int b;
        while ((b = in.read()) != -1) {
            if (b == '\\n') {
                byte[] raw = baos.toByteArray();
                int len = raw.length;
                if (len > 0 && raw[len - 1] == '\\r') len--;
                return new String(raw, 0, len, StandardCharsets.US_ASCII);
            }
            baos.write(b);
            prev = b;
            if (baos.size() > 8192) break;
        }
        if (baos.size() == 0 && prev == -1) return null;
        return baos.toString(StandardCharsets.US_ASCII.name());
    }

    private static byte[] readExactBytes(InputStream in, int length) throws IOException {
        byte[] buf = new byte[length];
        int offset = 0;
        while (offset < length) {
            int n = in.read(buf, offset, length - offset);
            if (n == -1) break;
            offset += n;
        }
        if (offset == length) return buf;
        byte[] trimmed = new byte[offset];
        System.arraycopy(buf, 0, trimmed, 0, offset);
        return trimmed;
    }

    private static Map<String, String> parseQuery(String query) {
        Map<String, String> map = new HashMap<>();
        if (query == null || query.isEmpty()) return map;
        for (String pair : query.split("&")) {
            int idx = pair.indexOf('=');
            try {
                if (idx >= 0) {
                    String k = URLDecoder.decode(pair.substring(0, idx), "UTF-8");
                    String v = URLDecoder.decode(pair.substring(idx + 1), "UTF-8");
                    map.put(k, v);
                } else {
                    map.put(URLDecoder.decode(pair, "UTF-8"), "");
                }
            } catch (Exception ignored) {}
        }
        return map;
    }
}
`;

const MUSIC_PLAYBACK_SERVICE_JAVA = `package com.tnhac.player;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

public class MusicPlaybackService extends Service {
    public static final String ACTION_UPDATE = "com.tnhac.player.ACTION_UPDATE";
    public static final String ACTION_PLAY = "com.tnhac.player.ACTION_PLAY";
    public static final String ACTION_PAUSE = "com.tnhac.player.ACTION_PAUSE";
    public static final String ACTION_NEXT = "com.tnhac.player.ACTION_NEXT";
    public static final String ACTION_PREV = "com.tnhac.player.ACTION_PREV";
    public static final String ACTION_STOP = "com.tnhac.player.ACTION_STOP";

    private static final String CHANNEL_ID = "tnhac_playback_channel";
    private static final int NOTIFICATION_ID = 38470;

    private MediaSession mediaSession;
    private PowerManager.WakeLock cpuWakeLock;
    private WifiManager.WifiLock wifiLock;

    private static volatile boolean serviceRunning = false;
    private boolean isForeground = false;
    private boolean currentPlaying = false;
    private String currentTitle = "TNhac";
    private String currentArtist = "Trình phát nhạc";
    private String currentAlbum = "TNhac";
    private long currentDurationMs = 0L;
    private long currentPositionMs = 0L;

    public static boolean isRunning() {
        return serviceRunning;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        serviceRunning = true;
        createNotificationChannel();
        mediaSession = new MediaSession(this, "TNhacMediaSession");
        mediaSession.setCallback(new MediaSession.Callback() {
            @Override
            public void onPlay() {
                OfflineMusicPlugin.dispatchMediaAction("play", -1L);
            }

            @Override
            public void onPause() {
                OfflineMusicPlugin.dispatchMediaAction("pause", -1L);
            }

            @Override
            public void onSkipToNext() {
                OfflineMusicPlugin.dispatchMediaAction("next", -1L);
            }

            @Override
            public void onSkipToPrevious() {
                OfflineMusicPlugin.dispatchMediaAction("prev", -1L);
            }

            @Override
            public void onSeekTo(long pos) {
                OfflineMusicPlugin.dispatchMediaAction("seek", pos);
            }
        });
        mediaSession.setActive(true);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) {
            return START_NOT_STICKY;
        }
        String action = intent.getAction();
        if (ACTION_STOP.equals(action)) {
            releaseLocks();
            stopForegroundCompat(true);
            isForeground = false;
            stopSelf();
            return START_NOT_STICKY;
        }
        if (ACTION_PLAY.equals(action)) {
            OfflineMusicPlugin.dispatchMediaAction("play", -1L);
            return START_STICKY;
        }
        if (ACTION_PAUSE.equals(action)) {
            OfflineMusicPlugin.dispatchMediaAction("pause", -1L);
            return START_STICKY;
        }
        if (ACTION_NEXT.equals(action)) {
            OfflineMusicPlugin.dispatchMediaAction("next", -1L);
            return START_STICKY;
        }
        if (ACTION_PREV.equals(action)) {
            OfflineMusicPlugin.dispatchMediaAction("prev", -1L);
            return START_STICKY;
        }

        currentPlaying = intent.getBooleanExtra("playing", false);
        String t = intent.getStringExtra("title");
        String a = intent.getStringExtra("artist");
        String al = intent.getStringExtra("album");
        if (t != null && !t.isEmpty()) currentTitle = t;
        if (a != null && !a.isEmpty()) currentArtist = a;
        if (al != null && !al.isEmpty()) currentAlbum = al;
        currentDurationMs = Math.max(0L, intent.getLongExtra("durationMs", 0L));
        currentPositionMs = Math.max(0L, intent.getLongExtra("positionMs", 0L));

        updateMediaSession();
        Notification notification = buildNotification();

        if (currentPlaying) {
            acquireLocks();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            } else {
                startForeground(NOTIFICATION_ID, notification);
            }
            isForeground = true;
        } else {
            releaseLocks();
            if (isForeground) {
                NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
                if (nm != null) {
                    nm.notify(NOTIFICATION_ID, notification);
                }
                stopForegroundCompat(false);
                isForeground = false;
            }
        }
        return START_STICKY;
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        releaseLocks();
        stopForegroundCompat(true);
        stopSelf();
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        serviceRunning = false;
        releaseLocks();
        if (mediaSession != null) {
            mediaSession.setActive(false);
            mediaSession.release();
            mediaSession = null;
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void stopForegroundCompat(boolean removeNotification) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(removeNotification ? STOP_FOREGROUND_REMOVE : STOP_FOREGROUND_DETACH);
        } else {
            stopForeground(removeNotification);
        }
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    "Phát nhạc nền TNhac",
                    NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Giữ nhạc phát liên tục khi tắt màn hình hoặc chuyển ứng dụng");
            channel.setShowBadge(false);
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                nm.createNotificationChannel(channel);
            }
        }
    }

    private void updateMediaSession() {
        if (mediaSession == null) return;
        MediaMetadata.Builder meta = new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, currentTitle)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, currentArtist)
                .putString(MediaMetadata.METADATA_KEY_ALBUM, currentAlbum);
        if (currentDurationMs > 0) {
            meta.putLong(MediaMetadata.METADATA_KEY_DURATION, currentDurationMs);
        }
        mediaSession.setMetadata(meta.build());

        long actions = PlaybackState.ACTION_PLAY
                | PlaybackState.ACTION_PAUSE
                | PlaybackState.ACTION_PLAY_PAUSE
                | PlaybackState.ACTION_SKIP_TO_NEXT
                | PlaybackState.ACTION_SKIP_TO_PREVIOUS
                | PlaybackState.ACTION_SEEK_TO;
        PlaybackState state = new PlaybackState.Builder()
                .setActions(actions)
                .setState(
                        currentPlaying ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED,
                        currentPositionMs,
                        currentPlaying ? 1.0f : 0.0f
                )
                .build();
        mediaSession.setPlaybackState(state);
    }

    private PendingIntent makeActionPendingIntent(String action, int reqCode) {
        Intent i = new Intent(this, MusicPlaybackService.class);
        i.setAction(action);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getService(this, reqCode, i, flags);
    }

    private Notification buildNotification() {
        Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
        if (launch == null) {
            launch = new Intent(this, MainActivity.class);
        }
        launch.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(
                this,
                0,
                launch,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Notification.Action prevAction = new Notification.Action.Builder(
                android.R.drawable.ic_media_previous,
                "Bài trước",
                makeActionPendingIntent(ACTION_PREV, 1)
        ).build();

        Notification.Action playPauseAction = new Notification.Action.Builder(
                currentPlaying ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play,
                currentPlaying ? "Tạm dừng" : "Phát tiếp",
                makeActionPendingIntent(currentPlaying ? ACTION_PAUSE : ACTION_PLAY, 2)
        ).build();

        Notification.Action nextAction = new Notification.Action.Builder(
                android.R.drawable.ic_media_next,
                "Bài tiếp",
                makeActionPendingIntent(ACTION_NEXT, 3)
        ).build();

        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL_ID)
                : new Notification.Builder(this);

        builder.setSmallIcon(android.R.drawable.ic_media_play)
                .setContentTitle(currentTitle)
                .setContentText(currentArtist)
                .setSubText(currentPlaying ? "Đang phát nền" : "Đã tạm dừng")
                .setContentIntent(contentIntent)
                .setOngoing(currentPlaying)
                .setOnlyAlertOnce(true)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .addAction(prevAction)
                .addAction(playPauseAction)
                .addAction(nextAction)
                .setStyle(new Notification.MediaStyle()
                        .setMediaSession(mediaSession.getSessionToken())
                        .setShowActionsInCompactView(0, 1, 2));

        return builder.build();
    }

    private void acquireLocks() {
        try {
            if (cpuWakeLock == null) {
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    cpuWakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "TNhac:PlaybackWakeLock");
                    cpuWakeLock.setReferenceCounted(false);
                }
            }
            if (cpuWakeLock != null && !cpuWakeLock.isHeld()) {
                cpuWakeLock.acquire(6 * 60 * 60 * 1000L);
            }
        } catch (Exception ignored) {}

        try {
            if (wifiLock == null) {
                WifiManager wm = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
                if (wm != null) {
                    int mode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                            ? WifiManager.WIFI_MODE_FULL_LOW_LATENCY
                            : WifiManager.WIFI_MODE_FULL_HIGH_PERF;
                    wifiLock = wm.createWifiLock(mode, "TNhac:PlaybackWifiLock");
                    wifiLock.setReferenceCounted(false);
                }
            }
            if (wifiLock != null && !wifiLock.isHeld()) {
                wifiLock.acquire();
            }
        } catch (Exception ignored) {}
    }

    private void releaseLocks() {
        try {
            if (cpuWakeLock != null && cpuWakeLock.isHeld()) {
                cpuWakeLock.release();
            }
        } catch (Exception ignored) {}
        try {
            if (wifiLock != null && wifiLock.isHeld()) {
                wifiLock.release();
            }
        } catch (Exception ignored) {}
    }
}
`;

const MAIN_ACTIVITY_JAVA = `package com.tnhac.player;

import android.media.AudioManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.KeyEvent;
import android.webkit.WebSettings;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(OfflineMusicPlugin.class);
        super.onCreate(savedInstanceState);
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebSettings settings = this.bridge.getWebView().getSettings();
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
            settings.setMediaPlaybackRequiresUserGesture(false);
        }
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        int keyCode = event.getKeyCode();
        if (keyCode == KeyEvent.KEYCODE_VOLUME_UP
                || keyCode == KeyEvent.KEYCODE_VOLUME_DOWN
                || keyCode == KeyEvent.KEYCODE_VOLUME_MUTE) {
            new Handler(Looper.getMainLooper()).postDelayed(
                    OfflineMusicPlugin::notifyVolumeChanged,
                    40L
            );
        }
        return super.dispatchKeyEvent(event);
    }
}
`;

function patchAndroidManifest(manifestPath) {
  if (!fs.existsSync(manifestPath)) return;
  let xml = fs.readFileSync(manifestPath, 'utf8');

  const requiredPermissions = [
    '<uses-permission android:name="android.permission.INTERNET" />',
    '<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />',
    '<uses-permission android:name="android.permission.ACCESS_WIFI_STATE" />',
    '<uses-permission android:name="android.permission.CHANGE_WIFI_MULTICAST_STATE" />',
    '<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />',
    '<uses-permission android:name="android.permission.BLUETOOTH" android:maxSdkVersion="30" />',
    '<uses-permission android:name="android.permission.WAKE_LOCK" />',
    '<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />',
    '<uses-permission android:name="android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK" />',
    '<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_AUDIO" />',
    '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />',
  ];

  for (const perm of requiredPermissions) {
    const nameMatch = perm.match(/android:name="([^"]+)"/);
    if (nameMatch && !xml.includes(nameMatch[1])) {
      xml = xml.replace('<application', `    ${perm}\n\n    <application`);
    }
  }

  if (!xml.includes('android:usesCleartextTraffic')) {
    xml = xml.replace('<application', '<application\n        android:usesCleartextTraffic="true"');
  }

  if (!xml.includes('MusicPlaybackService')) {
    xml = xml.replace(
      '</application>',
      `    <service\n            android:name=".MusicPlaybackService"\n            android:enabled="true"\n            android:exported="false"\n            android:foregroundServiceType="mediaPlayback" />\n    </application>`
    );
  }

  fs.writeFileSync(manifestPath, xml, 'utf8');
}

function main() {
  if (!fs.existsSync(androidDir)) {
    console.log('[prepare-android] Creating Capacitor Android platform...');
    execSync('npx cap add android', { stdio: 'inherit', cwd: rootDir });
  }

  console.log('[prepare-android] Syncing Capacitor web assets...');
  execSync('npx cap sync android', { stdio: 'inherit', cwd: rootDir });

  fs.mkdirSync(javaPackagePath, { recursive: true });
  fs.writeFileSync(path.join(javaPackagePath, 'OfflineMusicPlugin.java'), OFFLINE_MUSIC_PLUGIN_JAVA, 'utf8');
  fs.writeFileSync(path.join(javaPackagePath, 'MusicPlaybackService.java'), MUSIC_PLAYBACK_SERVICE_JAVA, 'utf8');
  fs.writeFileSync(path.join(javaPackagePath, 'MainActivity.java'), MAIN_ACTIVITY_JAVA, 'utf8');

  const manifestPath = path.join(androidDir, 'app', 'src', 'main', 'AndroidManifest.xml');
  patchAndroidManifest(manifestPath);

  const appBuildGradlePath = path.join(androidDir, 'app', 'build.gradle');
  if (fs.existsSync(appBuildGradlePath)) {
    let gradle = fs.readFileSync(appBuildGradlePath, 'utf8');
    if (!gradle.includes('androidx.documentfile:documentfile')) {
      gradle = gradle.replace(
        'dependencies {',
        'dependencies {\n    implementation "androidx.documentfile:documentfile:1.0.1"'
      );
    }

    const rawVersionCode = Number.parseInt(process.env.APK_VERSION_CODE || '1', 10);
    const apkVersionCode = Number.isFinite(rawVersionCode) && rawVersionCode > 0 ? rawVersionCode : 1;
    const apkVersionName = (process.env.APK_VERSION_NAME || '1.0.0').replace(/["\\]/g, '').trim() || '1.0.0';

    gradle = gradle.replace(
      /\bversionCode\s+[^\r\n]+/,
      `versionCode ${apkVersionCode}`
    );
    gradle = gradle.replace(
      /\bversionName\s+[^\r\n]+/,
      `versionName "${apkVersionName}"`
    );

    if (!gradle.includes('signingConfigs {')) {
      gradle = gradle.replace(
        '    buildTypes {',
        `    signingConfigs {
        release {
            def ksPath = System.getenv("ANDROID_KEYSTORE_PATH")
            if (ksPath && file(ksPath).exists()) {
                storeFile file(ksPath)
                storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias System.getenv("ANDROID_KEY_ALIAS")
                keyPassword System.getenv("ANDROID_KEY_PASSWORD")
            }
        }
    }
    buildTypes {`
      );
    }

    if (!gradle.includes('signingConfig signingConfigs.release')) {
      gradle = gradle.replace(
        /buildTypes\s*\{\s*release\s*\{/,
        `buildTypes {
        release {
            def relKsPath = System.getenv("ANDROID_KEYSTORE_PATH")
            if (relKsPath && file(relKsPath).exists()) {
                signingConfig signingConfigs.release
            }`
      );
    }

    fs.writeFileSync(appBuildGradlePath, gradle, 'utf8');
  }

  const proguardPath = path.join(androidDir, 'app', 'proguard-rules.pro');
  if (fs.existsSync(proguardPath)) {
    let proguard = fs.readFileSync(proguardPath, 'utf8');
    if (!proguard.includes('com.tnhac.player')) {
      proguard += '\n-keep class com.tnhac.player.** { *; }\n';
      fs.writeFileSync(proguardPath, proguard, 'utf8');
    }
  }

  console.log('[prepare-android] Android project prepared successfully.');
}

main();
