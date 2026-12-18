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
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.ComponentCallbacks2;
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
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.Rect;
import android.graphics.RectF;
import android.media.AudioAttributes;
import android.media.AudioDeviceCallback;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.MediaMetadataRetriever;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.net.Uri;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.VibrationAttributes;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.util.Base64;
import android.util.Size;

import androidx.activity.result.ActivityResult;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.documentfile.provider.DocumentFile;
import androidx.mediarouter.app.MediaRouteChooserDialog;
import androidx.mediarouter.media.MediaRouteSelector;
import androidx.mediarouter.media.MediaRouter;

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

import com.google.android.gms.cast.CastDevice;
import com.google.android.gms.cast.CastMediaControlIntent;
import com.google.android.gms.cast.MediaInfo;
import com.google.android.gms.cast.MediaLoadRequestData;
import com.google.android.gms.cast.MediaSeekOptions;
import com.google.android.gms.cast.MediaStatus;
import com.google.android.gms.cast.framework.CastContext;
import com.google.android.gms.cast.framework.CastSession;
import com.google.android.gms.cast.framework.SessionManager;
import com.google.android.gms.cast.framework.SessionManagerListener;
import com.google.android.gms.cast.framework.media.RemoteMediaClient;
import com.google.android.gms.common.images.WebImage;

import fi.iki.elonen.NanoHTTPD;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.FilterInputStream;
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

    private static volatile Context appContext;
    private static TnhacNanoServer sharedNanoServer;
    private static volatile int httpPort = 0;
    private static volatile boolean serverRunning = false;
    private static final Object serverInitLock = new Object();
    private final ExecutorService executor = Executors.newCachedThreadPool();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    // Whitelisted content URIs exposed by /local and /cover (kept static for background NanoHTTPD streaming)
    private static final Map<String, Uri> allowedContentUris = new ConcurrentHashMap<>();
    private static final Map<String, String> trackMimeByUri = new ConcurrentHashMap<>();
    private static final Map<String, Integer> trackBitrateByUri = new ConcurrentHashMap<>();

    // Built-in Wi-Fi LAN Sync Room state (Zero external server required)
    private static final Object syncLock = new Object();
    private static volatile boolean lanRoomActive = false;
    private static String lanRoomCode = "";
    private static String lanHostName = "";
    private static JSONObject lanRoomState = new JSONObject();
    private static final Map<String, JSONObject> lanPeers = new LinkedHashMap<>();
    private static final List<JSONObject> lanEvents = new ArrayList<>();
    private static final AtomicLong lanEventSeq = new AtomicLong(0);
    private DatagramSocket discoveryResponderSocket;
    private final Object responderLock = new Object();
    private final AtomicInteger responderGen = new AtomicInteger(0);
    private BroadcastReceiver systemVolumeReceiver;
    private BroadcastReceiver mediaNotifReceiver;
    private Object audioDeviceCallback;
    private ContentObserver systemVolumeObserver;
    private static volatile WeakReference<OfflineMusicPlugin> activeInstance = new WeakReference<>(null);
    private static volatile boolean appInForeground = false;
    private static volatile boolean activelyPlayingStatic = false;
    private static volatile boolean keepServerAliveStatic = false;
    private static volatile String lastWidgetCoverUrl = "__UNSET__";
    private static volatile String expectedWidgetCoverUrl = "";
    private PowerManager.WakeLock cpuWakeLock;
    private WifiManager.WifiLock wifiLock;
    private MediaSession nativeMediaSession;

    private static final String PLAYBACK_CHANNEL_ID = "tnhac_playback_channel";
    private static final int PLAYBACK_NOTIFICATION_ID = 38470;
    private static final String ACTION_NOTIF_PLAY = "com.tnhac.player.NOTIF_PLAY";
    private static final String ACTION_NOTIF_PAUSE = "com.tnhac.player.NOTIF_PAUSE";
    private static final String ACTION_NOTIF_NEXT = "com.tnhac.player.NOTIF_NEXT";
    private static final String ACTION_NOTIF_PREV = "com.tnhac.player.NOTIF_PREV";
    private static final String ACTION_NOTIF_EXIT = "com.tnhac.player.NOTIF_EXIT";

    // Google Cast / Chromecast state
    private CastContext castContext;
    private MediaRouter mediaRouter;
    private MediaRouteSelector castSelector;
    private boolean castSessionListenerRegistered = false;
    private MediaRouter.Callback persistentCastCallback;
    private MediaRouter.Callback activeCastScanCallback;
    private WifiManager.MulticastLock castConnectMulticastLock;
    private final Map<String, MediaRouter.RouteInfo> discoveredCastRoutes = new ConcurrentHashMap<>();
    private WeakReference<MediaRouteChooserDialog> activeCastDialogRef = new WeakReference<>(null);
    private volatile CastSession currentCastSession;
    private volatile RemoteMediaClient.Callback remoteMediaCallback;
    private volatile String pendingCastRouteId;
    private volatile String pendingCastDeviceId;
    private volatile String pendingCastDeviceName;
    private volatile JSONObject pendingCastPayload;
    private volatile PluginCall pendingCastCall;
    private Runnable pendingCastTimeoutRunnable;
    private Runnable pendingCastRetryRunnable;
    private final AtomicLong castTrackSeq = new AtomicLong(0);
    private volatile long lastFinishedCastSeq = -1L;
    private volatile boolean castTrackActiveObserved = false;

    private final SessionManagerListener<CastSession> castSessionManagerListener = new SessionManagerListener<CastSession>() {
        @Override
        public void onSessionStarting(CastSession session) {
            emitCastStatusEvent(session, "connecting", "none");
        }

        @Override
        public void onSessionStarted(CastSession session, String sessionId) {
            attachCastSession(session);
            emitCastDevicesEvent();
            JSONObject payload = pendingCastPayload;
            PluginCall call = pendingCastCall;
            if (payload != null) {
                pendingCastPayload = null;
                pendingCastCall = null;
                pendingCastRouteId = null;
                pendingCastDeviceId = null;
                pendingCastDeviceName = null;
                cleanupPendingCastAttempt();
                loadMediaOnSession(session, payload, call);
            } else {
                cleanupPendingCastAttempt();
                emitCastStatusEvent(session, null, "none");
            }
        }

        @Override
        public void onSessionStartFailed(CastSession session, int error) {
            PluginCall call = pendingCastCall;
            pendingCastPayload = null;
            pendingCastCall = null;
            pendingCastRouteId = null;
            pendingCastDeviceId = null;
            pendingCastDeviceName = null;
            cleanupPendingCastAttempt();
            if (call != null) {
                call.reject("Không thể kết nối Chromecast (mã " + error + ").");
            }
            emitCastDisconnectedEvent("error");
            emitCastDevicesEvent();
        }

        @Override
        public void onSessionEnding(CastSession session) {
            // waiting for onSessionEnded
        }

        @Override
        public void onSessionEnded(CastSession session, int error) {
            detachCastSession(session);
            emitCastDisconnectedEvent(error != 0 ? "error" : "stopped");
            emitCastDevicesEvent();
        }

        @Override
        public void onSessionResuming(CastSession session, String sessionId) {
            emitCastStatusEvent(session, "connecting", "none");
        }

        @Override
        public void onSessionResumed(CastSession session, boolean wasSuspended) {
            attachCastSession(session);
            emitCastDevicesEvent();
            JSONObject payload = pendingCastPayload;
            PluginCall call = pendingCastCall;
            if (payload != null) {
                pendingCastPayload = null;
                pendingCastCall = null;
                pendingCastRouteId = null;
                pendingCastDeviceId = null;
                pendingCastDeviceName = null;
                cleanupPendingCastAttempt();
                loadMediaOnSession(session, payload, call);
            } else {
                cleanupPendingCastAttempt();
                emitCastStatusEvent(session, null, "none");
            }
        }

        @Override
        public void onSessionResumeFailed(CastSession session, int error) {
            detachCastSession(session);
            emitCastDisconnectedEvent("error");
        }

        @Override
        public void onSessionSuspended(CastSession session, int reason) {
            emitCastStatusEvent(session, "buffering", "none");
        }
    };

    private Context getAppCtx() {
        if (appContext != null) return appContext;
        Context ctx = getContext();
        if (ctx != null) {
            Context app = ctx.getApplicationContext();
            if (app != null) {
                appContext = app;
                return app;
            }
            return ctx;
        }
        return null;
    }

    public static void trimMemoryCaches(Context ctx, int level) {
        if (ctx != null && appContext == null) {
            appContext = ctx.getApplicationContext();
        }
        OfflineMusicPlugin plugin = activeInstance.get();
        if (plugin != null && level >= ComponentCallbacks2.TRIM_MEMORY_BACKGROUND) {
            boolean casting = plugin.currentCastSession != null && plugin.currentCastSession.isConnected();
            if (!casting) {
                plugin.discoveredCastRoutes.clear();
            }
        }
    }

    public static boolean isActivelyPlaying() {
        return activelyPlayingStatic;
    }

    @Override
    public void load() {
        super.load();
        Context ctx = getAppCtx();
        activeInstance = new WeakReference<>(this);
        appInForeground = true;
        stopLegacyPlaybackService(ctx);
        ensurePlaybackNotificationChannel(ctx);
        registerMediaNotificationReceiver(ctx);
        startLocalHttpServer();
        registerSystemVolumeListeners();
        mainHandler.post(this::initCastQuietly);
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        activeInstance = new WeakReference<>(this);
        appInForeground = true;
    }

    @Override
    protected void handleOnPause() {
        appInForeground = false;
        super.handleOnPause();
    }

    @Override
    protected void handleOnDestroy() {
        appInForeground = false;
        activelyPlayingStatic = false;
        keepServerAliveStatic = false;
        OfflineMusicPlugin cur = activeInstance.get();
        if (cur == this) {
            activeInstance = new WeakReference<>(null);
        }
        Context ctx = getAppCtx();
        unregisterMediaNotificationReceiver(ctx);
        cancelPlaybackStatusNotification(ctx);
        stopLegacyPlaybackService(ctx);
        releaseBackgroundLocks();
        releaseNativeMediaSession();
        unregisterSystemVolumeListeners();
        cleanupPendingCastAttempt();

        try {
            MediaRouteChooserDialog dialog = activeCastDialogRef.get();
            if (dialog != null && dialog.isShowing()) {
                dialog.dismiss();
            }
        } catch (Exception ignored) {}
        activeCastDialogRef.clear();

        Runnable releaseCastListeners = () -> {
            try {
                if (mediaRouter != null && persistentCastCallback != null) {
                    mediaRouter.removeCallback(persistentCastCallback);
                    persistentCastCallback = null;
                }
            } catch (Exception ignored) {}
            try {
                if (castContext != null && castSessionListenerRegistered) {
                    castContext.getSessionManager().removeSessionManagerListener(castSessionManagerListener, CastSession.class);
                    castSessionListenerRegistered = false;
                }
            } catch (Exception ignored) {}
            detachCastSession(currentCastSession);
        };
        if (Looper.myLooper() == Looper.getMainLooper()) {
            releaseCastListeners.run();
        } else {
            mainHandler.post(releaseCastListeners);
        }
        mainHandler.removeCallbacksAndMessages(null);

        stopLanSyncRoomInternal();
        stopLocalHttpServerInternal();
        executor.shutdownNow();
        super.handleOnDestroy();
    }

    private void registerSystemVolumeListeners() {
        try {
            Context ctx = getAppCtx();
            if (ctx == null) return;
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
                am.registerAudioDeviceCallback(cb, mainHandler);
                audioDeviceCallback = cb;
            }
            if (systemVolumeObserver == null) {
                systemVolumeObserver = new ContentObserver(mainHandler) {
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
            Context ctx = getAppCtx();
            if (ctx == null) return;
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
            Context ctx = getAppCtx();
            AudioManager am = ctx != null ? (AudioManager) ctx.getSystemService(Context.AUDIO_SERVICE) : null;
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
        Context ctx = getAppCtx();
        File extDir = ctx != null ? ctx.getExternalFilesDir(null) : null;
        File baseDir = extDir != null ? extDir : (ctx != null ? ctx.getFilesDir() : new File("/tmp"));
        File dir = new File(baseDir, "tnhac");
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
            Context ctx = getAppCtx();
            if (ctx == null) return null;
            ContentResolver cr = ctx.getContentResolver();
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
                    Context ctx = getAppCtx();
                    ContentResolver cr = ctx != null ? ctx.getContentResolver() : null;
                    if (cr == null) throw new IOException("No ContentResolver");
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
                        Context ctx = getAppCtx();
                        if (ctx == null) continue;
                        ContentResolver cr = ctx.getContentResolver();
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

    public static boolean isPluginAlive() {
        return activeInstance.get() != null;
    }

    public static boolean isAppInForeground() {
        return appInForeground && activeInstance.get() != null;
    }

    public static void dispatchMediaAction(String action, long seekMs) {
        OfflineMusicPlugin plugin = activeInstance.get();
        if (plugin == null) return;
        JSObject data = new JSObject();
        data.put("action", action);
        if (seekMs >= 0) {
            data.put("seekSec", seekMs / 1000.0);
        }
        plugin.mainHandler.post(() -> plugin.notifyListeners("mediaControlAction", data));
    }

    public static void shutdownAndExitApp(Context ctx) {
        try {
            stopLocalHttpServerInternal();
        } catch (Exception ignored) {}
        OfflineMusicPlugin plugin = activeInstance.get();
        if (plugin != null) {
            try {
                plugin.stopLanSyncRoomInternal();
            } catch (Exception ignored) {}
            plugin.mainHandler.post(() -> {
                try {
                    android.app.Activity act = plugin.getActivity();
                    if (act != null && !act.isFinishing()) {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                            act.finishAndRemoveTask();
                        } else {
                            act.finishAffinity();
                        }
                    }
                } catch (Exception ignored) {}
            });
        }
    }

    @PluginMethod
    public void consumePendingWidgetAction(PluginCall call) {
        String action = "";
        long ts = 0L;
        try {
            Context ctx = appContext != null ? appContext : getContext().getApplicationContext();
            String[] result = TnhacKnittedWidgetProvider.consumePendingAction(ctx);
            if (result != null && result.length >= 2) {
                action = result[0] != null ? result[0] : "";
                ts = Long.parseLong(result[1] != null ? result[1] : "0");
            }
        } catch (Exception ignored) {}
        JSObject ret = new JSObject();
        ret.put("action", action);
        ret.put("ts", ts);
        call.resolve(ret);
    }

    @PluginMethod
    public void exitApp(PluginCall call) {
        try {
            activelyPlayingStatic = false;
            keepServerAliveStatic = false;
            releaseBackgroundLocks();
            releaseNativeMediaSession();
            Context ctx = appContext != null
                    ? appContext
                    : (getContext() != null ? getContext().getApplicationContext() : null);
            if (ctx != null) {
                TnhacKnittedWidgetProvider.saveAndUpdateWidgets(ctx, "Trình Phát TNhạc", "Đã dừng", false);
                TnhacLyricsWidgetProvider.saveAndUpdatePlayState(ctx, "Trình Phát TNhạc", "Đã dừng", false);
                cancelPlaybackStatusNotification(ctx);
                stopLegacyPlaybackService(ctx);
                shutdownAndExitApp(ctx);
            }
        } catch (Exception ignored) {}
        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void setBackgroundPlaybackState(PluginCall call) {
        boolean playing = Boolean.TRUE.equals(call.getBoolean("playing", false));
        boolean keepServerAlive = Boolean.TRUE.equals(call.getBoolean("keepServerAlive", false));
        boolean casting = Boolean.TRUE.equals(call.getBoolean("casting", false));
        String title = call.getString("title", "TNhac");
        String artist = call.getString("artist", "Trình phát nhạc Hi-Res");
        String album = call.getString("album", "TNhac");
        String coverUrl = call.getString("coverUrl", "");
        double durationSec = call.getDouble("durationSec", 0.0);
        double positionSec = call.getDouble("positionSec", 0.0);

        updateBackgroundServiceState(playing, keepServerAlive, casting, title, artist, album, coverUrl, durationSec, positionSec);

        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void vibratePattern(PluginCall call) {
        boolean vibrated = false;
        try {
            Context ctx = appContext != null
                    ? appContext
                    : (getContext() != null ? getContext().getApplicationContext() : null);
            if (ctx != null) {
                Vibrator vibrator = null;
                if (Build.VERSION.SDK_INT >= 31) {
                    VibratorManager vm = (VibratorManager) ctx.getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                    if (vm != null) {
                        vibrator = vm.getDefaultVibrator();
                    }
                }
                if (vibrator == null) {
                    vibrator = (Vibrator) ctx.getSystemService(Context.VIBRATOR_SERVICE);
                }

                if (vibrator != null && vibrator.hasVibrator()) {
                    JSArray patternArr = call.getArray("pattern");
                    int requestedAmp = call.getInt("amplitude", 200);
                    int safeAmp = Math.max(1, Math.min(255, requestedAmp));

                    int count = patternArr != null ? patternArr.length() : 0;
                    long[] rawTimings;
                    if (count <= 0) {
                        rawTimings = new long[]{24L};
                    } else {
                        rawTimings = new long[count];
                        for (int i = 0; i < count; i += 1) {
                            long val = Math.max(0L, Math.min(1000L, patternArr.optLong(i, 20L)));
                            rawTimings[i] = val;
                        }
                    }

                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        VibrationEffect effect;
                        boolean hasAmpCtrl = vibrator.hasAmplitudeControl();
                        int oneShotAmp = hasAmpCtrl ? safeAmp : VibrationEffect.DEFAULT_AMPLITUDE;
                        if (rawTimings.length == 1) {
                            long dur = Math.max(10L, rawTimings[0]);
                            effect = VibrationEffect.createOneShot(dur, oneShotAmp);
                        } else if (hasAmpCtrl) {
                            int[] amps = new int[rawTimings.length];
                            for (int i = 0; i < rawTimings.length; i += 1) {
                                amps[i] = (i % 2 == 0 && rawTimings[i] > 0) ? safeAmp : 0;
                            }
                            effect = VibrationEffect.createWaveform(rawTimings, amps, -1);
                        } else {
                            long[] legacyTimings = new long[rawTimings.length + 1];
                            legacyTimings[0] = 0L;
                            System.arraycopy(rawTimings, 0, legacyTimings, 1, rawTimings.length);
                            effect = VibrationEffect.createWaveform(legacyTimings, -1);
                        }

                        if (Build.VERSION.SDK_INT >= 33) {
                            VibrationAttributes attrs = new VibrationAttributes.Builder()
                                    .setUsage(VibrationAttributes.USAGE_MEDIA)
                                    .build();
                            vibrator.vibrate(effect, attrs);
                        } else {
                            AudioAttributes attrs = new AudioAttributes.Builder()
                                    .setUsage(AudioAttributes.USAGE_MEDIA)
                                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                                    .build();
                            vibrator.vibrate(effect, attrs);
                        }
                        vibrated = true;
                    } else {
                        AudioAttributes attrs = new AudioAttributes.Builder()
                                .setUsage(AudioAttributes.USAGE_MEDIA)
                                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                                .build();
                        if (rawTimings.length == 1) {
                            vibrator.vibrate(Math.max(10L, rawTimings[0]), attrs);
                        } else {
                            long[] legacyTimings = new long[rawTimings.length + 1];
                            legacyTimings[0] = 0L;
                            System.arraycopy(rawTimings, 0, legacyTimings, 1, rawTimings.length);
                            vibrator.vibrate(legacyTimings, -1, attrs);
                        }
                        vibrated = true;
                    }
                }
            }
        } catch (Exception ignored) {}
        JSObject ret = new JSObject();
        ret.put("ok", vibrated);
        call.resolve(ret);
    }

    @PluginMethod
    public void openExternalUrl(PluginCall call) {
        String raw = call.getString("url", "");
        String trimmed = raw != null ? raw.trim() : "";
        boolean opened = false;
        String finalUrl = trimmed;
        if (!trimmed.isEmpty()) {
            if (!trimmed.matches("(?i)^https?://.*")) {
                finalUrl = "https://" + trimmed.replaceFirst("^/+", "");
            } else if (trimmed.regionMatches(true, 0, "http://", 0, 7)) {
                finalUrl = "https://" + trimmed.substring(7);
            }
            try {
                Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(finalUrl));
                intent.addCategory(Intent.CATEGORY_BROWSABLE);
                Activity act = getActivity();
                Context ctx = getAppCtx();
                if (act != null && !act.isFinishing()) {
                    act.startActivity(intent);
                    opened = true;
                } else if (ctx != null) {
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    ctx.startActivity(intent);
                    opened = true;
                }
            } catch (Exception ignored) {}
        }
        JSObject ret = new JSObject();
        ret.put("ok", opened);
        ret.put("url", finalUrl);
        call.resolve(ret);
    }

    @PluginMethod
    public void updateWidgetLyrics(PluginCall call) {
        try {
            Context ctx = appContext != null ? appContext : getContext().getApplicationContext();
            String title = call.getString("title", "Trình Phát TNhạc");
            String artist = call.getString("artist", "Đan len cute");
            boolean playing = Boolean.TRUE.equals(call.getBoolean("playing", false));
            String prev = call.getString("prev", "");
            String current = call.getString("current", "");
            String next = call.getString("next", "");
            String next2 = call.getString("next2", "");
            Integer startObj = call.getInt("activeStart", 0);
            Integer endObj = call.getInt("activeEnd", 0);
            int activeStart = startObj != null ? startObj : 0;
            int activeEnd = endObj != null ? endObj : 0;
            TnhacLyricsWidgetProvider.saveAndUpdateLyricsWidgets(
                    ctx, title, artist, playing, prev, current, next, next2, activeStart, activeEnd
            );
        } catch (Exception ignored) {}
        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }

    private static void stopLegacyPlaybackService(Context ctx) {
        if (ctx == null) return;
        try {
            ctx.stopService(new Intent(ctx, MusicPlaybackService.class));
        } catch (Exception ignored) {}
    }

    private static void ensurePlaybackNotificationChannel(Context ctx) {
        if (ctx == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        try {
            NotificationChannel channel = new NotificationChannel(
                    PLAYBACK_CHANNEL_ID,
                    "Trình phát nhạc TNhac",
                    NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Hiển thị thông báo điều khiển phát nhạc trên thanh trạng thái");
            channel.setShowBadge(false);
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                nm.createNotificationChannel(channel);
            }
        } catch (Exception ignored) {}
    }

    private static void cancelPlaybackStatusNotification(Context ctx) {
        if (ctx == null) return;
        try {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                nm.cancel(PLAYBACK_NOTIFICATION_ID);
            }
        } catch (Exception ignored) {}
    }

    private void registerMediaNotificationReceiver(Context ctx) {
        if (ctx == null || mediaNotifReceiver != null) return;
        try {
            mediaNotifReceiver = new BroadcastReceiver() {
                @Override
                public void onReceive(Context context, Intent intent) {
                    if (intent == null) return;
                    String action = intent.getAction();
                    if (ACTION_NOTIF_PLAY.equals(action)) {
                        dispatchMediaAction("play", -1L);
                    } else if (ACTION_NOTIF_PAUSE.equals(action)) {
                        dispatchMediaAction("pause", -1L);
                    } else if (ACTION_NOTIF_NEXT.equals(action)) {
                        dispatchMediaAction("next", -1L);
                    } else if (ACTION_NOTIF_PREV.equals(action)) {
                        dispatchMediaAction("prev", -1L);
                    } else if (ACTION_NOTIF_EXIT.equals(action)) {
                        activelyPlayingStatic = false;
                        keepServerAliveStatic = false;
                        dispatchMediaAction("exit", -1L);
                        releaseBackgroundLocks();
                        releaseNativeMediaSession();
                        cancelPlaybackStatusNotification(context);
                        stopLegacyPlaybackService(context);
                        shutdownAndExitApp(context);
                    }
                }
            };
            IntentFilter filter = new IntentFilter();
            filter.addAction(ACTION_NOTIF_PLAY);
            filter.addAction(ACTION_NOTIF_PAUSE);
            filter.addAction(ACTION_NOTIF_NEXT);
            filter.addAction(ACTION_NOTIF_PREV);
            filter.addAction(ACTION_NOTIF_EXIT);
            if (Build.VERSION.SDK_INT >= 33) {
                ctx.registerReceiver(mediaNotifReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
            } else {
                ctx.registerReceiver(mediaNotifReceiver, filter);
            }
        } catch (Exception ignored) {}
    }

    private void unregisterMediaNotificationReceiver(Context ctx) {
        if (ctx == null || mediaNotifReceiver == null) return;
        try {
            ctx.unregisterReceiver(mediaNotifReceiver);
        } catch (Exception ignored) {}
        mediaNotifReceiver = null;
    }

    private PendingIntent makeNotifActionPendingIntent(Context ctx, String action, int reqCode) {
        Intent i = new Intent(action);
        i.setPackage(ctx.getPackageName());
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(ctx, reqCode, i, flags);
    }

    private void maybeRequestNotificationPermissionOnce(Context ctx) {
        if (ctx == null || Build.VERSION.SDK_INT < 33) return;
        try {
            if (ContextCompat.checkSelfPermission(ctx, "android.permission.POST_NOTIFICATIONS")
                    == PackageManager.PERMISSION_GRANTED) {
                return;
            }
            android.content.SharedPreferences prefs = ctx.getSharedPreferences("tnhac_prefs", Context.MODE_PRIVATE);
            if (prefs.getBoolean("notif_perm_asked", false)) {
                return;
            }
            Activity act = getActivity();
            if (act != null && !act.isFinishing()) {
                prefs.edit().putBoolean("notif_perm_asked", true).apply();
                mainHandler.post(() -> {
                    try {
                        ActivityCompat.requestPermissions(
                                act,
                                new String[]{"android.permission.POST_NOTIFICATIONS"},
                                38472
                        );
                    } catch (Exception ignored) {}
                });
            }
        } catch (Exception ignored) {}
    }

    private void postPlaybackStatusNotification(
            Context ctx,
            boolean playing,
            boolean casting,
            String title,
            String artist
    ) {
        if (ctx == null) return;
        try {
            if (Build.VERSION.SDK_INT >= 33
                    && ContextCompat.checkSelfPermission(ctx, "android.permission.POST_NOTIFICATIONS")
                    != PackageManager.PERMISSION_GRANTED) {
                if (playing || casting) {
                    maybeRequestNotificationPermissionOnce(ctx);
                }
                return;
            }
            ensurePlaybackNotificationChannel(ctx);

            Intent launch = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
            if (launch == null) {
                launch = new Intent(ctx, MainActivity.class);
            }
            launch.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent contentIntent = PendingIntent.getActivity(
                    ctx,
                    0,
                    launch,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );

            Notification.Action prevAction = new Notification.Action.Builder(
                    android.R.drawable.ic_media_previous,
                    "Bài trước",
                    makeNotifActionPendingIntent(ctx, ACTION_NOTIF_PREV, 1)
            ).build();

            boolean activePlay = playing || casting;
            Notification.Action playPauseAction = new Notification.Action.Builder(
                    activePlay ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play,
                    activePlay ? "Tạm dừng" : "Phát tiếp",
                    makeNotifActionPendingIntent(ctx, activePlay ? ACTION_NOTIF_PAUSE : ACTION_NOTIF_PLAY, 2)
            ).build();

            Notification.Action nextAction = new Notification.Action.Builder(
                    android.R.drawable.ic_media_next,
                    "Bài tiếp",
                    makeNotifActionPendingIntent(ctx, ACTION_NOTIF_NEXT, 3)
            ).build();

            Notification.Action exitAction = new Notification.Action.Builder(
                    android.R.drawable.ic_menu_close_clear_cancel,
                    "Thoát",
                    makeNotifActionPendingIntent(ctx, ACTION_NOTIF_EXIT, 4)
            ).build();

            String sub = casting
                    ? "Đang phát Chromecast"
                    : playing
                        ? "Đang phát nhạc"
                        : "Đã tạm dừng";

            Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    ? new Notification.Builder(ctx, PLAYBACK_CHANNEL_ID)
                    : new Notification.Builder(ctx);

            builder.setSmallIcon(android.R.drawable.ic_media_play)
                    .setContentTitle(title != null && !title.trim().isEmpty() ? title : "TNhac")
                    .setContentText(artist != null && !artist.trim().isEmpty() ? artist : "Trình phát nhạc")
                    .setSubText(sub)
                    .setContentIntent(contentIntent)
                    .setOngoing(false)
                    .setOnlyAlertOnce(true)
                    .setVisibility(Notification.VISIBILITY_PUBLIC)
                    .addAction(prevAction)
                    .addAction(playPauseAction)
                    .addAction(nextAction)
                    .addAction(exitAction);

            if (nativeMediaSession != null) {
                builder.setStyle(new Notification.MediaStyle()
                        .setMediaSession(nativeMediaSession.getSessionToken())
                        .setShowActionsInCompactView(0, 1, 2));
            }

            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                nm.notify(PLAYBACK_NOTIFICATION_ID, builder.build());
            }
        } catch (Exception ignored) {}
    }

    private void acquireBackgroundLocks() {
        try {
            Context ctx = getAppCtx();
            if (ctx == null) return;
            if (cpuWakeLock == null) {
                PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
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
            Context ctx = getAppCtx();
            if (ctx == null) return;
            if (wifiLock == null) {
                WifiManager wm = (WifiManager) ctx.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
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

    private void releaseBackgroundLocks() {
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

    private void updateNativeMediaSession(
            Context ctx,
            boolean playing,
            boolean casting,
            String title,
            String artist,
            String album,
            double durationSec,
            double positionSec
    ) {
        if (ctx == null) return;
        try {
            if (nativeMediaSession == null) {
                nativeMediaSession = new MediaSession(ctx, "TNhacMediaSession");
                nativeMediaSession.setCallback(new MediaSession.Callback() {
                    @Override
                    public void onPlay() {
                        dispatchMediaAction("play", -1L);
                    }

                    @Override
                    public void onPause() {
                        dispatchMediaAction("pause", -1L);
                    }

                    @Override
                    public void onSkipToNext() {
                        dispatchMediaAction("next", -1L);
                    }

                    @Override
                    public void onSkipToPrevious() {
                        dispatchMediaAction("prev", -1L);
                    }

                    @Override
                    public void onSeekTo(long pos) {
                        dispatchMediaAction("seek", pos);
                    }
                });
                nativeMediaSession.setActive(true);
            }

            MediaMetadata.Builder meta = new MediaMetadata.Builder()
                    .putString(MediaMetadata.METADATA_KEY_TITLE, title != null && !title.isEmpty() ? title : "TNhac")
                    .putString(MediaMetadata.METADATA_KEY_ARTIST, artist != null && !artist.isEmpty() ? artist : "Trình phát nhạc")
                    .putString(MediaMetadata.METADATA_KEY_ALBUM, album != null && !album.isEmpty() ? album : "TNhac");
            long durationMs = (long) Math.max(0.0, durationSec * 1000.0);
            if (durationMs > 0) {
                meta.putLong(MediaMetadata.METADATA_KEY_DURATION, durationMs);
            }
            nativeMediaSession.setMetadata(meta.build());

            long actions = PlaybackState.ACTION_PLAY
                    | PlaybackState.ACTION_PAUSE
                    | PlaybackState.ACTION_PLAY_PAUSE
                    | PlaybackState.ACTION_SKIP_TO_NEXT
                    | PlaybackState.ACTION_SKIP_TO_PREVIOUS
                    | PlaybackState.ACTION_SEEK_TO;
            boolean activePlay = playing || casting;
            long positionMs = (long) Math.max(0.0, positionSec * 1000.0);
            PlaybackState state = new PlaybackState.Builder()
                    .setActions(actions)
                    .setState(
                            activePlay ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED,
                            positionMs,
                            activePlay ? 1.0f : 0.0f
                    )
                    .build();
            nativeMediaSession.setPlaybackState(state);
        } catch (Exception ignored) {}
    }

    private void releaseNativeMediaSession() {
        try {
            if (nativeMediaSession != null) {
                nativeMediaSession.setActive(false);
                nativeMediaSession.release();
                nativeMediaSession = null;
            }
        } catch (Exception ignored) {}
    }

    private void updateBackgroundServiceState(
            boolean playing,
            boolean keepServerAlive,
            boolean casting,
            String title,
            String artist,
            String album,
            String coverUrl,
            double durationSec,
            double positionSec
    ) {
        try {
            Context ctx = appContext != null ? appContext : getContext().getApplicationContext();
            activelyPlayingStatic = playing;
            keepServerAliveStatic = playing || keepServerAlive || casting;

            if (keepServerAliveStatic) {
                startLocalHttpServer();
                acquireBackgroundLocks();
            } else {
                releaseBackgroundLocks();
            }

            String safeTitle = title != null && !title.trim().isEmpty() ? title : "Trình Phát TNhạc";
            String safeArtist = artist != null && !artist.trim().isEmpty() ? artist : "Đan len cute";
            String cleanCoverUrl = coverUrl != null ? coverUrl.trim() : "";

            if (!cleanCoverUrl.equals(lastWidgetCoverUrl)) {
                lastWidgetCoverUrl = cleanCoverUrl;
                expectedWidgetCoverUrl = cleanCoverUrl;
                if (cleanCoverUrl.isEmpty()) {
                    try {
                        File cachePng = new File(ctx.getFilesDir(), "widget_cover_cache.png");
                        if (cachePng.exists()) cachePng.delete();
                        File cacheJpg = new File(ctx.getFilesDir(), "widget_cover_cache.jpg");
                        if (cacheJpg.exists()) cacheJpg.delete();
                    } catch (Exception ignored) {}
                    TnhacKnittedWidgetProvider.saveCoverPath(ctx, "");
                } else {
                    TnhacKnittedWidgetProvider.saveCoverPath(ctx, "");
                    final String targetUrl = cleanCoverUrl;
                    executor.execute(() -> {
                        String savedPath = fetchAndSaveWidgetCover(ctx, targetUrl);
                        if (targetUrl.equals(expectedWidgetCoverUrl)) {
                            TnhacKnittedWidgetProvider.saveCoverPath(ctx, savedPath != null ? savedPath : "");
                            TnhacKnittedWidgetProvider.refreshAllWidgets(ctx);
                        }
                    });
                }
            }

            TnhacKnittedWidgetProvider.saveAndUpdateWidgets(ctx, safeTitle, safeArtist, playing || casting);
            TnhacLyricsWidgetProvider.saveAndUpdatePlayState(ctx, safeTitle, safeArtist, playing || casting);

            // Bỏ dịch vụ thường trú ForegroundService, nhưng vẫn giữ MediaSession + WakeLock để chạy nền và giữ thông báo thanh trạng thái
            updateNativeMediaSession(ctx, playing, casting, title, artist, album, durationSec, positionSec);
            stopLegacyPlaybackService(ctx);
            boolean hasSelectedTrack = playing || casting || (artist != null && !"Chưa chọn bài hát".equals(artist.trim()));
            if (hasSelectedTrack) {
                postPlaybackStatusNotification(ctx, playing, casting, title, artist);
            } else {
                cancelPlaybackStatusNotification(ctx);
            }
        } catch (Exception ignored) {}
    }

    private static Bitmap decodeRgb565Sampled(byte[] bytes, int maxDim) {
        if (bytes == null || bytes.length == 0) return null;
        BitmapFactory.Options opts = new BitmapFactory.Options();
        opts.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(bytes, 0, bytes.length, opts);
        if (opts.outWidth <= 0 || opts.outHeight <= 0) return null;
        opts.inSampleSize = calculateInSampleSize(opts.outWidth, opts.outHeight, maxDim, maxDim);
        opts.inJustDecodeBounds = false;
        opts.inPreferredConfig = Bitmap.Config.RGB_565;
        opts.inDither = true;
        opts.inMutable = false;
        return BitmapFactory.decodeByteArray(bytes, 0, bytes.length, opts);
    }

    private static String fetchAndSaveWidgetCover(Context ctx, String sourceUrl) {
        if (ctx == null || sourceUrl == null || sourceUrl.isEmpty()) return "";
        Bitmap raw = null;
        Bitmap squared = null;
        Bitmap scaled = null;
        Bitmap rounded = null;
        try {
            if (sourceUrl.startsWith("data:")) {
                int commaIdx = sourceUrl.indexOf(',');
                if (commaIdx > 0) {
                    String meta = sourceUrl.substring(0, commaIdx);
                    String payload = sourceUrl.substring(commaIdx + 1);
                    if (meta.contains(";base64")) {
                        byte[] bytes = Base64.decode(payload, Base64.DEFAULT);
                        raw = decodeRgb565Sampled(bytes, 144);
                    }
                }
            } else if (sourceUrl.startsWith("http://") || sourceUrl.startsWith("https://")) {
                HttpURLConnection conn = (HttpURLConnection) new URL(sourceUrl).openConnection();
                conn.setConnectTimeout(3500);
                conn.setReadTimeout(3500);
                conn.setInstanceFollowRedirects(true);
                conn.connect();
                int code = conn.getResponseCode();
                if (code >= 200 && code < 300) {
                    try (InputStream is = conn.getInputStream();
                         ByteArrayOutputStream baos = new ByteArrayOutputStream()) {
                        byte[] buf = new byte[8192];
                        int n;
                        int total = 0;
                        while ((n = is.read(buf)) != -1) {
                            total += n;
                            if (total > 2 * 1024 * 1024) break;
                            baos.write(buf, 0, n);
                        }
                        byte[] bytes = baos.toByteArray();
                        if (bytes.length > 0) {
                            raw = decodeRgb565Sampled(bytes, 144);
                        }
                    }
                }
                conn.disconnect();
            }
            if (raw == null || raw.getWidth() <= 0 || raw.getHeight() <= 0) {
                return "";
            }
            int size = 144;
            int minSide = Math.min(raw.getWidth(), raw.getHeight());
            int cropX = Math.max(0, (raw.getWidth() - minSide) / 2);
            int cropY = Math.max(0, (raw.getHeight() - minSide) / 2);
            squared = Bitmap.createBitmap(raw, cropX, cropY, minSide, minSide);
            scaled = Bitmap.createScaledBitmap(squared, size, size, true);
            rounded = Bitmap.createBitmap(size, size, Bitmap.Config.RGB_565);
            Canvas canvas = new Canvas(rounded);
            canvas.drawColor(0xFFF5EFE2);
            Path clipPath = new Path();
            Rect rect = new Rect(0, 0, size, size);
            clipPath.addRoundRect(new RectF(rect), 20f, 20f, Path.Direction.CW);
            canvas.save();
            canvas.clipPath(clipPath);
            Paint paint = new Paint(Paint.FILTER_BITMAP_FLAG | Paint.DITHER_FLAG);
            canvas.drawBitmap(scaled, rect, rect, paint);
            canvas.restore();

            File outFile = new File(ctx.getFilesDir(), "widget_cover_cache.jpg");
            try (FileOutputStream fos = new FileOutputStream(outFile)) {
                rounded.compress(Bitmap.CompressFormat.JPEG, 82, fos);
            }
            return outFile.getAbsolutePath();
        } catch (Exception ignored) {
            return "";
        } finally {
            if (rounded != null && !rounded.isRecycled()) rounded.recycle();
            if (scaled != null && scaled != squared && !scaled.isRecycled()) scaled.recycle();
            if (squared != null && squared != raw && !squared.isRecycled()) squared.recycle();
            if (raw != null && !raw.isRecycled()) raw.recycle();
        }
    }

    private static int calculateInSampleSize(int width, int height, int reqW, int reqH) {
        int inSampleSize = 1;
        if (height > reqH || width > reqW) {
            int halfH = height / 2;
            int halfW = width / 2;
            while ((halfH / inSampleSize) >= reqH && (halfW / inSampleSize) >= reqW) {
                inSampleSize *= 2;
            }
        }
        return Math.max(1, inSampleSize);
    }

    private void startLocalHttpServer() {
        synchronized (serverInitLock) {
            if (appContext == null && getContext() != null) {
                appContext = getContext().getApplicationContext();
            }
            if (serverRunning && sharedNanoServer != null && sharedNanoServer.isAlive() && httpPort > 0) {
                return;
            }
            stopLocalHttpServerInternal();
            TnhacNanoServer srv = null;
            try {
                srv = new TnhacNanoServer(38472);
                srv.start(30000, false);
            } catch (IOException busy) {
                try {
                    if (srv != null) srv.stop();
                } catch (Exception ignored) {}
                try {
                    srv = new TnhacNanoServer(0);
                    srv.start(30000, false);
                } catch (IOException e2) {
                    srv = null;
                }
            }
            if (srv != null && srv.isAlive()) {
                sharedNanoServer = srv;
                httpPort = srv.getListeningPort();
                serverRunning = true;
            } else {
                sharedNanoServer = null;
                httpPort = 0;
                serverRunning = false;
            }
        }
    }

    private static void stopLocalHttpServerInternal() {
        synchronized (serverInitLock) {
            serverRunning = false;
            if (sharedNanoServer != null) {
                try {
                    sharedNanoServer.stop();
                } catch (Exception ignored) {}
                sharedNanoServer = null;
            }
            httpPort = 0;
        }
    }

    private String getDeviceRealName() {
        try {
            Context ctx = getAppCtx();
            ContentResolver cr = ctx != null ? ctx.getContentResolver() : null;
            if (cr != null) {
                String devName = Settings.Global.getString(cr, "device_name");
                if (devName != null && !devName.trim().isEmpty()) {
                    return devName.trim();
                }
                String btName = Settings.Secure.getString(cr, "bluetooth_name");
                if (btName != null && !btName.trim().isEmpty()) {
                    return btName.trim();
                }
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
            Context ctx = getAppCtx();
            WifiManager wm = ctx != null ? (WifiManager) ctx.getSystemService(Context.WIFI_SERVICE) : null;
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

    private static String sniffAudioMimeFromUri(Context ctx, Uri uri, String fallbackMime) {
        if (ctx == null || uri == null) return fallbackMime;
        try (InputStream is = ctx.getContentResolver().openInputStream(uri)) {
            if (is == null) return fallbackMime;
            byte[] buf = new byte[4096];
            int total = 0;
            while (total < buf.length) {
                int n = is.read(buf, total, buf.length - total);
                if (n <= 0) break;
                total += n;
            }
            if (total < 4) return fallbackMime;

            int start = 0;
            if (total >= 10 && buf[0] == 'I' && buf[1] == 'D' && buf[2] == '3') {
                int tagSize = ((buf[6] & 0x7f) << 21) | ((buf[7] & 0x7f) << 14) | ((buf[8] & 0x7f) << 7) | (buf[9] & 0x7f);
                if (10 + tagSize + 4 <= total) {
                    start = 10 + tagSize;
                } else {
                    return "audio/mpeg";
                }
            }

            if (start + 4 <= total && buf[start] == 'f' && buf[start + 1] == 'L' && buf[start + 2] == 'a' && buf[start + 3] == 'C') {
                return "audio/flac";
            }
            if (start + 4 <= total && buf[start] == 'O' && buf[start + 1] == 'g' && buf[start + 2] == 'g' && buf[start + 3] == 'S') {
                return "audio/ogg";
            }
            if (total >= 12 && buf[0] == 'R' && buf[1] == 'I' && buf[2] == 'F' && buf[3] == 'F'
                    && buf[8] == 'W' && buf[9] == 'A' && buf[10] == 'V' && buf[11] == 'E') {
                return "audio/wav";
            }
            if ((buf[0] & 0xff) == 0x1a && (buf[1] & 0xff) == 0x45 && (buf[2] & 0xff) == 0xdf && (buf[3] & 0xff) == 0xa3) {
                return "audio/webm";
            }
            if (total >= 12) {
                String box = new String(buf, 4, 4, StandardCharsets.US_ASCII);
                if ("ftyp".equals(box) || "moov".equals(box) || "mdat".equals(box) || "free".equals(box) || "wide".equals(box)) {
                    return "audio/mp4";
                }
            }
            int limit = Math.min(total - 7, start + 2048);
            for (int i = start; i <= limit; i++) {
                int b0 = buf[i] & 0xff;
                int b1 = buf[i + 1] & 0xff;
                if (b0 == 0xff && (b1 & 0xf6) == 0xf0 && (((buf[i + 2] & 0xff) >>> 2) & 0x0f) < 13) {
                    return "audio/aac";
                }
                if (b0 == 0xff && (b1 & 0xe0) == 0xe0) {
                    int ver = (b1 >>> 3) & 0x03;
                    int layer = (b1 >>> 1) & 0x03;
                    int br = (buf[i + 2] & 0xff) >>> 4;
                    int sr = ((buf[i + 2] & 0xff) >>> 2) & 0x03;
                    if (ver != 1 && layer != 0 && br != 0 && br != 15 && sr != 3) {
                        return "audio/mpeg";
                    }
                }
            }
        } catch (Exception ignored) {}
        return fallbackMime;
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
        Context appCtx = getAppCtx();
        if (appCtx != null) {
            try (InputStream is = appCtx.getContentResolver().openInputStream(uri)) {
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
        }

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
        Context ctx = getAppCtx();
        if (Build.VERSION.SDK_INT >= 33) {
            return getPermissionState("audio") == PermissionState.GRANTED ||
                   (ctx != null && ContextCompat.checkSelfPermission(ctx, Manifest.permission.READ_MEDIA_AUDIO) == PackageManager.PERMISSION_GRANTED);
        }
        return getPermissionState("storage") == PermissionState.GRANTED ||
               (ctx != null && ContextCompat.checkSelfPermission(ctx, Manifest.permission.READ_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED);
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

            Context ctx = getAppCtx();
            if (ctx == null) {
                JSObject empty = new JSObject();
                empty.put("tracks", tracks);
                empty.put("folderName", "Bộ nhớ điện thoại");
                empty.put("needsPermission", false);
                call.resolve(empty);
                return;
            }
            ContentResolver cr = ctx.getContentResolver();
            Uri collection = MediaStore.Audio.Media.EXTERNAL_CONTENT_URI;
            List<String> projList = new ArrayList<>();
            projList.add(MediaStore.Audio.Media._ID);
            projList.add(MediaStore.Audio.Media.TITLE);
            projList.add(MediaStore.Audio.Media.ARTIST);
            projList.add(MediaStore.Audio.Media.ALBUM);
            projList.add(MediaStore.Audio.Media.DURATION);
            projList.add(MediaStore.Audio.Media.DISPLAY_NAME);
            projList.add(MediaStore.Audio.Media.SIZE);
            projList.add(MediaStore.Audio.Media.MIME_TYPE);
            projList.add(MediaStore.Audio.Media.IS_MUSIC);
            projList.add(MediaStore.Audio.Media.DATA);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                projList.add(MediaStore.Audio.Media.RELATIVE_PATH);
                projList.add(MediaStore.Audio.Media.BUCKET_DISPLAY_NAME);
            }
            String[] projection = projList.toArray(new String[0]);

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
                    int dataCol = cursor.getColumnIndex(MediaStore.Audio.Media.DATA);
                    int relPathCol = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                            ? cursor.getColumnIndex(MediaStore.Audio.Media.RELATIVE_PATH)
                            : -1;
                    int bucketCol = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                            ? cursor.getColumnIndex(MediaStore.Audio.Media.BUCKET_DISPLAY_NAME)
                            : -1;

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
                        String scannedFolderName = "";
                        if (relPathCol >= 0) {
                            String relPath = cursor.getString(relPathCol);
                            if (relPath != null && !relPath.trim().isEmpty()) {
                                String trimmedPath = relPath.replace('\\\\', '/').replaceAll("/+$", "");
                                if (!trimmedPath.isEmpty()) {
                                    int lastSlash = trimmedPath.lastIndexOf('/');
                                    scannedFolderName = fixMojibake(lastSlash >= 0 ? trimmedPath.substring(lastSlash + 1) : trimmedPath);
                                }
                            }
                        }
                        if (scannedFolderName.isEmpty() && bucketCol >= 0) {
                            scannedFolderName = fixMojibake(cursor.getString(bucketCol));
                        }
                        if (scannedFolderName.isEmpty() && dataCol >= 0) {
                            String dataPath = cursor.getString(dataCol);
                            if (dataPath != null && !dataPath.trim().isEmpty()) {
                                File parentDir = new File(dataPath).getParentFile();
                                if (parentDir != null && parentDir.getName() != null) {
                                    scannedFolderName = fixMojibake(parentDir.getName());
                                }
                            }
                        }
                        if (scannedFolderName.isEmpty()) {
                            scannedFolderName = "Bộ nhớ điện thoại";
                        }
                        String album = fixMojibake(cursor.getString(albumCol));
                        if (album.isEmpty()) album = scannedFolderName;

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
                        item.put("folderName", scannedFolderName);
                        item.put("duration", durationSec);
                        item.put("format", ext);
                        item.put("fileName", fileName);
                        item.put("fileSize", size);
                        item.put("mimeType", mime);
                        if (spec[0] > 0) item.put("sampleRate", spec[0]);
                        if (spec[1] > 0) item.put("bitDepth", spec[1]);
                        if (spec[2] > 0) {
                            item.put("bitrateKbps", spec[2]);
                            trackBitrateByUri.put(id, spec[2]);
                        }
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
        Context ctx = getAppCtx();
        if (ctx != null) {
            try {
                ctx.getContentResolver().takePersistableUriPermission(
                        treeUri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
            } catch (Exception ignored) {}
        }

        startLocalHttpServer();
        executor.submit(() -> {
            JSArray tracks = new JSArray();
            String lanIp = getLanIpv4Address();
            String localBase = "http://127.0.0.1:" + httpPort;
            String lanBase = "http://" + lanIp + ":" + httpPort;

            Context scanCtx = getAppCtx();
            DocumentFile root = scanCtx != null ? DocumentFile.fromTreeUri(scanCtx, treeUri) : null;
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
            Context safCtx = getAppCtx();
            if (safCtx != null) {
                try {
                    safCtx.getSharedPreferences("tnhac_saf_uris", Context.MODE_PRIVATE)
                            .edit()
                            .putString(id, fileUri.toString())
                            .putString(id + ":mime", mime)
                            .apply();
                } catch (Exception ignored) {}
            }

            String currentFolder = dir.getName() != null && !dir.getName().trim().isEmpty()
                    ? fixMojibake(dir.getName().trim())
                    : rootFolderName;
            String title = fixMojibake(name.replaceFirst("\\\\.[^.]+$", ""));
            String artist = "Nghệ sĩ chưa xác định";
            String albumTag = "";
            double durationSec = 0;

            MediaMetadataRetriever mmr = new MediaMetadataRetriever();
            try {
                Context mmrCtx = getAppCtx();
                if (mmrCtx != null) {
                    mmr.setDataSource(mmrCtx, fileUri);
                    String t = fixMojibake(mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE));
                    String a = fixMojibake(mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST));
                    String al = fixMojibake(mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUM));
                    String d = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION);
                    if (!t.isEmpty()) title = t;
                    if (!a.isEmpty()) artist = a;
                    if (!al.isEmpty()) albumTag = al;
                    if (d != null) durationSec = Math.max(0, Long.parseLong(d) / 1000.0);
                }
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
                item.put("album", !albumTag.isEmpty() ? albumTag : currentFolder);
                item.put("folderName", currentFolder);
                item.put("duration", durationSec);
                item.put("format", ext.toUpperCase(Locale.ROOT));
                item.put("fileName", name);
                item.put("fileSize", f.length());
                item.put("mimeType", mime);
                if (spec[0] > 0) item.put("sampleRate", spec[0]);
                if (spec[1] > 0) item.put("bitDepth", spec[1]);
                if (spec[2] > 0) {
                    item.put("bitrateKbps", spec[2]);
                    trackBitrateByUri.put(id, spec[2]);
                }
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

    // ---------------- Native Google Cast (Chromecast) Discovery & Control ----------------

    private synchronized void initCastQuietly() {
        try {
            Context ctx = getAppCtx();
            if (ctx == null) return;
            if (castContext == null) {
                castContext = CastContext.getSharedInstance(ctx);
            }
            if (castSelector == null) {
                MediaRouteSelector merged = castContext != null ? castContext.getMergedSelector() : null;
                if (merged != null) {
                    castSelector = merged;
                } else {
                    castSelector = new MediaRouteSelector.Builder()
                            .addControlCategory(CastMediaControlIntent.categoryForCast(
                                    CastMediaControlIntent.DEFAULT_MEDIA_RECEIVER_APPLICATION_ID))
                            .build();
                }
            }
            if (mediaRouter == null) {
                mediaRouter = MediaRouter.getInstance(ctx);
            }
            if (mediaRouter != null && castSelector != null && persistentCastCallback == null) {
                persistentCastCallback = new MediaRouter.Callback() {
                    @Override
                    public void onRouteAdded(MediaRouter router, MediaRouter.RouteInfo route) {
                        if (route != null && !route.isDefault() && route.matchesSelector(castSelector)) {
                            discoveredCastRoutes.put(route.getId(), route);
                            emitCastDevicesEvent();
                        }
                    }

                    @Override
                    public void onRouteChanged(MediaRouter router, MediaRouter.RouteInfo route) {
                        if (route != null && !route.isDefault() && route.matchesSelector(castSelector)) {
                            discoveredCastRoutes.put(route.getId(), route);
                            emitCastDevicesEvent();
                        }
                    }

                    @Override
                    public void onRouteRemoved(MediaRouter router, MediaRouter.RouteInfo route) {
                        if (route != null) {
                            discoveredCastRoutes.remove(route.getId());
                            emitCastDevicesEvent();
                        }
                    }
                };
                mediaRouter.addCallback(
                        castSelector,
                        persistentCastCallback,
                        0
                );
                emitCastDevicesEvent();
            }
            if (castContext != null && !castSessionListenerRegistered) {
                castContext.getSessionManager().addSessionManagerListener(
                        castSessionManagerListener, CastSession.class);
                castSessionListenerRegistered = true;
            }
            if (castContext != null) {
                CastSession existing = castContext.getSessionManager().getCurrentCastSession();
                if (existing != null && existing.isConnected()) {
                    attachCastSession(existing);
                }
            }
        } catch (Throwable ignored) {
            // Device may lack Google Play Services; handled gracefully on user action
        }
    }

    private void ensureCastInitializedOrThrow() {
        initCastQuietly();
        if (castContext == null || mediaRouter == null || castSelector == null) {
            throw new IllegalStateException("Thiết bị chưa hỗ trợ Google Play Services / Chromecast.");
        }
    }

    private void attachCastSession(CastSession session) {
        if (session == null) return;
        currentCastSession = session;
        RemoteMediaClient rmc = session.getRemoteMediaClient();
        if (rmc == null) return;
        if (remoteMediaCallback != null) {
            try { rmc.unregisterCallback(remoteMediaCallback); } catch (Exception ignored) {}
        }
        remoteMediaCallback = new RemoteMediaClient.Callback() {
            @Override
            public void onStatusUpdated() {
                MediaStatus status = rmc.getMediaStatus();
                if (status == null) {
                    emitCastStatusEvent(session, null, "none");
                    return;
                }
                int playerState = status.getPlayerState();
                int idleReason = status.getIdleReason();
                String stateStr = mapCastState(playerState);
                String idleStr = mapCastIdleReason(idleReason);

                if (playerState == MediaStatus.PLAYER_STATE_PLAYING
                        || playerState == MediaStatus.PLAYER_STATE_BUFFERING
                        || playerState == MediaStatus.PLAYER_STATE_LOADING
                        || playerState == MediaStatus.PLAYER_STATE_PAUSED) {
                    castTrackActiveObserved = true;
                }

                if (playerState == MediaStatus.PLAYER_STATE_IDLE
                        && idleReason == MediaStatus.IDLE_REASON_FINISHED) {
                    long seq = castTrackSeq.get();
                    if (seq > 0 && castTrackActiveObserved && seq != lastFinishedCastSeq) {
                        lastFinishedCastSeq = seq;
                        castTrackActiveObserved = false;
                        emitCastStatusEvent(session, stateStr, "finished");
                    }
                    return;
                }
                emitCastStatusEvent(session, stateStr, idleStr);
            }

            @Override
            public void onMetadataUpdated() {
                emitCastStatusEvent(session, null, "none");
            }
        };
        rmc.registerCallback(remoteMediaCallback);
    }

    private void detachCastSession(CastSession session) {
        try {
            if (session != null && remoteMediaCallback != null) {
                RemoteMediaClient rmc = session.getRemoteMediaClient();
                if (rmc != null) {
                    rmc.unregisterCallback(remoteMediaCallback);
                }
            }
        } catch (Exception ignored) {}
        remoteMediaCallback = null;
        if (currentCastSession == session || session == null) {
            currentCastSession = null;
        }
    }

    private static String mapCastState(int playerState) {
        switch (playerState) {
            case MediaStatus.PLAYER_STATE_PLAYING: return "playing";
            case MediaStatus.PLAYER_STATE_PAUSED: return "paused";
            case MediaStatus.PLAYER_STATE_BUFFERING:
            case MediaStatus.PLAYER_STATE_LOADING: return "buffering";
            case MediaStatus.PLAYER_STATE_IDLE: return "idle";
            default: return "unknown";
        }
    }

    private static String mapCastIdleReason(int idleReason) {
        switch (idleReason) {
            case MediaStatus.IDLE_REASON_FINISHED: return "finished";
            case MediaStatus.IDLE_REASON_CANCELED: return "cancelled";
            case MediaStatus.IDLE_REASON_INTERRUPTED: return "interrupted";
            case MediaStatus.IDLE_REASON_ERROR: return "error";
            default: return "none";
        }
    }

    private void cancelPendingCastTimeout() {
        if (pendingCastTimeoutRunnable != null) {
            mainHandler.removeCallbacks(pendingCastTimeoutRunnable);
            pendingCastTimeoutRunnable = null;
        }
        if (pendingCastRetryRunnable != null) {
            mainHandler.removeCallbacks(pendingCastRetryRunnable);
            pendingCastRetryRunnable = null;
        }
    }

    private void stopCastConnectResources() {
        if (activeCastScanCallback != null && mediaRouter != null) {
            try {
                mediaRouter.removeCallback(activeCastScanCallback);
            } catch (Exception ignored) {}
            activeCastScanCallback = null;
        }
        if (castConnectMulticastLock != null) {
            releaseMulticastLock(castConnectMulticastLock);
            castConnectMulticastLock = null;
        }
    }

    private void cleanupPendingCastAttempt() {
        cancelPendingCastTimeout();
        stopCastConnectResources();
    }

    private void startCastConnectResources() {
        if (castConnectMulticastLock == null) {
            castConnectMulticastLock = acquireMulticastLock();
        }
        if (mediaRouter != null && castSelector != null && activeCastScanCallback == null) {
            activeCastScanCallback = new MediaRouter.Callback() {
                @Override
                public void onRouteAdded(MediaRouter router, MediaRouter.RouteInfo route) {
                    if (route != null && !route.isDefault() && route.matchesSelector(castSelector)) {
                        discoveredCastRoutes.put(route.getId(), route);
                        emitCastDevicesEvent();
                    }
                }

                @Override
                public void onRouteChanged(MediaRouter router, MediaRouter.RouteInfo route) {
                    if (route != null && !route.isDefault() && route.matchesSelector(castSelector)) {
                        discoveredCastRoutes.put(route.getId(), route);
                        emitCastDevicesEvent();
                    }
                }

                @Override
                public void onRouteRemoved(MediaRouter router, MediaRouter.RouteInfo route) {
                    if (route != null) {
                        discoveredCastRoutes.remove(route.getId());
                        emitCastDevicesEvent();
                    }
                }
            };
            try {
                mediaRouter.addCallback(
                        castSelector,
                        activeCastScanCallback,
                        MediaRouter.CALLBACK_FLAG_REQUEST_DISCOVERY | MediaRouter.CALLBACK_FLAG_PERFORM_ACTIVE_SCAN
                );
            } catch (Exception ignored) {}
        }
    }

    private MediaRouter.RouteInfo findFreshCastRoute(String routeId, String deviceId, String deviceName) {
        if (mediaRouter == null) return null;
        for (MediaRouter.RouteInfo r : mediaRouter.getRoutes()) {
            if (r == null || r.isDefault()) continue;
            if (castSelector != null && !r.matchesSelector(castSelector)) continue;
            if (routeId != null && !routeId.isEmpty() && routeId.equals(r.getId())) {
                discoveredCastRoutes.put(r.getId(), r);
                return r;
            }
        }
        if (deviceId != null && !deviceId.isEmpty()) {
            for (MediaRouter.RouteInfo r : mediaRouter.getRoutes()) {
                if (r == null || r.isDefault()) continue;
                if (castSelector != null && !r.matchesSelector(castSelector)) continue;
                try {
                    if (r.getExtras() != null) {
                        CastDevice cd = CastDevice.getFromBundle(r.getExtras());
                        if (cd != null && deviceId.equals(cd.getDeviceId())) {
                            discoveredCastRoutes.put(r.getId(), r);
                            return r;
                        }
                    }
                } catch (Exception ignored) {}
            }
        }
        if (deviceName != null && !deviceName.isEmpty()) {
            for (MediaRouter.RouteInfo r : mediaRouter.getRoutes()) {
                if (r == null || r.isDefault()) continue;
                if (castSelector != null && !r.matchesSelector(castSelector)) continue;
                if (deviceName.equalsIgnoreCase(r.getName())) {
                    discoveredCastRoutes.put(r.getId(), r);
                    return r;
                }
            }
        }
        if (routeId != null && !routeId.isEmpty()) {
            return discoveredCastRoutes.get(routeId);
        }
        return null;
    }

    private void emitCastStatusEvent(CastSession session, String overrideState, String idleReason) {
        try {
            JSObject ev = buildCastStatusObject(session, overrideState, idleReason);
            notifyListeners("castStatusChanged", ev);
        } catch (Exception ignored) {}
    }

    private void emitCastDisconnectedEvent(String idleReason) {
        try {
            JSObject ev = new JSObject();
            ev.put("isConnected", false);
            ev.put("state", "disconnected");
            ev.put("idleReason", idleReason != null ? idleReason : "none");
            notifyListeners("castStatusChanged", ev);
        } catch (Exception ignored) {}
    }

    private JSObject buildCastStatusObject(CastSession session, String overrideState, String idleReason) {
        JSObject ret = new JSObject();
        boolean connected = session != null && session.isConnected();
        ret.put("isConnected", connected);
        if (!connected) {
            ret.put("state", overrideState != null ? overrideState : "disconnected");
            ret.put("idleReason", idleReason != null ? idleReason : "none");
            return ret;
        }
        CastDevice dev = session.getCastDevice();
        if (dev != null) {
            ret.put("deviceName", dev.getFriendlyName() != null ? dev.getFriendlyName() : "Chromecast");
            ret.put("deviceId", dev.getDeviceId() != null ? dev.getDeviceId() : "");
            if (dev.getInetAddress() != null) {
                ret.put("ip", dev.getInetAddress().getHostAddress());
            }
        }
        try {
            ret.put("volume", session.getVolume());
            ret.put("muted", session.isMute());
        } catch (Exception ignored) {}

        RemoteMediaClient rmc = session.getRemoteMediaClient();
        if (rmc != null) {
            MediaStatus ms = rmc.getMediaStatus();
            String stateStr = overrideState;
            String reasonStr = idleReason != null ? idleReason : "none";
            if (ms != null) {
                if (stateStr == null) stateStr = mapCastState(ms.getPlayerState());
                if ("none".equals(reasonStr)) reasonStr = mapCastIdleReason(ms.getIdleReason());
            }
            ret.put("mediaSessionId", castTrackSeq.get());
            ret.put("state", stateStr != null ? stateStr : "idle");
            ret.put("idleReason", reasonStr);
            ret.put("positionSec", Math.max(0.0, rmc.getApproximateStreamPosition() / 1000.0));
            ret.put("durationSec", Math.max(0.0, rmc.getStreamDuration() / 1000.0));
        } else {
            ret.put("state", overrideState != null ? overrideState : "connected");
            ret.put("idleReason", idleReason != null ? idleReason : "none");
        }
        return ret;
    }

    private JSArray buildCastDevicesArray() {
        JSArray outDevices = new JSArray();
        if (mediaRouter == null || castSelector == null) return outDevices;
        Set<String> seenIds = new HashSet<>();
        for (MediaRouter.RouteInfo route : mediaRouter.getRoutes()) {
            if (route == null || route.isDefault() || !route.matchesSelector(castSelector)) continue;
            String id = route.getId();
            if (id == null || !seenIds.add(id)) continue;
            discoveredCastRoutes.put(id, route);

            JSObject dev = new JSObject();
            dev.put("id", id);
            dev.put("routeId", id);
            dev.put("name", route.getName() != null ? route.getName() : "Chromecast");
            dev.put("description", route.getDescription() != null ? route.getDescription().toString() : "");
            CastDevice castDev = null;
            try {
                if (route.getExtras() != null) {
                    castDev = CastDevice.getFromBundle(route.getExtras());
                }
            } catch (Exception ignored) {}
            dev.put("deviceId", castDev != null && castDev.getDeviceId() != null ? castDev.getDeviceId() : "");
            dev.put("modelName", castDev != null && castDev.getModelName() != null ? castDev.getModelName() : "Chromecast");
            dev.put("ip", castDev != null && castDev.getInetAddress() != null ? castDev.getInetAddress().getHostAddress() : "");
            dev.put("isConnected", route.isSelected() && currentCastSession != null && currentCastSession.isConnected());
            outDevices.put(dev);
        }
        return outDevices;
    }

    private void emitCastDevicesEvent() {
        try {
            JSObject ev = new JSObject();
            ev.put("devices", buildCastDevicesArray());
            notifyListeners("castDevicesUpdated", ev);
        } catch (Exception ignored) {}
    }

    @PluginMethod
    public void getDiscoveredCastDevices(PluginCall call) {
        mainHandler.post(() -> {
            try {
                initCastQuietly();
                JSObject res = new JSObject();
                res.put("devices", buildCastDevicesArray());
                call.resolve(res);
            } catch (Throwable err) {
                JSObject res = new JSObject();
                res.put("devices", new JSArray());
                call.resolve(res);
            }
        });
    }

    @PluginMethod
    public void discoverCastDevices(PluginCall call) {
        int timeoutMs = call.getInt("timeoutMs", 2800);
        int clampedMs = Math.max(1200, Math.min(timeoutMs, 5000));
        mainHandler.post(() -> {
            try {
                ensureCastInitializedOrThrow();
            } catch (Throwable err) {
                call.reject(err.getMessage() != null ? err.getMessage() : "Không khởi tạo được Google Cast.");
                return;
            }

            WifiManager.MulticastLock lock = acquireMulticastLock();
            MediaRouter.Callback scanCb = new MediaRouter.Callback() {
                @Override
                public void onRouteAdded(MediaRouter router, MediaRouter.RouteInfo route) {
                    if (route.matchesSelector(castSelector) && !route.isDefault()) {
                        discoveredCastRoutes.put(route.getId(), route);
                        emitCastDevicesEvent();
                    }
                }

                @Override
                public void onRouteChanged(MediaRouter router, MediaRouter.RouteInfo route) {
                    if (route.matchesSelector(castSelector) && !route.isDefault()) {
                        discoveredCastRoutes.put(route.getId(), route);
                        emitCastDevicesEvent();
                    }
                }

                @Override
                public void onRouteRemoved(MediaRouter router, MediaRouter.RouteInfo route) {
                    discoveredCastRoutes.remove(route.getId());
                    emitCastDevicesEvent();
                }
            };

            try {
                mediaRouter.addCallback(
                        castSelector,
                        scanCb,
                        MediaRouter.CALLBACK_FLAG_REQUEST_DISCOVERY | MediaRouter.CALLBACK_FLAG_PERFORM_ACTIVE_SCAN
                );
                emitCastDevicesEvent();
            } catch (Exception e) {
                releaseMulticastLock(lock);
                call.reject("Lỗi quét thiết bị Chromecast: " + e.getMessage());
                return;
            }

            mainHandler.postDelayed(() -> {
                try {
                    mediaRouter.removeCallback(scanCb);
                } catch (Exception ignored) {}
                releaseMulticastLock(lock);

                JSObject res = new JSObject();
                res.put("devices", buildCastDevicesArray());
                call.resolve(res);
            }, clampedMs);
        });
    }

    @PluginMethod
    public void castToChromecast(PluginCall call) {
        String routeId = call.getString("routeId", call.getString("id", ""));
        String deviceId = call.getString("deviceId", "");
        String deviceName = call.getString("deviceName", "");
        String streamUrl = call.getString("streamUrl", "");
        String title = call.getString("title", "TNhac Track");
        String artist = call.getString("artist", "TNhac");
        String album = call.getString("album", "TNhac");
        String coverUrl = call.getString("coverUrl", "");
        String mimeType = call.getString("mimeType", "audio/mpeg");
        double startTimeSec = call.getDouble("startTimeSec", 0.0);

        if (streamUrl.isEmpty()) {
            call.reject("Thiếu liên kết phát nhạc.");
            return;
        }

        startLocalHttpServer();
        updateBackgroundServiceState(false, true, true, title, artist, album, coverUrl, 0.0, startTimeSec);

        JSONObject payload = new JSONObject();
        try {
            payload.put("streamUrl", streamUrl);
            payload.put("title", title);
            payload.put("artist", artist);
            payload.put("album", album);
            payload.put("coverUrl", coverUrl != null ? coverUrl : "");
            payload.put("mimeType", mimeType);
            payload.put("startTimeSec", startTimeSec);
        } catch (Exception e) {
            call.reject("Lỗi tạo dữ liệu Chromecast.");
            return;
        }

        mainHandler.post(() -> {
            try {
                ensureCastInitializedOrThrow();
            } catch (Throwable err) {
                call.reject(err.getMessage() != null ? err.getMessage() : "Google Cast chưa sẵn sàng.");
                return;
            }

            startCastConnectResources();
            CastSession activeSession = castContext.getSessionManager().getCurrentCastSession();
            MediaRouter.RouteInfo targetRoute = findFreshCastRoute(routeId, deviceId, deviceName);

            boolean sameConnectedDevice = false;
            if (activeSession != null && activeSession.isConnected()) {
                CastDevice activeDev = activeSession.getCastDevice();
                if (routeId.isEmpty() || (targetRoute != null && targetRoute.isSelected())) {
                    sameConnectedDevice = true;
                } else if (activeDev != null && !deviceId.isEmpty() && deviceId.equals(activeDev.getDeviceId())) {
                    sameConnectedDevice = true;
                } else if (activeDev != null && !deviceName.isEmpty() && deviceName.equalsIgnoreCase(activeDev.getFriendlyName())) {
                    sameConnectedDevice = true;
                }
            }

            if (sameConnectedDevice) {
                cleanupPendingCastAttempt();
                attachCastSession(activeSession);
                loadMediaOnSession(activeSession, payload, call);
                return;
            }

            if (targetRoute == null) {
                cleanupPendingCastAttempt();
                call.reject("Không tìm thấy thiết bị Chromecast. Hãy bấm Quét thiết bị lại.");
                return;
            }

            if (pendingCastCall != null) {
                try { pendingCastCall.reject("Đã chuyển sang yêu cầu Chromecast mới."); } catch (Exception ignored) {}
            }
            cancelPendingCastTimeout();
            pendingCastRouteId = routeId;
            pendingCastDeviceId = deviceId;
            pendingCastDeviceName = deviceName;
            pendingCastPayload = payload;
            pendingCastCall = call;

            pendingCastTimeoutRunnable = () -> {
                if (pendingCastCall == call) {
                    pendingCastPayload = null;
                    pendingCastCall = null;
                    pendingCastRouteId = null;
                    pendingCastDeviceId = null;
                    pendingCastDeviceName = null;
                    cleanupPendingCastAttempt();
                    call.reject("Hết thời gian kết nối tới Chromecast. Hãy thử dùng 'Hộp thoại Cast' hoặc kiểm tra cùng Wi-Fi 2.4/5GHz.");
                }
            };
            mainHandler.postDelayed(pendingCastTimeoutRunnable, 24000);

            if (activeSession != null && activeSession.isConnecting()) {
                return;
            }

            boolean needUnselectFirst = false;
            if (activeSession != null && activeSession.isConnected()) {
                try {
                    castContext.getSessionManager().endCurrentSession(true);
                } catch (Exception ignored) {}
                needUnselectFirst = true;
            } else if (targetRoute.isSelected()) {
                try {
                    mediaRouter.unselect(MediaRouter.UNSELECT_REASON_DISCONNECTED);
                } catch (Exception ignored) {}
                needUnselectFirst = true;
            }

            Runnable selectAction = () -> {
                if (pendingCastCall != call) return;
                MediaRouter.RouteInfo fresh = findFreshCastRoute(pendingCastRouteId, pendingCastDeviceId, pendingCastDeviceName);
                MediaRouter.RouteInfo routeToSelect = fresh != null ? fresh : targetRoute;
                try {
                    routeToSelect.select();
                } catch (Exception e) {
                    if (pendingCastCall == call) {
                        pendingCastPayload = null;
                        pendingCastCall = null;
                        pendingCastRouteId = null;
                        pendingCastDeviceId = null;
                        pendingCastDeviceName = null;
                        cleanupPendingCastAttempt();
                        call.reject("Không chọn được thiết bị Chromecast: " + e.getMessage());
                    }
                }
            };

            if (needUnselectFirst) {
                mainHandler.postDelayed(selectAction, 350);
            } else {
                mainHandler.post(selectAction);
            }

            pendingCastRetryRunnable = () -> {
                if (pendingCastCall != call) return;
                CastSession checkSession = castContext != null ? castContext.getSessionManager().getCurrentCastSession() : null;
                if (checkSession == null || (!checkSession.isConnected() && !checkSession.isConnecting())) {
                    MediaRouter.RouteInfo retryRoute = findFreshCastRoute(pendingCastRouteId, pendingCastDeviceId, pendingCastDeviceName);
                    if (retryRoute != null) {
                        try {
                            if (retryRoute.isSelected()) {
                                mediaRouter.unselect(MediaRouter.UNSELECT_REASON_DISCONNECTED);
                                mainHandler.postDelayed(() -> {
                                    if (pendingCastCall == call) {
                                        try { retryRoute.select(); } catch (Exception ignored) {}
                                    }
                                }, 250);
                            } else {
                                retryRoute.select();
                            }
                        } catch (Exception ignored) {}
                    }
                }
            };
            mainHandler.postDelayed(pendingCastRetryRunnable, 5500);
        });
    }

    @PluginMethod
    public void openCastChooserDialog(PluginCall call) {
        String streamUrl = call.getString("streamUrl", "");
        String title = call.getString("title", "TNhac Track");
        String artist = call.getString("artist", "TNhac");
        String album = call.getString("album", "TNhac");
        String coverUrl = call.getString("coverUrl", "");
        String mimeType = call.getString("mimeType", "audio/mpeg");
        double startTimeSec = call.getDouble("startTimeSec", 0.0);

        if (streamUrl.isEmpty()) {
            call.reject("Thiếu liên kết phát nhạc.");
            return;
        }

        startLocalHttpServer();
        updateBackgroundServiceState(false, true, true, title, artist, album, coverUrl, 0.0, startTimeSec);

        JSONObject payload = new JSONObject();
        try {
            payload.put("streamUrl", streamUrl);
            payload.put("title", title);
            payload.put("artist", artist);
            payload.put("album", album);
            payload.put("coverUrl", coverUrl != null ? coverUrl : "");
            payload.put("mimeType", mimeType);
            payload.put("startTimeSec", startTimeSec);
        } catch (Exception e) {
            call.reject("Lỗi tạo dữ liệu Chromecast.");
            return;
        }

        mainHandler.post(() -> {
            try {
                ensureCastInitializedOrThrow();
            } catch (Throwable err) {
                call.reject(err.getMessage() != null ? err.getMessage() : "Google Cast chưa sẵn sàng.");
                return;
            }
            Activity act = getActivity();
            if (act == null || act.isFinishing()) {
                call.reject("Không thể mở hộp thoại chọn Chromecast lúc này.");
                return;
            }

            startCastConnectResources();
            if (pendingCastCall != null) {
                try { pendingCastCall.reject("Đã chuyển sang yêu cầu Chromecast mới."); } catch (Exception ignored) {}
            }
            cancelPendingCastTimeout();
            pendingCastRouteId = null;
            pendingCastDeviceId = null;
            pendingCastDeviceName = null;
            pendingCastPayload = payload;
            pendingCastCall = call;

            pendingCastTimeoutRunnable = () -> {
                if (pendingCastCall == call) {
                    pendingCastPayload = null;
                    pendingCastCall = null;
                    cleanupPendingCastAttempt();
                    call.reject("Hết thời gian kết nối tới Chromecast.");
                }
            };
            mainHandler.postDelayed(pendingCastTimeoutRunnable, 30000);

            try {
                MediaRouteChooserDialog dialog = new MediaRouteChooserDialog(act);
                activeCastDialogRef = new WeakReference<>(dialog);
                dialog.setRouteSelector(castSelector);
                dialog.setOnDismissListener(d -> activeCastDialogRef.clear());
                dialog.setOnCancelListener(d -> {
                    activeCastDialogRef.clear();
                    if (pendingCastCall == call) {
                        CastSession cs = castContext != null ? castContext.getSessionManager().getCurrentCastSession() : null;
                        if (cs == null || (!cs.isConnected() && !cs.isConnecting())) {
                            pendingCastPayload = null;
                            pendingCastCall = null;
                            cleanupPendingCastAttempt();
                            call.reject("Đã đóng hộp thoại Chromecast.");
                        }
                    }
                });
                dialog.show();
            } catch (Exception e) {
                activeCastDialogRef.clear();
                pendingCastPayload = null;
                pendingCastCall = null;
                cleanupPendingCastAttempt();
                call.reject("Không mở được hộp thoại Google Cast: " + e.getMessage());
            }
        });
    }

    private void loadMediaOnSession(CastSession session, JSONObject payload, PluginCall call) {
        if (session == null || !session.isConnected()) {
            if (call != null) call.reject("Phiên Chromecast chưa kết nối.");
            return;
        }
        RemoteMediaClient rmc = session.getRemoteMediaClient();
        if (rmc == null) {
            if (call != null) call.reject("Thiết bị Chromecast không hỗ trợ RemoteMediaClient.");
            return;
        }

        String streamUrl = payload.optString("streamUrl", "");
        String title = payload.optString("title", "TNhac Track");
        String artist = payload.optString("artist", "TNhac");
        String album = payload.optString("album", "TNhac");
        String coverUrl = payload.optString("coverUrl", "");
        String mimeType = payload.optString("mimeType", "audio/mpeg");
        double startTimeSec = payload.optDouble("startTimeSec", 0.0);

        com.google.android.gms.cast.MediaMetadata meta =
                new com.google.android.gms.cast.MediaMetadata(com.google.android.gms.cast.MediaMetadata.MEDIA_TYPE_MUSIC_TRACK);
        meta.putString(com.google.android.gms.cast.MediaMetadata.KEY_TITLE, title);
        meta.putString(com.google.android.gms.cast.MediaMetadata.KEY_ARTIST, artist);
        meta.putString(com.google.android.gms.cast.MediaMetadata.KEY_ALBUM_TITLE, album);
        if (!coverUrl.isEmpty() && (coverUrl.startsWith("http://") || coverUrl.startsWith("https://"))) {
            try {
                meta.addImage(new WebImage(Uri.parse(coverUrl)));
            } catch (Exception ignored) {}
        }

        MediaInfo mediaInfo = new MediaInfo.Builder(streamUrl)
                .setStreamType(MediaInfo.STREAM_TYPE_BUFFERED)
                .setContentType(mimeType)
                .setMetadata(meta)
                .build();

        MediaLoadRequestData loadReq = new MediaLoadRequestData.Builder()
                .setMediaInfo(mediaInfo)
                .setAutoplay(true)
                .setCurrentTime((long) Math.max(0.0, startTimeSec * 1000.0))
                .build();

        castTrackActiveObserved = false;
        castTrackSeq.incrementAndGet();
        updateBackgroundServiceState(false, true, true, title, artist, album, coverUrl, 0.0, startTimeSec);

        rmc.load(loadReq).setResultCallback(result -> {
            if (result != null && result.getStatus().isSuccess()) {
                emitCastStatusEvent(session, "playing", "none");
                if (call != null) {
                    JSObject res = new JSObject();
                    res.put("ok", true);
                    CastDevice dev = session.getCastDevice();
                    res.put("deviceName", dev != null && dev.getFriendlyName() != null ? dev.getFriendlyName() : "Chromecast");
                    call.resolve(res);
                }
            } else {
                int code = result != null ? result.getStatus().getStatusCode() : -1;
                if (call != null) {
                    call.reject("Chromecast không phát được tệp nhạc (mã " + code + ").");
                }
            }
        });
    }

    @PluginMethod
    public void castControl(PluginCall call) {
        String action = call.getString("action", "");
        double seekSec = call.getDouble("seekSec", 0.0);
        int volume = call.getInt("volume", 70);
        boolean muted = Boolean.TRUE.equals(call.getBoolean("muted", false));

        mainHandler.post(() -> {
            try {
                ensureCastInitializedOrThrow();
                CastSession session = castContext.getSessionManager().getCurrentCastSession();
                if (session == null || !session.isConnected()) {
                    call.reject("Chưa có phiên Chromecast nào đang kết nối.");
                    return;
                }
                RemoteMediaClient rmc = session.getRemoteMediaClient();

                switch (action) {
                    case "pause":
                        if (rmc != null) rmc.pause();
                        break;
                    case "resume":
                    case "play":
                        if (rmc != null) rmc.play();
                        break;
                    case "stop":
                        if (rmc != null) rmc.stop();
                        castContext.getSessionManager().endCurrentSession(true);
                        updateBackgroundServiceState(false, lanRoomActive, false, "TNhac", "Đã dừng Chromecast", "TNhac", "", 0.0, 0.0);
                        break;
                    case "seek":
                        if (rmc != null) {
                            long posMs = (long) Math.max(0.0, seekSec * 1000.0);
                            rmc.seek(new MediaSeekOptions.Builder().setPosition(posMs).build());
                        }
                        break;
                    case "volume":
                        try {
                            session.setVolume(Math.max(0.0, Math.min(1.0, volume / 100.0)));
                        } catch (IOException ioe) {
                            call.reject("Không chỉnh được âm lượng Chromecast: " + ioe.getMessage());
                            return;
                        }
                        break;
                    case "mute":
                        try {
                            session.setMute(muted);
                        } catch (IOException ioe) {
                            call.reject("Không tắt/bật tiếng Chromecast được: " + ioe.getMessage());
                            return;
                        }
                        break;
                    default:
                        call.reject("Lệnh Chromecast không hợp lệ.");
                        return;
                }
                emitCastStatusEvent(session, null, "none");
                JSObject res = new JSObject();
                res.put("ok", true);
                call.resolve(res);
            } catch (Throwable e) {
                call.reject("Lỗi điều khiển Chromecast: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void disconnectCast(PluginCall call) {
        mainHandler.post(() -> {
            try {
                if (castContext != null) {
                    castContext.getSessionManager().endCurrentSession(true);
                }
            } catch (Exception ignored) {}
            updateBackgroundServiceState(false, lanRoomActive, false, "TNhac", "Đã ngắt Chromecast", "TNhac", "", 0.0, 0.0);
            JSObject res = new JSObject();
            res.put("ok", true);
            call.resolve(res);
        });
    }

    @PluginMethod
    public void getCastStatus(PluginCall call) {
        mainHandler.post(() -> {
            try {
                initCastQuietly();
                CastSession session = castContext != null ? castContext.getSessionManager().getCurrentCastSession() : null;
                call.resolve(buildCastStatusObject(session, null, "none"));
            } catch (Exception e) {
                JSObject res = new JSObject();
                res.put("isConnected", false);
                res.put("state", "disconnected");
                call.resolve(res);
            }
        });
    }

    private WifiManager.MulticastLock acquireMulticastLock() {
        try {
            Context ctx = appContext != null ? appContext : getContext().getApplicationContext();
            WifiManager wm = (WifiManager) ctx.getSystemService(Context.WIFI_SERVICE);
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

    // ---------------- Embedded NanoHTTPD Server (/local w/ Range 206, /cover, /sync-room/*) ----------------

    private static class TnhacNanoServer extends NanoHTTPD {
        TnhacNanoServer(int port) {
            super(null, port);
        }

        @Override
        public Response serve(IHTTPSession session) {
            Method method = session.getMethod();
            String path = session.getUri() != null ? session.getUri() : "/";
            Map<String, String> headers = session.getHeaders();
            Map<String, String> params = session.getParms();

            if (Method.OPTIONS.equals(method)) {
                return withCors(newFixedLengthResponse(Response.Status.NO_CONTENT, "text/plain", ""));
            }

            try {
                if ("/local".equals(path)) {
                    return serveLocalAudioNano(method, params.get("id"), headers.get("range"));
                }
                if ("/cover".equals(path)) {
                    return serveLocalCoverNano(params.get("id"), params.get("size"));
                }
                if (path.startsWith("/sync-room/")) {
                    String bodyText = "";
                    if (Method.POST.equals(method) || Method.PUT.equals(method)) {
                        String lenHdr = headers.get("content-length");
                        int len = 0;
                        if (lenHdr != null) {
                            try { len = Integer.parseInt(lenHdr.trim()); } catch (Exception ignored) {}
                        }
                        if (len > 0 && len <= 4 * 1024 * 1024) {
                            byte[] bodyBytes = readExactBytes(session.getInputStream(), len);
                            bodyText = new String(bodyBytes, StandardCharsets.UTF_8);
                        } else {
                            Map<String, String> bodyFiles = new HashMap<>();
                            try {
                                session.parseBody(bodyFiles);
                                String pd = bodyFiles.get("postData");
                                if (pd != null) bodyText = pd;
                            } catch (Exception ignored) {}
                        }
                    }
                    return handleSyncRoomNano(method.name(), path, params, bodyText);
                }
            } catch (Exception e) {
                return withCors(newFixedLengthResponse(
                        Response.Status.INTERNAL_ERROR,
                        "application/json; charset=utf-8",
                        "{\\"error\\":\\"Server error\\"}"
                ));
            }

            return withCors(newFixedLengthResponse(
                    Response.Status.NOT_FOUND,
                    "application/json; charset=utf-8",
                    "{\\"error\\":\\"Not found\\"}"
            ));
        }
    }

    private static NanoHTTPD.Response withCors(NanoHTTPD.Response res) {
        res.addHeader("Accept-Ranges", "bytes");
        res.addHeader("Access-Control-Allow-Origin", "*");
        res.addHeader("Access-Control-Allow-Methods", "GET, HEAD, POST, OPTIONS");
        res.addHeader("Access-Control-Allow-Headers", "Content-Type, Range");
        res.addHeader("Access-Control-Expose-Headers", "Content-Length, Content-Range, Accept-Ranges");
        res.addHeader("Cache-Control", "no-store");
        return res;
    }

    private static String getLanIpv4Static() {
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
                        if (isPreferredWifi) return host;
                        if (!isCellularOrVpn && generalLan == null) generalLan = host;
                        if (fallbackSiteLocal == null) fallbackSiteLocal = host;
                    }
                }
            }
        } catch (Exception ignored) {}

        try {
            if (appContext != null) {
                WifiManager wm = (WifiManager) appContext.getSystemService(Context.WIFI_SERVICE);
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
            }
        } catch (Exception ignored) {}

        if (generalLan != null) return generalLan;
        if (fallbackSiteLocal != null) return fallbackSiteLocal;
        return "127.0.0.1";
    }

    private static NanoHTTPD.Response handleSyncRoomNano(String method, String path, Map<String, String> params, String bodyText) {
        if ("/sync-room/info".equals(path) && "GET".equals(method)) {
            JSONObject resp = new JSONObject();
            synchronized (syncLock) {
                try {
                    resp.put("ok", lanRoomActive && !lanRoomCode.isEmpty());
                    resp.put("roomCode", lanRoomCode);
                    resp.put("hostName", lanHostName);
                    resp.put("hostUrl", "http://" + getLanIpv4Static() + ":" + httpPort);
                    resp.put("peerCount", lanPeers.size());
                } catch (Exception ignored) {}
            }
            return withCors(NanoHTTPD.newFixedLengthResponse(
                    NanoHTTPD.Response.Status.OK, "application/json; charset=utf-8", resp.toString()));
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
                        return withCors(NanoHTTPD.newFixedLengthResponse(
                                NanoHTTPD.Response.Status.NOT_FOUND, "application/json; charset=utf-8", err.toString()));
                    }
                    if (!"host".equals(reqRole) && !reqRoomCode.isEmpty() && !reqRoomCode.equalsIgnoreCase(lanRoomCode)) {
                        JSONObject err = new JSONObject();
                        err.put("ok", false);
                        err.put("error", "Không tìm thấy phòng \\"" + reqRoomCode + "\\" (đang mở: " + lanRoomCode + ").");
                        return withCors(NanoHTTPD.newFixedLengthResponse(
                                NanoHTTPD.Response.Status.NOT_FOUND, "application/json; charset=utf-8", err.toString()));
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
                return withCors(NanoHTTPD.newFixedLengthResponse(
                        NanoHTTPD.Response.Status.OK, "application/json; charset=utf-8", resp.toString()));
            } catch (Exception e) {
                return withCors(NanoHTTPD.newFixedLengthResponse(
                        NanoHTTPD.Response.Status.BAD_REQUEST, "application/json; charset=utf-8", "{\\"error\\":\\"Invalid JSON\\"}"));
            }
        }

        if ("/sync-room/poll".equals(path) && "GET".equals(method)) {
            long since = 0;
            try {
                String s = params.get("since");
                if (s != null) since = Long.parseLong(s);
            } catch (Exception ignored) {}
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
            return withCors(NanoHTTPD.newFixedLengthResponse(
                    NanoHTTPD.Response.Status.OK, "application/json; charset=utf-8", resp.toString()));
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
                return withCors(NanoHTTPD.newFixedLengthResponse(
                        NanoHTTPD.Response.Status.OK, "application/json; charset=utf-8", "{\\"ok\\":true}"));
            } catch (Exception e) {
                return withCors(NanoHTTPD.newFixedLengthResponse(
                        NanoHTTPD.Response.Status.BAD_REQUEST, "application/json; charset=utf-8", "{\\"error\\":\\"Invalid event\\"}"));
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
            return withCors(NanoHTTPD.newFixedLengthResponse(
                    NanoHTTPD.Response.Status.OK, "application/json; charset=utf-8", "{\\"ok\\":true}"));
        }

        return withCors(NanoHTTPD.newFixedLengthResponse(
                NanoHTTPD.Response.Status.NOT_FOUND, "application/json; charset=utf-8", "{\\"error\\":\\"Unknown sync endpoint\\"}"));
    }

    private static void appendSyncEvent(String type, String fromClientId, JSONObject payload) {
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

    private static Uri resolveAuthorizedAudioUri(Context ctx, String id) {
        if (id == null || ctx == null) return null;
        Uri cached = allowedContentUris.get(id);
        if (cached != null) return cached;
        boolean permitted = Build.VERSION.SDK_INT >= 33
                ? ContextCompat.checkSelfPermission(ctx, Manifest.permission.READ_MEDIA_AUDIO) == PackageManager.PERMISSION_GRANTED
                : ContextCompat.checkSelfPermission(ctx, Manifest.permission.READ_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED;
        if (id.startsWith("offline-ms-") && permitted) {
            try {
                long mediaId = Long.parseLong(id.substring("offline-ms-".length()));
                Uri contentUri = ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, mediaId);
                try (Cursor c = ctx.getContentResolver().query(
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
        if (id.startsWith("offline-saf-")) {
            try {
                android.content.SharedPreferences prefs = ctx.getSharedPreferences("tnhac_saf_uris", Context.MODE_PRIVATE);
                String savedUriStr = prefs.getString(id, null);
                if (savedUriStr != null && !savedUriStr.isEmpty()) {
                    Uri safUri = Uri.parse(savedUriStr);
                    String savedMime = prefs.getString(id + ":mime", "audio/mpeg");
                    allowedContentUris.put(id, safUri);
                    trackMimeByUri.put(id, savedMime);
                    return safUri;
                }
            } catch (Exception ignored) {}
        }
        return null;
    }

    private static InputStream openStreamAtOffset(ContentResolver cr, Uri uri, long offset) throws IOException {
        if (offset <= 0) {
            return cr.openInputStream(uri);
        }
        try {
            android.content.res.AssetFileDescriptor afd = cr.openAssetFileDescriptor(uri, "r");
            if (afd != null) {
                FileInputStream fis = afd.createInputStream();
                try {
                    long baseOffset = Math.max(0L, afd.getStartOffset());
                    fis.getChannel().position(baseOffset + offset);
                    return new FilterInputStream(fis) {
                        @Override
                        public void close() throws IOException {
                            try {
                                super.close();
                            } finally {
                                try { afd.close(); } catch (Exception ignored) {}
                            }
                        }
                    };
                } catch (Exception seekErr) {
                    try { fis.close(); } catch (Exception ignored) {}
                    try { afd.close(); } catch (Exception ignored) {}
                }
            }
        } catch (Exception ignored) {}

        InputStream is = cr.openInputStream(uri);
        if (is == null) return null;
        long toSkip = offset;
        byte[] skipBuf = new byte[8192];
        while (toSkip > 0) {
            long skipped = is.skip(toSkip);
            if (skipped <= 0) {
                int r = is.read(skipBuf, 0, (int) Math.min(skipBuf.length, toSkip));
                if (r == -1) break;
                toSkip -= r;
            } else {
                toSkip -= skipped;
            }
        }
        return is;
    }

    private static class BoundedInputStream extends FilterInputStream {
        private long remaining;

        BoundedInputStream(InputStream in, long maxBytes) {
            super(in);
            this.remaining = Math.max(0L, maxBytes);
        }

        @Override
        public int read() throws IOException {
            if (remaining <= 0L) return -1;
            int b = super.read();
            if (b >= 0) remaining--;
            return b;
        }

        @Override
        public int read(byte[] b, int off, int len) throws IOException {
            if (remaining <= 0L) return -1;
            int toRead = (int) Math.min(len, remaining);
            int n = super.read(b, off, toRead);
            if (n > 0) remaining -= n;
            return n;
        }
    }

    private static boolean isOpenEndedRange(String rangeHeader) {
        if (rangeHeader == null) return false;
        int eq = rangeHeader.indexOf('=');
        if (eq < 0) return false;
        String spec = rangeHeader.substring(eq + 1).trim();
        int comma = spec.indexOf(',');
        if (comma >= 0) spec = spec.substring(0, comma).trim();
        int dash = spec.indexOf('-');
        if (dash < 0) return false;
        String sPart = spec.substring(0, dash).trim();
        String ePart = spec.substring(dash + 1).trim();
        return !sPart.isEmpty() && ePart.isEmpty();
    }

    private static long computePlayerBufferWindowBytes(String id, String mime) {
        boolean lossless = mime != null && (mime.contains("flac") || mime.contains("wav") || mime.contains("aiff") || mime.contains("mp4") || mime.contains("alac"));
        int defaultKbps = lossless ? 1400 : 320;
        Integer stored = id != null ? trackBitrateByUri.get(id) : null;
        int kbps = (stored != null && stored > 0) ? stored : defaultKbps;
        long bytesPerSec = Math.max(32L * 1024L, (kbps * 1000L) / 8L);
        long targetWindow = bytesPerSec * 180L;
        return Math.max(24L * 1024L * 1024L, Math.min(48L * 1024L * 1024L, targetWindow));
    }

    private static NanoHTTPD.Response serveLocalAudioNano(NanoHTTPD.Method method, String id, String rangeHeader) throws IOException {
        Context ctx = appContext;
        Uri uri = resolveAuthorizedAudioUri(ctx, id);
        if (uri == null || ctx == null) {
            return withCors(NanoHTTPD.newFixedLengthResponse(NanoHTTPD.Response.Status.NOT_FOUND, "text/plain", "Not found"));
        }
        String mime = trackMimeByUri.getOrDefault(id, "audio/mpeg");
        if ("audio/mp4".equals(mime) || "audio/mpeg".equals(mime)) {
            String sniffed = sniffAudioMimeFromUri(ctx, uri, mime);
            if (sniffed != null && !sniffed.equals(mime)) {
                mime = sniffed;
                trackMimeByUri.put(id, mime);
            }
        }
        ContentResolver cr = ctx.getContentResolver();

        long fileSize = -1L;
        try (android.content.res.AssetFileDescriptor afd = cr.openAssetFileDescriptor(uri, "r")) {
            if (afd != null && afd.getLength() > 0) {
                fileSize = afd.getLength();
            }
        } catch (Exception ignored) {}

        if (fileSize <= 0) {
            try (Cursor c = cr.query(uri, new String[]{ OpenableColumns.SIZE }, null, null, null)) {
                if (c != null && c.moveToFirst()) {
                    int idx = c.getColumnIndex(OpenableColumns.SIZE);
                    if (idx >= 0) fileSize = c.getLong(idx);
                }
            } catch (Exception ignored) {}
        }

        if (fileSize <= 0) {
            if (NanoHTTPD.Method.HEAD.equals(method)) {
                return withCors(NanoHTTPD.newFixedLengthResponse(
                        NanoHTTPD.Response.Status.OK, mime, new ByteArrayInputStream(new byte[0]), 0));
            }
            InputStream stream = cr.openInputStream(uri);
            if (stream == null) {
                return withCors(NanoHTTPD.newFixedLengthResponse(NanoHTTPD.Response.Status.NOT_FOUND, "text/plain", ""));
            }
            NanoHTTPD.Response chunked = NanoHTTPD.newChunkedResponse(
                    NanoHTTPD.Response.Status.OK, mime, new BufferedInputStream(stream, 65536));
            chunked.addHeader("Connection", "keep-alive");
            return withCors(chunked);
        }

        boolean isRange = rangeHeader != null && rangeHeader.toLowerCase(Locale.ROOT).startsWith("bytes=");
        long start = 0L;
        long end = fileSize - 1L;
        if (isRange) {
            long[] bounds = parseByteRange(rangeHeader, fileSize);
            if (bounds == null) {
                NanoHTTPD.Response err = NanoHTTPD.newFixedLengthResponse(NanoHTTPD.Response.Status.RANGE_NOT_SATISFIABLE, "text/plain", "");
                err.addHeader("Content-Range", "bytes */" + fileSize);
                return withCors(err);
            }
            start = bounds[0];
            end = bounds[1];
            if (!NanoHTTPD.Method.HEAD.equals(method) && isOpenEndedRange(rangeHeader)) {
                long windowBytes = computePlayerBufferWindowBytes(id, mime);
                if (end - start + 1L > windowBytes) {
                    end = start + windowBytes - 1L;
                }
            }
        }
        long contentLen = end - start + 1L;

        if (NanoHTTPD.Method.HEAD.equals(method)) {
            NanoHTTPD.Response res = NanoHTTPD.newFixedLengthResponse(
                    isRange ? NanoHTTPD.Response.Status.PARTIAL_CONTENT : NanoHTTPD.Response.Status.OK,
                    mime,
                    new ByteArrayInputStream(new byte[0]),
                    contentLen
            );
            res.addHeader("Accept-Ranges", "bytes");
            if (isRange) {
                res.addHeader("Content-Range", "bytes " + start + "-" + end + "/" + fileSize);
            }
            return withCors(res);
        }

        InputStream stream = openStreamAtOffset(cr, uri, start);
        if (stream == null) {
            return withCors(NanoHTTPD.newFixedLengthResponse(NanoHTTPD.Response.Status.NOT_FOUND, "text/plain", ""));
        }
        InputStream boundedStream = new BoundedInputStream(new BufferedInputStream(stream, 65536), contentLen);
        NanoHTTPD.Response res = NanoHTTPD.newFixedLengthResponse(
                isRange ? NanoHTTPD.Response.Status.PARTIAL_CONTENT : NanoHTTPD.Response.Status.OK,
                mime,
                boundedStream,
                contentLen
        );
        res.addHeader("Accept-Ranges", "bytes");
        res.addHeader("Connection", "keep-alive");
        if (isRange) {
            res.addHeader("Content-Range", "bytes " + start + "-" + end + "/" + fileSize);
        }
        return withCors(res);
    }

    private static long[] parseByteRange(String rangeHeader, long fileSize) {
        if (rangeHeader == null || fileSize <= 0) return null;
        String raw = rangeHeader.trim();
        int eq = raw.indexOf('=');
        if (eq < 0) return null;
        String spec = raw.substring(eq + 1).trim();
        int comma = spec.indexOf(',');
        if (comma >= 0) spec = spec.substring(0, comma).trim();
        int dash = spec.indexOf('-');
        if (dash < 0) return null;
        String sPart = spec.substring(0, dash).trim();
        String ePart = spec.substring(dash + 1).trim();
        try {
            long start;
            long end;
            if (sPart.isEmpty()) {
                long suffix = Long.parseLong(ePart);
                if (suffix <= 0) return null;
                start = Math.max(0L, fileSize - suffix);
                end = fileSize - 1L;
            } else {
                start = Long.parseLong(sPart);
                end = ePart.isEmpty() ? (fileSize - 1L) : Math.min(fileSize - 1L, Long.parseLong(ePart));
            }
            if (start < 0 || start >= fileSize || end < start) {
                return null;
            }
            return new long[]{ start, end };
        } catch (NumberFormatException ignored) {
            return null;
        }
    }

    private static byte[] transcodeBitmapToRgb565Jpeg(Bitmap src, int maxDim, int quality) {
        if (src == null || src.isRecycled() || src.getWidth() <= 0 || src.getHeight() <= 0) {
            return null;
        }
        Bitmap scaled = null;
        Bitmap rgb565 = null;
        try {
            int w = src.getWidth();
            int h = src.getHeight();
            int maxSide = Math.max(w, h);
            Bitmap work = src;
            if (maxSide > maxDim) {
                float ratio = (float) maxDim / (float) maxSide;
                int targetW = Math.max(1, Math.round(w * ratio));
                int targetH = Math.max(1, Math.round(h * ratio));
                scaled = Bitmap.createScaledBitmap(src, targetW, targetH, true);
                work = scaled;
            }
            if (work.getConfig() != Bitmap.Config.RGB_565) {
                rgb565 = Bitmap.createBitmap(work.getWidth(), work.getHeight(), Bitmap.Config.RGB_565);
                Canvas canvas = new Canvas(rgb565);
                canvas.drawColor(0xFFFFFFFF);
                Paint paint = new Paint(Paint.FILTER_BITMAP_FLAG | Paint.DITHER_FLAG);
                canvas.drawBitmap(work, 0f, 0f, paint);
                work = rgb565;
            }
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            work.compress(Bitmap.CompressFormat.JPEG, quality, baos);
            return baos.toByteArray();
        } catch (Exception ignored) {
            return null;
        } finally {
            if (rgb565 != null && !rgb565.isRecycled()) rgb565.recycle();
            if (scaled != null && scaled != src && !scaled.isRecycled()) scaled.recycle();
        }
    }

    private static byte[] transcodeBytesToRgb565Jpeg(byte[] rawBytes, int maxDim, int quality) {
        if (rawBytes == null || rawBytes.length == 0) return null;
        Bitmap decoded = null;
        try {
            decoded = decodeRgb565Sampled(rawBytes, maxDim);
            if (decoded == null) return null;
            return transcodeBitmapToRgb565Jpeg(decoded, maxDim, quality);
        } catch (Exception ignored) {
            return null;
        } finally {
            if (decoded != null && !decoded.isRecycled()) decoded.recycle();
        }
    }

    private static NanoHTTPD.Response serveLocalCoverNano(String id, String sizeParam) {
        Context ctx = appContext;
        Uri uri = resolveAuthorizedAudioUri(ctx, id);
        if (uri == null || ctx == null) {
            return withCors(NanoHTTPD.newFixedLengthResponse(NanoHTTPD.Response.Status.NOT_FOUND, "text/plain", ""));
        }
        boolean isList = "list".equalsIgnoreCase(sizeParam);
        int maxDim = isList ? 96 : 360;
        int jpegQuality = isList ? 72 : 80;

        byte[] art = null;
        MediaMetadataRetriever mmr = new MediaMetadataRetriever();
        try {
            mmr.setDataSource(ctx, uri);
            byte[] embedded = mmr.getEmbeddedPicture();
            if (embedded != null && embedded.length > 0) {
                art = transcodeBytesToRgb565Jpeg(embedded, maxDim, jpegQuality);
            }
        } catch (Exception ignored) {
        } finally {
            try { mmr.release(); } catch (Exception ignored) {}
        }

        if ((art == null || art.length == 0) && Build.VERSION.SDK_INT >= 29) {
            Bitmap thumb = null;
            try {
                thumb = ctx.getContentResolver().loadThumbnail(uri, new Size(maxDim, maxDim), null);
                if (thumb != null) {
                    art = transcodeBitmapToRgb565Jpeg(thumb, maxDim, jpegQuality);
                }
            } catch (Exception ignored) {
            } finally {
                if (thumb != null && !thumb.isRecycled()) thumb.recycle();
            }
        }

        if ((art == null || art.length == 0) && id != null && id.startsWith("offline-ms-")) {
            try (Cursor ac = ctx.getContentResolver().query(
                    uri,
                    new String[]{ MediaStore.Audio.Media.ALBUM_ID },
                    null, null, null)) {
                if (ac != null && ac.moveToFirst()) {
                    long albumId = ac.getLong(0);
                    if (albumId > 0) {
                        Uri artUri = ContentUris.withAppendedId(
                                Uri.parse("content://media/external/audio/albumart"), albumId);
                        try (InputStream ais = ctx.getContentResolver().openInputStream(artUri)) {
                            if (ais != null) {
                                ByteArrayOutputStream baos = new ByteArrayOutputStream();
                                byte[] buf = new byte[16384];
                                int n;
                                int total = 0;
                                while ((n = ais.read(buf)) != -1) {
                                    total += n;
                                    if (total > 4 * 1024 * 1024) break;
                                    baos.write(buf, 0, n);
                                }
                                byte[] loaded = baos.toByteArray();
                                if (loaded.length > 0) {
                                    art = transcodeBytesToRgb565Jpeg(loaded, maxDim, jpegQuality);
                                }
                            }
                        }
                    }
                }
            } catch (Exception ignored) {}
        }

        if (art == null || art.length == 0) {
            return withCors(NanoHTTPD.newFixedLengthResponse(NanoHTTPD.Response.Status.NOT_FOUND, "text/plain", ""));
        }
        return withCors(NanoHTTPD.newFixedLengthResponse(
                NanoHTTPD.Response.Status.OK, "image/jpeg", new ByteArrayInputStream(art), art.length));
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
}
`;

const CAST_OPTIONS_PROVIDER_JAVA = `package com.tnhac.player;

import android.content.Context;

import com.google.android.gms.cast.CastMediaControlIntent;
import com.google.android.gms.cast.framework.CastOptions;
import com.google.android.gms.cast.framework.OptionsProvider;
import com.google.android.gms.cast.framework.SessionProvider;
import com.google.android.gms.cast.framework.media.CastMediaOptions;
import com.google.android.gms.cast.framework.media.NotificationOptions;

import java.util.List;

public class CastOptionsProvider implements OptionsProvider {
    @Override
    public CastOptions getCastOptions(Context context) {
        NotificationOptions notificationOptions = new NotificationOptions.Builder()
                .setTargetActivityClassName(MainActivity.class.getName())
                .build();
        CastMediaOptions mediaOptions = new CastMediaOptions.Builder()
                .setNotificationOptions(notificationOptions)
                .build();
        return new CastOptions.Builder()
                .setReceiverApplicationId(CastMediaControlIntent.DEFAULT_MEDIA_RECEIVER_APPLICATION_ID)
                .setCastMediaOptions(mediaOptions)
                .setStopReceiverApplicationWhenEndingSession(true)
                .build();
    }

    @Override
    public List<SessionProvider> getAdditionalSessionProviders(Context context) {
        return null;
    }
}
`;

const NETWORK_SECURITY_CONFIG_XML = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <base-config cleartextTrafficPermitted="true">
        <trust-anchors>
            <certificates src="system" />
        </trust-anchors>
    </base-config>
</network-security-config>
`;

const MUSIC_PLAYBACK_SERVICE_JAVA = `package com.tnhac.player;

import android.app.NotificationManager;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.IBinder;

public class MusicPlaybackService extends Service {
    public static final String ACTION_UPDATE = "com.tnhac.player.ACTION_UPDATE";
    public static final String ACTION_PLAY = "com.tnhac.player.ACTION_PLAY";
    public static final String ACTION_PAUSE = "com.tnhac.player.ACTION_PAUSE";
    public static final String ACTION_NEXT = "com.tnhac.player.ACTION_NEXT";
    public static final String ACTION_PREV = "com.tnhac.player.ACTION_PREV";
    public static final String ACTION_STOP = "com.tnhac.player.ACTION_STOP";
    public static final String ACTION_EXIT = "com.tnhac.player.ACTION_EXIT";

    public static final int NOTIFICATION_ID = 38470;

    public static boolean isRunning() {
        return false;
    }

    public static boolean isActivelyPlaying() {
        return OfflineMusicPlugin.isActivelyPlaying();
    }

    public static boolean shouldKeepServerAlive() {
        return false;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_REMOVE);
            } else {
                stopForeground(true);
            }
        } catch (Exception ignored) {}
        try {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                nm.cancel(NOTIFICATION_ID);
            }
        } catch (Exception ignored) {}
        stopSelf();
        return START_NOT_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
`;

const TNHAC_KNITTED_WIDGET_PROVIDER_JAVA = `package com.tnhac.player;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;

import java.io.File;

public class TnhacKnittedWidgetProvider extends AppWidgetProvider {
    public static final String ACTION_WIDGET_PLAY_PAUSE = "com.tnhac.player.WIDGET_PLAY_PAUSE";
    public static final String ACTION_WIDGET_NEXT = "com.tnhac.player.WIDGET_NEXT";
    public static final String ACTION_WIDGET_PREV = "com.tnhac.player.WIDGET_PREV";

    private static final String PREFS_NAME = "tnhac_knitted_widget_prefs";
    private static final String KEY_TITLE = "title";
    private static final String KEY_ARTIST = "artist";
    private static final String KEY_PLAYING = "playing";
    private static final String KEY_COVER_PATH = "cover_path";
    private static final String KEY_PENDING_ACTION = "pending_action";
    private static final String KEY_PENDING_TIME = "pending_time";
    private static final long PENDING_ACTION_TTL_MS = 25000L;

    public static void savePendingAction(Context ctx, String action) {
        if (ctx == null || action == null || action.isEmpty()) return;
        try {
            SharedPreferences prefs = ctx.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit()
                    .putString(KEY_PENDING_ACTION, action)
                    .putLong(KEY_PENDING_TIME, System.currentTimeMillis())
                    .commit();
        } catch (Exception ignored) {}
    }

    public static void clearPendingAction(Context ctx) {
        if (ctx == null) return;
        try {
            SharedPreferences prefs = ctx.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit().remove(KEY_PENDING_ACTION).remove(KEY_PENDING_TIME).apply();
        } catch (Exception ignored) {}
    }

    public static String[] consumePendingAction(Context ctx) {
        if (ctx == null) return new String[] { "", "0" };
        try {
            SharedPreferences prefs = ctx.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String action = prefs.getString(KEY_PENDING_ACTION, "");
            long ts = prefs.getLong(KEY_PENDING_TIME, 0L);
            if (action != null && !action.isEmpty()) {
                prefs.edit().remove(KEY_PENDING_ACTION).remove(KEY_PENDING_TIME).apply();
                if (ts > 0L && (System.currentTimeMillis() - ts) <= PENDING_ACTION_TTL_MS) {
                    return new String[] { action, String.valueOf(ts) };
                }
            }
        } catch (Exception ignored) {}
        return new String[] { "", "0" };
    }

    public static void saveCoverPath(Context ctx, String coverPath) {
        if (ctx == null) return;
        try {
            SharedPreferences prefs = ctx.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit().putString(KEY_COVER_PATH, coverPath != null ? coverPath : "").apply();
        } catch (Exception ignored) {}
    }

    public static void refreshAllWidgets(Context ctx) {
        if (ctx == null) return;
        try {
            SharedPreferences prefs = ctx.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String title = prefs.getString(KEY_TITLE, "Trình Phát TNhạc");
            String artist = prefs.getString(KEY_ARTIST, "Đan len cute");
            boolean playing = prefs.getBoolean(KEY_PLAYING, false)
                    && (OfflineMusicPlugin.isPluginAlive() || MusicPlaybackService.isRunning());
            AppWidgetManager awm = AppWidgetManager.getInstance(ctx.getApplicationContext());
            ComponentName cn = new ComponentName(ctx.getApplicationContext(), TnhacKnittedWidgetProvider.class);
            int[] ids = awm.getAppWidgetIds(cn);
            if (ids != null && ids.length > 0) {
                for (int appWidgetId : ids) {
                    updateSingleWidget(ctx.getApplicationContext(), awm, appWidgetId, title, artist, playing);
                }
            }
        } catch (Exception ignored) {}
    }

    public static void saveAndUpdateWidgets(Context ctx, String title, String artist, boolean playing) {
        if (ctx == null) return;
        try {
            SharedPreferences prefs = ctx.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit()
                    .putString(KEY_TITLE, title != null && !title.isEmpty() ? title : "Trình Phát TNhạc")
                    .putString(KEY_ARTIST, artist != null && !artist.isEmpty() ? artist : "Đan len cute")
                    .putBoolean(KEY_PLAYING, playing)
                    .apply();

            AppWidgetManager awm = AppWidgetManager.getInstance(ctx.getApplicationContext());
            ComponentName cn = new ComponentName(ctx.getApplicationContext(), TnhacKnittedWidgetProvider.class);
            int[] ids = awm.getAppWidgetIds(cn);
            if (ids != null && ids.length > 0) {
                for (int appWidgetId : ids) {
                    updateSingleWidget(ctx.getApplicationContext(), awm, appWidgetId, title, artist, playing);
                }
            }
        } catch (Exception ignored) {}
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        SharedPreferences prefs = context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String title = prefs.getString(KEY_TITLE, "Trình Phát TNhạc");
        String artist = prefs.getString(KEY_ARTIST, "Chạm để mở trình phát");
        boolean playing = prefs.getBoolean(KEY_PLAYING, false)
                && (OfflineMusicPlugin.isPluginAlive() || MusicPlaybackService.isRunning());
        for (int appWidgetId : appWidgetIds) {
            updateSingleWidget(context, appWidgetManager, appWidgetId, title, artist, playing);
        }
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager appWidgetManager, int appWidgetId, Bundle newOptions) {
        super.onAppWidgetOptionsChanged(context, appWidgetManager, appWidgetId, newOptions);
        SharedPreferences prefs = context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String title = prefs.getString(KEY_TITLE, "Trình Phát TNhạc");
        String artist = prefs.getString(KEY_ARTIST, "Chạm để mở trình phát");
        boolean playing = prefs.getBoolean(KEY_PLAYING, false)
                && (OfflineMusicPlugin.isPluginAlive() || MusicPlaybackService.isRunning());
        updateSingleWidget(context, appWidgetManager, appWidgetId, title, artist, playing);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (intent == null) return;
        String action = intent.getAction();
        boolean canDispatchInBackground = OfflineMusicPlugin.isPluginAlive()
                && (OfflineMusicPlugin.isAppInForeground() || MusicPlaybackService.isRunning());

        if (ACTION_WIDGET_PLAY_PAUSE.equals(action)) {
            SharedPreferences prefs = context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            boolean alivePlaying = prefs.getBoolean(KEY_PLAYING, false)
                    && (OfflineMusicPlugin.isPluginAlive() || MusicPlaybackService.isRunning());
            String title = prefs.getString(KEY_TITLE, "Trình Phát TNhạc");
            String artist = prefs.getString(KEY_ARTIST, "Đan len cute");
            String targetAction = alivePlaying ? "pause" : "play";
            if (canDispatchInBackground) {
                clearPendingAction(context);
                OfflineMusicPlugin.dispatchMediaAction(targetAction, -1L);
                saveAndUpdateWidgets(context, title, artist, !alivePlaying);
                TnhacLyricsWidgetProvider.saveAndUpdatePlayState(context, title, artist, !alivePlaying);
            } else {
                savePendingAction(context, "play");
                saveAndUpdateWidgets(context, title, artist, true);
                TnhacLyricsWidgetProvider.saveAndUpdatePlayState(context, title, artist, true);
                openApp(context);
            }
        } else if (ACTION_WIDGET_NEXT.equals(action)) {
            if (canDispatchInBackground) {
                clearPendingAction(context);
                OfflineMusicPlugin.dispatchMediaAction("next", -1L);
            } else {
                savePendingAction(context, "next");
                openApp(context);
            }
        } else if (ACTION_WIDGET_PREV.equals(action)) {
            if (canDispatchInBackground) {
                clearPendingAction(context);
                OfflineMusicPlugin.dispatchMediaAction("prev", -1L);
            } else {
                savePendingAction(context, "prev");
                openApp(context);
            }
        }
    }

    public static void openApp(Context context) {
        try {
            Intent launch = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
            if (launch == null) {
                launch = new Intent(context, MainActivity.class);
            }
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            context.startActivity(launch);
        } catch (Exception ignored) {}
    }

    public static PendingIntent buildActionIntent(Context context, String action, int requestCode) {
        Intent i = new Intent(context, TnhacKnittedWidgetProvider.class);
        i.setAction(action);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(context, requestCode, i, flags);
    }

    private static void updateSingleWidget(
            Context context,
            AppWidgetManager appWidgetManager,
            int appWidgetId,
            String title,
            String artist,
            boolean playing
    ) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_tnhac_knitted);
        views.setTextViewText(R.id.widget_title, title != null && !title.isEmpty() ? title : "Trình Phát TNhạc");
        views.setTextViewText(R.id.widget_artist, artist != null && !artist.isEmpty() ? artist : "Chạm để phát nhạc");
        views.setImageViewResource(
                R.id.widget_btn_play,
                playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play
        );

        boolean appliedCover = false;
        Bitmap decodedBmp = null;
        try {
            SharedPreferences prefs = context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String coverPath = prefs.getString(KEY_COVER_PATH, "");
            if (coverPath != null && !coverPath.isEmpty()) {
                File f = new File(coverPath);
                if (f.exists() && f.length() > 0L) {
                    BitmapFactory.Options bounds = new BitmapFactory.Options();
                    bounds.inJustDecodeBounds = true;
                    BitmapFactory.decodeFile(coverPath, bounds);
                    if (bounds.outWidth > 0 && bounds.outHeight > 0) {
                        int inSample = 1;
                        while ((bounds.outHeight / (inSample * 2)) >= 144 && (bounds.outWidth / (inSample * 2)) >= 144) {
                            inSample *= 2;
                        }
                        bounds.inJustDecodeBounds = false;
                        bounds.inSampleSize = Math.max(1, inSample);
                        bounds.inPreferredConfig = Bitmap.Config.RGB_565;
                        bounds.inDither = true;
                        decodedBmp = BitmapFactory.decodeFile(coverPath, bounds);
                        if (decodedBmp != null) {
                            views.setImageViewBitmap(R.id.widget_cover, decodedBmp);
                            appliedCover = true;
                        }
                    }
                }
            }
        } catch (Exception ignored) {}
        if (!appliedCover) {
            views.setImageViewResource(R.id.widget_cover, R.drawable.widget_knitted_default_icon);
        }

        try {
            Bundle opts = appWidgetManager.getAppWidgetOptions(appWidgetId);
            int minW = opts != null ? opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 220) : 220;
            int minH = opts != null ? opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 96) : 96;
            boolean compactHeight = minH > 0 && minH < 90;
            boolean ultraCompactWidth = minW > 0 && minW < 180;
            views.setViewVisibility(R.id.widget_header, (compactHeight || minW < 210) ? View.GONE : View.VISIBLE);
            views.setViewVisibility(R.id.widget_artist, compactHeight ? View.GONE : View.VISIBLE);
            views.setViewVisibility(R.id.widget_cover, ultraCompactWidth ? View.GONE : View.VISIBLE);
        } catch (Exception ignored) {}

        Intent launch = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        if (launch == null) {
            launch = new Intent(context, MainActivity.class);
        }
        launch.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent openPi = PendingIntent.getActivity(
                context,
                10,
                launch,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_root, openPi);
        views.setOnClickPendingIntent(R.id.widget_cover, openPi);
        views.setOnClickPendingIntent(R.id.widget_btn_prev, buildActionIntent(context, ACTION_WIDGET_PREV, 11));
        views.setOnClickPendingIntent(R.id.widget_btn_play, buildActionIntent(context, ACTION_WIDGET_PLAY_PAUSE, 12));
        views.setOnClickPendingIntent(R.id.widget_btn_next, buildActionIntent(context, ACTION_WIDGET_NEXT, 13));

        try {
            appWidgetManager.updateAppWidget(appWidgetId, views);
        } finally {
            if (decodedBmp != null && !decodedBmp.isRecycled()) {
                decodedBmp.recycle();
            }
        }
    }
}
`;

const TNHAC_LYRICS_WIDGET_PROVIDER_JAVA = `package com.tnhac.player;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Typeface;
import android.os.Bundle;
import android.text.Spannable;
import android.text.SpannableStringBuilder;
import android.text.style.BackgroundColorSpan;
import android.text.style.ForegroundColorSpan;
import android.text.style.StyleSpan;
import android.view.View;
import android.widget.RemoteViews;

public class TnhacLyricsWidgetProvider extends AppWidgetProvider {
    private static final String PREFS_NAME = "tnhac_lyrics_widget_prefs";
    private static final String KEY_TITLE = "title";
    private static final String KEY_ARTIST = "artist";
    private static final String KEY_PLAYING = "playing";
    private static final String KEY_PREV_LINE = "prev_line";
    private static final String KEY_CUR_LINE = "cur_line";
    private static final String KEY_NEXT_LINE = "next_line";
    private static final String KEY_NEXT2_LINE = "next2_line";
    private static final String KEY_ACTIVE_START = "active_start";
    private static final String KEY_ACTIVE_END = "active_end";

    public static void saveAndUpdatePlayState(Context ctx, String title, String artist, boolean playing) {
        if (ctx == null) return;
        try {
            SharedPreferences prefs = ctx.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit()
                    .putString(KEY_TITLE, title != null && !title.isEmpty() ? title : "Trình Phát TNhạc")
                    .putString(KEY_ARTIST, artist != null && !artist.isEmpty() ? artist : "Đan len cute")
                    .putBoolean(KEY_PLAYING, playing)
                    .apply();
            refreshWidgets(ctx);
        } catch (Exception ignored) {}
    }

    public static void saveAndUpdateLyricsWidgets(
            Context ctx,
            String title,
            String artist,
            boolean playing,
            String prevLine,
            String curLine,
            String nextLine,
            String next2Line,
            int activeStart,
            int activeEnd
    ) {
        if (ctx == null) return;
        try {
            SharedPreferences prefs = ctx.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit()
                    .putString(KEY_TITLE, title != null && !title.isEmpty() ? title : "Trình Phát TNhạc")
                    .putString(KEY_ARTIST, artist != null && !artist.isEmpty() ? artist : "Đan len cute")
                    .putBoolean(KEY_PLAYING, playing)
                    .putString(KEY_PREV_LINE, prevLine != null ? prevLine : "")
                    .putString(KEY_CUR_LINE, curLine != null ? curLine : "")
                    .putString(KEY_NEXT_LINE, nextLine != null ? nextLine : "")
                    .putString(KEY_NEXT2_LINE, next2Line != null ? next2Line : "")
                    .putInt(KEY_ACTIVE_START, Math.max(0, activeStart))
                    .putInt(KEY_ACTIVE_END, Math.max(0, activeEnd))
                    .apply();
            refreshWidgets(ctx);
        } catch (Exception ignored) {}
    }

    private static void refreshWidgets(Context ctx) {
        try {
            SharedPreferences prefs = ctx.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String title = prefs.getString(KEY_TITLE, "Trình Phát TNhạc");
            String artist = prefs.getString(KEY_ARTIST, "Đan len cute");
            boolean playing = prefs.getBoolean(KEY_PLAYING, false)
                    && (OfflineMusicPlugin.isPluginAlive() || MusicPlaybackService.isRunning());
            String prev = prefs.getString(KEY_PREV_LINE, "");
            String cur = prefs.getString(KEY_CUR_LINE, "Chạm để mở trình phát và xem lời");
            String next = prefs.getString(KEY_NEXT_LINE, "");
            String next2 = prefs.getString(KEY_NEXT2_LINE, "");
            int activeStart = prefs.getInt(KEY_ACTIVE_START, 0);
            int activeEnd = prefs.getInt(KEY_ACTIVE_END, 0);

            AppWidgetManager awm = AppWidgetManager.getInstance(ctx.getApplicationContext());
            ComponentName cn = new ComponentName(ctx.getApplicationContext(), TnhacLyricsWidgetProvider.class);
            int[] ids = awm.getAppWidgetIds(cn);
            if (ids != null && ids.length > 0) {
                for (int appWidgetId : ids) {
                    updateSingleWidget(
                            ctx.getApplicationContext(),
                            awm,
                            appWidgetId,
                            title,
                            artist,
                            playing,
                            prev,
                            cur,
                            next,
                            next2,
                            activeStart,
                            activeEnd
                    );
                }
            }
        } catch (Exception ignored) {}
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        SharedPreferences prefs = context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String title = prefs.getString(KEY_TITLE, "Trình Phát TNhạc");
        String artist = prefs.getString(KEY_ARTIST, "Đan len cute");
        boolean playing = prefs.getBoolean(KEY_PLAYING, false)
                && (OfflineMusicPlugin.isPluginAlive() || MusicPlaybackService.isRunning());
        String prev = prefs.getString(KEY_PREV_LINE, "");
        String cur = prefs.getString(KEY_CUR_LINE, "Chạm để mở trình phát và xem lời");
        String next = prefs.getString(KEY_NEXT_LINE, "");
        String next2 = prefs.getString(KEY_NEXT2_LINE, "");
        int activeStart = prefs.getInt(KEY_ACTIVE_START, 0);
        int activeEnd = prefs.getInt(KEY_ACTIVE_END, 0);
        for (int appWidgetId : appWidgetIds) {
            updateSingleWidget(
                    context, appWidgetManager, appWidgetId, title, artist, playing, prev, cur, next, next2, activeStart, activeEnd
            );
        }
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager appWidgetManager, int appWidgetId, Bundle newOptions) {
        super.onAppWidgetOptionsChanged(context, appWidgetManager, appWidgetId, newOptions);
        SharedPreferences prefs = context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String title = prefs.getString(KEY_TITLE, "Trình Phát TNhạc");
        String artist = prefs.getString(KEY_ARTIST, "Đan len cute");
        boolean playing = prefs.getBoolean(KEY_PLAYING, false)
                && (OfflineMusicPlugin.isPluginAlive() || MusicPlaybackService.isRunning());
        String prev = prefs.getString(KEY_PREV_LINE, "");
        String cur = prefs.getString(KEY_CUR_LINE, "Chạm để mở trình phát và xem lời");
        String next = prefs.getString(KEY_NEXT_LINE, "");
        String next2 = prefs.getString(KEY_NEXT2_LINE, "");
        int activeStart = prefs.getInt(KEY_ACTIVE_START, 0);
        int activeEnd = prefs.getInt(KEY_ACTIVE_END, 0);
        updateSingleWidget(
                context, appWidgetManager, appWidgetId, title, artist, playing, prev, cur, next, next2, activeStart, activeEnd
        );
    }

    private static void updateSingleWidget(
            Context context,
            AppWidgetManager appWidgetManager,
            int appWidgetId,
            String title,
            String artist,
            boolean playing,
            String prevLine,
            String curLine,
            String nextLine,
            String next2Line,
            int activeStart,
            int activeEnd
    ) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_tnhac_lyrics);
        String headerLabel = (title != null && !title.isEmpty() ? title : "Trình Phát TNhạc")
                + (artist != null && !artist.isEmpty() ? " · " + artist : "");
        views.setTextViewText(R.id.widget_lyrics_title, headerLabel);
        views.setImageViewResource(
                R.id.widget_lyrics_btn_play,
                playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play
        );

        String safeCur = (curLine != null && !curLine.trim().isEmpty())
                ? curLine.trim()
                : "Chưa có lời bài hát";
        String safePrev = prevLine != null ? prevLine.trim() : "";
        String safeNext = nextLine != null ? nextLine.trim() : "";
        String safeNext2 = next2Line != null ? next2Line.trim() : "";

        views.setTextViewText(R.id.widget_lyric_prev, safePrev);
        if (playing && activeEnd > 0 && !safeCur.isEmpty()) {
            int safeEnd = Math.max(0, Math.min(safeCur.length(), activeEnd));
            int safeStart = Math.max(0, Math.min(safeEnd, activeStart));
            SpannableStringBuilder ssb = new SpannableStringBuilder(safeCur);
            if (safeStart > 0) {
                ssb.setSpan(new ForegroundColorSpan(0xFF0284C7), 0, safeStart, Spannable.SPAN_EXCLUSIVE_EXCLUSIVE);
                ssb.setSpan(new StyleSpan(Typeface.BOLD), 0, safeStart, Spannable.SPAN_EXCLUSIVE_EXCLUSIVE);
            }
            if (safeEnd > safeStart) {
                ssb.setSpan(new ForegroundColorSpan(0xFF0369A1), safeStart, safeEnd, Spannable.SPAN_EXCLUSIVE_EXCLUSIVE);
                ssb.setSpan(new BackgroundColorSpan(0x3838BDF8), safeStart, safeEnd, Spannable.SPAN_EXCLUSIVE_EXCLUSIVE);
                ssb.setSpan(new StyleSpan(Typeface.BOLD), safeStart, safeEnd, Spannable.SPAN_EXCLUSIVE_EXCLUSIVE);
            }
            if (safeEnd < safeCur.length()) {
                ssb.setSpan(new ForegroundColorSpan(0xFF475569), safeEnd, safeCur.length(), Spannable.SPAN_EXCLUSIVE_EXCLUSIVE);
            }
            views.setTextViewText(R.id.widget_lyric_current, ssb);
        } else {
            views.setTextViewText(R.id.widget_lyric_current, safeCur);
        }
        views.setTextViewText(R.id.widget_lyric_next, safeNext);
        views.setTextViewText(R.id.widget_lyric_next2, safeNext2);

        try {
            Bundle opts = appWidgetManager.getAppWidgetOptions(appWidgetId);
            int minH = opts != null ? opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 130) : 130;
            boolean showHeader = minH <= 0 || minH >= 78;
            boolean showPrev = !safePrev.isEmpty() && (minH <= 0 || minH >= 122);
            boolean showNext = !safeNext.isEmpty() && (minH <= 0 || minH >= 96);
            boolean showNext2 = !safeNext2.isEmpty() && minH >= 168;

            views.setViewVisibility(R.id.widget_lyrics_header, showHeader ? View.VISIBLE : View.GONE);
            views.setViewVisibility(R.id.widget_lyric_prev, showPrev ? View.VISIBLE : View.GONE);
            views.setViewVisibility(R.id.widget_lyric_next, showNext ? View.VISIBLE : View.GONE);
            views.setViewVisibility(R.id.widget_lyric_next2, showNext2 ? View.VISIBLE : View.GONE);
        } catch (Exception ignored) {
            views.setViewVisibility(R.id.widget_lyric_prev, safePrev.isEmpty() ? View.GONE : View.VISIBLE);
            views.setViewVisibility(R.id.widget_lyric_next, safeNext.isEmpty() ? View.GONE : View.VISIBLE);
            views.setViewVisibility(R.id.widget_lyric_next2, safeNext2.isEmpty() ? View.GONE : View.VISIBLE);
        }

        Intent launch = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        if (launch == null) {
            launch = new Intent(context, MainActivity.class);
        }
        launch.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent openPi = PendingIntent.getActivity(
                context,
                20,
                launch,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_lyrics_root, openPi);
        views.setOnClickPendingIntent(
                R.id.widget_lyrics_btn_play,
                TnhacKnittedWidgetProvider.buildActionIntent(context, TnhacKnittedWidgetProvider.ACTION_WIDGET_PLAY_PAUSE, 22)
        );

        appWidgetManager.updateAppWidget(appWidgetId, views);
    }
}
`;

const WIDGET_STRINGS_XML = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="widget_player_desc">Widget trình phát kính 3D trong suốt, hiển thị cover hoặc icon app</string>
    <string name="widget_lyrics_desc">Widget lời bài hát đồng bộ kính 3D trong suốt, tự co dãn theo khung</string>
</resources>
`;

const WIDGET_KNITTED_INFO_XML = `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:description="@string/widget_player_desc"
    android:minWidth="210dp"
    android:minHeight="84dp"
    android:minResizeWidth="140dp"
    android:minResizeHeight="64dp"
    android:resizeMode="horizontal|vertical"
    android:updatePeriodMillis="1800000"
    android:initialLayout="@layout/widget_tnhac_knitted"
    android:previewImage="@drawable/widget_knitted_preview"
    android:widgetCategory="home_screen" />
`;

const WIDGET_KNITTED_INFO_V31_XML = `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:description="@string/widget_player_desc"
    android:minWidth="210dp"
    android:minHeight="84dp"
    android:minResizeWidth="140dp"
    android:minResizeHeight="64dp"
    android:targetCellWidth="4"
    android:targetCellHeight="1"
    android:resizeMode="horizontal|vertical"
    android:updatePeriodMillis="1800000"
    android:initialLayout="@layout/widget_tnhac_knitted"
    android:previewLayout="@layout/widget_tnhac_knitted_preview"
    android:previewImage="@drawable/widget_knitted_preview"
    android:widgetCategory="home_screen" />
`;

const WIDGET_LYRICS_INFO_XML = `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:description="@string/widget_lyrics_desc"
    android:minWidth="210dp"
    android:minHeight="110dp"
    android:minResizeWidth="140dp"
    android:minResizeHeight="72dp"
    android:resizeMode="horizontal|vertical"
    android:updatePeriodMillis="1800000"
    android:initialLayout="@layout/widget_tnhac_lyrics"
    android:previewImage="@drawable/widget_lyrics_preview"
    android:widgetCategory="home_screen" />
`;

const WIDGET_LYRICS_INFO_V31_XML = `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:description="@string/widget_lyrics_desc"
    android:minWidth="210dp"
    android:minHeight="110dp"
    android:minResizeWidth="140dp"
    android:minResizeHeight="72dp"
    android:targetCellWidth="4"
    android:targetCellHeight="2"
    android:resizeMode="horizontal|vertical"
    android:updatePeriodMillis="1800000"
    android:initialLayout="@layout/widget_tnhac_lyrics"
    android:previewLayout="@layout/widget_tnhac_lyrics_preview"
    android:previewImage="@drawable/widget_lyrics_preview"
    android:widgetCategory="home_screen" />
`;

const WIDGET_KNITTED_CARD_BG_XML = `<?xml version="1.0" encoding="utf-8"?>
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
    <!-- 3D bottom-right glass depth bevel ring (transparent interior) -->
    <item android:left="2dp" android:top="2dp">
        <shape android:shape="rectangle">
            <solid android:color="#00000000" />
            <corners android:radius="24dp" />
            <stroke android:width="2dp" android:color="#52334155" />
        </shape>
    </item>
    <!-- 3D top-left specular glass bevel ring (transparent interior) -->
    <item android:right="1.5dp" android:bottom="1.5dp">
        <shape android:shape="rectangle">
            <solid android:color="#00000000" />
            <corners android:radius="24dp" />
            <stroke android:width="1.5dp" android:color="#E6FFFFFF" />
        </shape>
    </item>
    <!-- Transparent 3D frosted glass core so launcher wallpaper shines through -->
    <item android:left="1.5dp" android:top="1.5dp" android:right="1.5dp" android:bottom="2dp">
        <shape android:shape="rectangle">
            <gradient
                android:angle="315"
                android:startColor="#48FFFFFF"
                android:centerColor="#24FFFFFF"
                android:endColor="#1AE2E8F0" />
            <corners android:radius="22.5dp" />
            <stroke android:width="1dp" android:color="#A6FFFFFF" />
        </shape>
    </item>
</layer-list>
`;

const WIDGET_KNITTED_STITCH_BG_XML = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <gradient
        android:angle="315"
        android:startColor="#24FFFFFF"
        android:endColor="#0DFFFFFF" />
    <corners android:radius="18dp" />
    <stroke android:width="1dp" android:color="#73FFFFFF" />
</shape>
`;

const WIDGET_KNITTED_COVER_BG_XML = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="#52FFFFFF" />
    <corners android:radius="14dp" />
    <stroke android:width="1.2dp" android:color="#CCFFFFFF" />
</shape>
`;

const WIDGET_KNITTED_BTN_BG_XML = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="oval">
    <solid android:color="#78FFFFFF" />
    <stroke android:width="1dp" android:color="#D9FFFFFF" />
</shape>
`;

const WIDGET_KNITTED_LAYOUT_XML = `<?xml version="1.0" encoding="utf-8"?>
<FrameLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:id="@+id/widget_root"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:background="@drawable/widget_knitted_card_bg"
    android:padding="5dp">

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="match_parent"
        android:background="@drawable/widget_knitted_stitch_bg"
        android:gravity="center_vertical"
        android:orientation="horizontal"
        android:padding="8dp">

        <ImageView
            android:id="@+id/widget_cover"
            android:layout_width="56dp"
            android:layout_height="56dp"
            android:background="@drawable/widget_knitted_cover_bg"
            android:contentDescription="Trình Phát TNhạc"
            android:padding="2.5dp"
            android:scaleType="centerCrop"
            android:src="@drawable/widget_knitted_default_icon" />

        <LinearLayout
            android:layout_width="0dp"
            android:layout_height="wrap_content"
            android:layout_weight="1"
            android:orientation="vertical"
            android:paddingStart="10dp"
            android:paddingEnd="2dp">

            <TextView
                android:id="@+id/widget_header"
                android:layout_width="match_parent"
                android:layout_height="wrap_content"
                android:ellipsize="end"
                android:shadowColor="#B3FFFFFF"
                android:shadowDy="1"
                android:shadowRadius="2"
                android:singleLine="true"
                android:text="Trình Phát TNhạc"
                android:textColor="#1E293B"
                android:textSize="10sp"
                android:textStyle="bold" />

            <TextView
                android:id="@+id/widget_title"
                android:layout_width="match_parent"
                android:layout_height="wrap_content"
                android:layout_marginTop="1dp"
                android:ellipsize="end"
                android:shadowColor="#CCFFFFFF"
                android:shadowDy="1"
                android:shadowRadius="2"
                android:singleLine="true"
                android:text="Chưa phát bài hát"
                android:textColor="#0F172A"
                android:textSize="13.5sp"
                android:textStyle="bold" />

            <TextView
                android:id="@+id/widget_artist"
                android:layout_width="match_parent"
                android:layout_height="wrap_content"
                android:ellipsize="end"
                android:shadowColor="#B3FFFFFF"
                android:shadowDy="1"
                android:shadowRadius="2"
                android:singleLine="true"
                android:text="Chạm để mở trình phát"
                android:textColor="#334155"
                android:textSize="11sp" />

            <LinearLayout
                android:layout_width="match_parent"
                android:layout_height="wrap_content"
                android:layout_marginTop="5dp"
                android:gravity="center_vertical"
                android:orientation="horizontal">

                <ImageButton
                    android:id="@+id/widget_btn_prev"
                    android:layout_width="32dp"
                    android:layout_height="32dp"
                    android:background="@drawable/widget_knitted_btn_bg"
                    android:contentDescription="Bài trước"
                    android:padding="6dp"
                    android:scaleType="centerInside"
                    android:src="@android:drawable/ic_media_previous"
                    android:tint="#0F172A" />

                <ImageButton
                    android:id="@+id/widget_btn_play"
                    android:layout_width="36dp"
                    android:layout_height="36dp"
                    android:layout_marginStart="8dp"
                    android:layout_marginEnd="8dp"
                    android:background="@drawable/widget_knitted_btn_bg"
                    android:contentDescription="Phát hoặc tạm dừng"
                    android:padding="6dp"
                    android:scaleType="centerInside"
                    android:src="@android:drawable/ic_media_play"
                    android:tint="#0F172A" />

                <ImageButton
                    android:id="@+id/widget_btn_next"
                    android:layout_width="32dp"
                    android:layout_height="32dp"
                    android:background="@drawable/widget_knitted_btn_bg"
                    android:contentDescription="Bài tiếp theo"
                    android:padding="6dp"
                    android:scaleType="centerInside"
                    android:src="@android:drawable/ic_media_next"
                    android:tint="#0F172A" />
            </LinearLayout>
        </LinearLayout>
    </LinearLayout>
</FrameLayout>
`;

const WIDGET_KNITTED_PREVIEW_LAYOUT_XML = `<?xml version="1.0" encoding="utf-8"?>
<FrameLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:background="@drawable/widget_knitted_card_bg"
    android:padding="5dp">

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="match_parent"
        android:background="@drawable/widget_knitted_stitch_bg"
        android:gravity="center_vertical"
        android:orientation="horizontal"
        android:padding="8dp">

        <ImageView
            android:layout_width="56dp"
            android:layout_height="56dp"
            android:background="@drawable/widget_knitted_cover_bg"
            android:contentDescription="Trình Phát TNhạc"
            android:padding="2.5dp"
            android:scaleType="centerCrop"
            android:src="@drawable/widget_knitted_default_icon" />

        <LinearLayout
            android:layout_width="0dp"
            android:layout_height="wrap_content"
            android:layout_weight="1"
            android:orientation="vertical"
            android:paddingStart="10dp"
            android:paddingEnd="2dp">

            <TextView
                android:layout_width="match_parent"
                android:layout_height="wrap_content"
                android:singleLine="true"
                android:text="Trình Phát TNhạc"
                android:textColor="#1E293B"
                android:textSize="10sp"
                android:textStyle="bold" />

            <TextView
                android:layout_width="match_parent"
                android:layout_height="wrap_content"
                android:layout_marginTop="1dp"
                android:singleLine="true"
                android:text="Bấm Phát để nghe nhạc"
                android:textColor="#0F172A"
                android:textSize="13.5sp"
                android:textStyle="bold" />

            <TextView
                android:layout_width="match_parent"
                android:layout_height="wrap_content"
                android:singleLine="true"
                android:text="Widget kính 3D trong suốt"
                android:textColor="#334155"
                android:textSize="11sp" />

            <LinearLayout
                android:layout_width="match_parent"
                android:layout_height="wrap_content"
                android:layout_marginTop="5dp"
                android:gravity="center_vertical"
                android:orientation="horizontal">

                <ImageView
                    android:layout_width="32dp"
                    android:layout_height="32dp"
                    android:background="@drawable/widget_knitted_btn_bg"
                    android:padding="6dp"
                    android:scaleType="centerInside"
                    android:src="@android:drawable/ic_media_previous"
                    android:tint="#0F172A" />

                <ImageView
                    android:layout_width="36dp"
                    android:layout_height="36dp"
                    android:layout_marginStart="8dp"
                    android:layout_marginEnd="8dp"
                    android:background="@drawable/widget_knitted_btn_bg"
                    android:padding="6dp"
                    android:scaleType="centerInside"
                    android:src="@android:drawable/ic_media_play"
                    android:tint="#0F172A" />

                <ImageView
                    android:layout_width="32dp"
                    android:layout_height="32dp"
                    android:background="@drawable/widget_knitted_btn_bg"
                    android:padding="6dp"
                    android:scaleType="centerInside"
                    android:src="@android:drawable/ic_media_next"
                    android:tint="#0F172A" />
            </LinearLayout>
        </LinearLayout>
    </LinearLayout>
</FrameLayout>
`;

const WIDGET_LYRICS_LAYOUT_XML = `<?xml version="1.0" encoding="utf-8"?>
<FrameLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:id="@+id/widget_lyrics_root"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:background="@drawable/widget_knitted_card_bg"
    android:padding="5dp">

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="match_parent"
        android:background="@drawable/widget_knitted_stitch_bg"
        android:orientation="vertical"
        android:padding="10dp">

        <LinearLayout
            android:id="@+id/widget_lyrics_header"
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:gravity="center_vertical"
            android:orientation="horizontal"
            android:paddingBottom="4dp">

            <ImageView
                android:layout_width="20dp"
                android:layout_height="20dp"
                android:background="@drawable/widget_knitted_cover_bg"
                android:contentDescription="TNhạc"
                android:padding="1.5dp"
                android:scaleType="centerCrop"
                android:src="@drawable/widget_knitted_default_icon" />

            <TextView
                android:id="@+id/widget_lyrics_title"
                android:layout_width="0dp"
                android:layout_height="wrap_content"
                android:layout_weight="1"
                android:ellipsize="end"
                android:paddingStart="7dp"
                android:paddingEnd="6dp"
                android:shadowColor="#CCFFFFFF"
                android:shadowDy="1"
                android:shadowRadius="2"
                android:singleLine="true"
                android:text="Trình Phát TNhạc · Lời bài hát"
                android:textColor="#1E293B"
                android:textSize="11sp"
                android:textStyle="bold" />

            <ImageButton
                android:id="@+id/widget_lyrics_btn_play"
                android:layout_width="28dp"
                android:layout_height="28dp"
                android:background="@drawable/widget_knitted_btn_bg"
                android:contentDescription="Phát hoặc tạm dừng"
                android:padding="5dp"
                android:scaleType="centerInside"
                android:src="@android:drawable/ic_media_play"
                android:tint="#0F172A" />
        </LinearLayout>

        <LinearLayout
            android:layout_width="match_parent"
            android:layout_height="0dp"
            android:layout_weight="1"
            android:gravity="center_vertical"
            android:orientation="vertical">

            <TextView
                android:id="@+id/widget_lyric_prev"
                android:layout_width="match_parent"
                android:layout_height="wrap_content"
                android:ellipsize="end"
                android:maxLines="1"
                android:shadowColor="#B3FFFFFF"
                android:shadowDy="1"
                android:shadowRadius="2"
                android:text=""
                android:textColor="#475569"
                android:textSize="11.5sp" />

            <TextView
                android:id="@+id/widget_lyric_current"
                android:layout_width="match_parent"
                android:layout_height="wrap_content"
                android:layout_marginTop="2dp"
                android:layout_marginBottom="2dp"
                android:ellipsize="end"
                android:maxLines="2"
                android:shadowColor="#E6FFFFFF"
                android:shadowDy="1"
                android:shadowRadius="3"
                android:text="Chạm để mở trình phát và xem lời"
                android:textColor="#0F172A"
                android:textSize="14sp"
                android:textStyle="bold" />

            <TextView
                android:id="@+id/widget_lyric_next"
                android:layout_width="match_parent"
                android:layout_height="wrap_content"
                android:ellipsize="end"
                android:maxLines="1"
                android:shadowColor="#B3FFFFFF"
                android:shadowDy="1"
                android:shadowRadius="2"
                android:text=""
                android:textColor="#334155"
                android:textSize="12sp" />

            <TextView
                android:id="@+id/widget_lyric_next2"
                android:layout_width="match_parent"
                android:layout_height="wrap_content"
                android:layout_marginTop="2dp"
                android:ellipsize="end"
                android:maxLines="1"
                android:shadowColor="#B3FFFFFF"
                android:shadowDy="1"
                android:shadowRadius="2"
                android:text=""
                android:textColor="#475569"
                android:textSize="11.5sp"
                android:visibility="gone" />
        </LinearLayout>
    </LinearLayout>
</FrameLayout>
`;

const WIDGET_LYRICS_PREVIEW_LAYOUT_XML = `<?xml version="1.0" encoding="utf-8"?>
<FrameLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:background="@drawable/widget_knitted_card_bg"
    android:padding="5dp">

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="match_parent"
        android:background="@drawable/widget_knitted_stitch_bg"
        android:orientation="vertical"
        android:padding="10dp">

        <LinearLayout
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:gravity="center_vertical"
            android:orientation="horizontal"
            android:paddingBottom="4dp">

            <ImageView
                android:layout_width="20dp"
                android:layout_height="20dp"
                android:background="@drawable/widget_knitted_cover_bg"
                android:padding="1.5dp"
                android:scaleType="centerCrop"
                android:src="@drawable/widget_knitted_default_icon" />

            <TextView
                android:layout_width="0dp"
                android:layout_height="wrap_content"
                android:layout_weight="1"
                android:paddingStart="7dp"
                android:paddingEnd="6dp"
                android:singleLine="true"
                android:text="Trình Phát TNhạc · Lời bài hát"
                android:textColor="#1E293B"
                android:textSize="11sp"
                android:textStyle="bold" />

            <ImageView
                android:layout_width="28dp"
                android:layout_height="28dp"
                android:background="@drawable/widget_knitted_btn_bg"
                android:padding="5dp"
                android:scaleType="centerInside"
                android:src="@android:drawable/ic_media_play"
                android:tint="#0F172A" />
        </LinearLayout>

        <LinearLayout
            android:layout_width="match_parent"
            android:layout_height="0dp"
            android:layout_weight="1"
            android:gravity="center_vertical"
            android:orientation="vertical">

            <TextView
                android:layout_width="match_parent"
                android:layout_height="wrap_content"
                android:singleLine="true"
                android:text="♪ Giai điệu ngân vang nhẹ nhàng"
                android:textColor="#475569"
                android:textSize="11.5sp" />

            <TextView
                android:layout_width="match_parent"
                android:layout_height="wrap_content"
                android:layout_marginTop="2dp"
                android:layout_marginBottom="2dp"
                android:singleLine="true"
                android:text="Hiển thị lời bài hát đồng bộ"
                android:textColor="#0F172A"
                android:textSize="14sp"
                android:textStyle="bold" />

            <TextView
                android:layout_width="match_parent"
                android:layout_height="wrap_content"
                android:singleLine="true"
                android:text="Co dãn tự động theo khung widget"
                android:textColor="#334155"
                android:textSize="12sp" />
        </LinearLayout>
    </LinearLayout>
</FrameLayout>
`;

const MAIN_ACTIVITY_JAVA = `package com.tnhac.player;

import android.content.ComponentCallbacks2;
import android.media.AudioManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.KeyEvent;
import android.webkit.WebSettings;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import com.google.android.gms.cast.framework.CastContext;

public class MainActivity extends BridgeActivity {
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(OfflineMusicPlugin.class);
        super.onCreate(savedInstanceState);
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
        try {
            CastContext.getSharedInstance(getApplicationContext());
        } catch (Throwable ignored) {}
        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
            webView.setFocusable(true);
            webView.setFocusableInTouchMode(true);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                webView.setDefaultFocusHighlightEnabled(false);
            }
            WebSettings settings = webView.getSettings();
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
            settings.setMediaPlaybackRequiresUserGesture(false);
        }
    }

    private void trimUiCaches(int level) {
        OfflineMusicPlugin.trimMemoryCaches(getApplicationContext(), level);
        if (this.bridge != null && !OfflineMusicPlugin.isActivelyPlaying()) {
            WebView webView = this.bridge.getWebView();
            if (webView != null) {
                mainHandler.post(() -> {
                    try {
                        if (!OfflineMusicPlugin.isActivelyPlaying()) {
                            webView.clearCache(false);
                        }
                    } catch (Exception ignored) {}
                });
            }
        }
    }

    @Override
    public void onStop() {
        super.onStop();
        trimUiCaches(ComponentCallbacks2.TRIM_MEMORY_UI_HIDDEN);
    }

    @Override
    public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        if (level >= ComponentCallbacks2.TRIM_MEMORY_UI_HIDDEN) {
            trimUiCaches(level);
        }
    }

    @Override
    public void onDestroy() {
        mainHandler.removeCallbacksAndMessages(null);
        super.onDestroy();
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        int keyCode = event.getKeyCode();
        if (keyCode == KeyEvent.KEYCODE_VOLUME_UP
                || keyCode == KeyEvent.KEYCODE_VOLUME_DOWN
                || keyCode == KeyEvent.KEYCODE_VOLUME_MUTE) {
            mainHandler.postDelayed(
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
    '<uses-permission android:name="android.permission.NEARBY_WIFI_DEVICES" android:usesPermissionFlags="neverForLocation" />',
    '<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />',
    '<uses-permission android:name="android.permission.BLUETOOTH" android:maxSdkVersion="30" />',
    '<uses-permission android:name="android.permission.WAKE_LOCK" />',
    '<uses-permission android:name="android.permission.VIBRATE" />',
    '<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_AUDIO" />',
    '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />',
  ];

  // Bỏ quyền thường trú foreground service nếu đã tồn tại từ bản cũ, vẫn giữ POST_NOTIFICATIONS để hiện thanh thông báo
  xml = xml
    .replace(/\s*<uses-permission android:name="android\.permission\.FOREGROUND_SERVICE_MEDIA_PLAYBACK"\s*\/>/g, '')
    .replace(/\s*<uses-permission android:name="android\.permission\.FOREGROUND_SERVICE"\s*\/>/g, '')
    .replace(/\s*<service[\s\S]*?android:name="\.MusicPlaybackService"[\s\S]*?\/>/g, '');

  for (const perm of requiredPermissions) {
    const nameMatch = perm.match(/android:name="([^"]+)"/);
    if (nameMatch && !xml.includes(nameMatch[1])) {
      xml = xml.replace('<application', `    ${perm}\n\n    <application`);
    }
  }

  const requiredFeatures = [
    '<uses-feature android:name="android.hardware.touchscreen" android:required="false" />',
    '<uses-feature android:name="android.software.leanback" android:required="false" />',
  ];

  for (const feat of requiredFeatures) {
    const nameMatch = feat.match(/android:name="([^"]+)"/);
    if (nameMatch && !xml.includes(nameMatch[1])) {
      xml = xml.replace('<application', `    ${feat}\n\n    <application`);
    }
  }

  if (!xml.includes('android:banner=')) {
    xml = xml.replace('<application', '<application\n        android:banner="@mipmap/ic_launcher"');
  }

  if (!xml.includes('android.intent.category.LEANBACK_LAUNCHER')) {
    xml = xml.replace(
      '<category android:name="android.intent.category.LAUNCHER" />',
      '<category android:name="android.intent.category.LAUNCHER" />\n                <category android:name="android.intent.category.LEANBACK_LAUNCHER" />'
    );
  }

  if (!xml.includes('android:usesCleartextTraffic')) {
    xml = xml.replace('<application', '<application\n        android:usesCleartextTraffic="true"');
  }

  if (!xml.includes('android:networkSecurityConfig')) {
    xml = xml.replace('<application', '<application\n        android:networkSecurityConfig="@xml/network_security_config"');
  }

  if (!xml.includes('OPTIONS_PROVIDER_CLASS_NAME')) {
    xml = xml.replace(
      '</application>',
      `    <meta-data\n            android:name="com.google.android.gms.cast.framework.OPTIONS_PROVIDER_CLASS_NAME"\n            android:value="com.tnhac.player.CastOptionsProvider" />\n    </application>`
    );
  }

  if (!xml.includes('MediaTransferReceiver')) {
    xml = xml.replace(
      '</application>',
      `    <receiver\n            android:name="androidx.mediarouter.media.MediaTransferReceiver"\n            android:exported="true" />\n    </application>`
    );
  }

  if (!xml.includes('TnhacKnittedWidgetProvider')) {
    xml = xml.replace(
      '</application>',
      `    <receiver\n            android:name=".TnhacKnittedWidgetProvider"\n            android:exported="true"\n            android:label="Trình Phát TNhạc · Đan len cute">\n            <intent-filter>\n                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />\n            </intent-filter>\n            <meta-data\n                android:name="android.appwidget.provider"\n                android:resource="@xml/tnhac_knitted_widget_info" />\n        </receiver>\n    </application>`
    );
  }

  if (!xml.includes('TnhacLyricsWidgetProvider')) {
    xml = xml.replace(
      '</application>',
      `    <receiver\n            android:name=".TnhacLyricsWidgetProvider"\n            android:exported="true"\n            android:label="Trình Phát TNhạc · Lời bài hát">\n            <intent-filter>\n                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />\n            </intent-filter>\n            <meta-data\n                android:name="android.appwidget.provider"\n                android:resource="@xml/tnhac_lyrics_widget_info" />\n        </receiver>\n    </application>`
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
  fs.writeFileSync(path.join(javaPackagePath, 'CastOptionsProvider.java'), CAST_OPTIONS_PROVIDER_JAVA, 'utf8');
  fs.writeFileSync(path.join(javaPackagePath, 'MusicPlaybackService.java'), MUSIC_PLAYBACK_SERVICE_JAVA, 'utf8');
  fs.writeFileSync(path.join(javaPackagePath, 'TnhacKnittedWidgetProvider.java'), TNHAC_KNITTED_WIDGET_PROVIDER_JAVA, 'utf8');
  fs.writeFileSync(path.join(javaPackagePath, 'TnhacLyricsWidgetProvider.java'), TNHAC_LYRICS_WIDGET_PROVIDER_JAVA, 'utf8');
  fs.writeFileSync(path.join(javaPackagePath, 'MainActivity.java'), MAIN_ACTIVITY_JAVA, 'utf8');

  const resDir = path.join(androidDir, 'app', 'src', 'main', 'res');
  const xmlResDir = path.join(resDir, 'xml');
  const xmlV31ResDir = path.join(resDir, 'xml-v31');
  const valuesResDir = path.join(resDir, 'values');
  const layoutResDir = path.join(resDir, 'layout');
  const drawableResDir = path.join(resDir, 'drawable');
  const drawableNodpiDir = path.join(resDir, 'drawable-nodpi');
  fs.mkdirSync(xmlResDir, { recursive: true });
  fs.mkdirSync(xmlV31ResDir, { recursive: true });
  fs.mkdirSync(valuesResDir, { recursive: true });
  fs.mkdirSync(layoutResDir, { recursive: true });
  fs.mkdirSync(drawableResDir, { recursive: true });
  fs.mkdirSync(drawableNodpiDir, { recursive: true });

  fs.writeFileSync(path.join(valuesResDir, 'tnhac_widget_strings.xml'), WIDGET_STRINGS_XML, 'utf8');
  fs.writeFileSync(path.join(xmlResDir, 'network_security_config.xml'), NETWORK_SECURITY_CONFIG_XML, 'utf8');
  fs.writeFileSync(path.join(xmlResDir, 'tnhac_knitted_widget_info.xml'), WIDGET_KNITTED_INFO_XML, 'utf8');
  fs.writeFileSync(path.join(xmlV31ResDir, 'tnhac_knitted_widget_info.xml'), WIDGET_KNITTED_INFO_V31_XML, 'utf8');
  fs.writeFileSync(path.join(xmlResDir, 'tnhac_lyrics_widget_info.xml'), WIDGET_LYRICS_INFO_XML, 'utf8');
  fs.writeFileSync(path.join(xmlV31ResDir, 'tnhac_lyrics_widget_info.xml'), WIDGET_LYRICS_INFO_V31_XML, 'utf8');

  fs.writeFileSync(path.join(layoutResDir, 'widget_tnhac_knitted.xml'), WIDGET_KNITTED_LAYOUT_XML, 'utf8');
  fs.writeFileSync(path.join(layoutResDir, 'widget_tnhac_knitted_preview.xml'), WIDGET_KNITTED_PREVIEW_LAYOUT_XML, 'utf8');
  fs.writeFileSync(path.join(layoutResDir, 'widget_tnhac_lyrics.xml'), WIDGET_LYRICS_LAYOUT_XML, 'utf8');
  fs.writeFileSync(path.join(layoutResDir, 'widget_tnhac_lyrics_preview.xml'), WIDGET_LYRICS_PREVIEW_LAYOUT_XML, 'utf8');

  fs.writeFileSync(path.join(drawableResDir, 'widget_knitted_card_bg.xml'), WIDGET_KNITTED_CARD_BG_XML, 'utf8');
  fs.writeFileSync(path.join(drawableResDir, 'widget_knitted_stitch_bg.xml'), WIDGET_KNITTED_STITCH_BG_XML, 'utf8');
  fs.writeFileSync(path.join(drawableResDir, 'widget_knitted_cover_bg.xml'), WIDGET_KNITTED_COVER_BG_XML, 'utf8');
  fs.writeFileSync(path.join(drawableResDir, 'widget_knitted_btn_bg.xml'), WIDGET_KNITTED_BTN_BG_XML, 'utf8');

  const widgetDefaultIconSrc = path.join(rootDir, 'public', 'app-icon.png');
  if (fs.existsSync(widgetDefaultIconSrc)) {
    fs.copyFileSync(widgetDefaultIconSrc, path.join(drawableNodpiDir, 'widget_knitted_default_icon.png'));
  }
  const widgetKnittedPreviewSrc = path.join(rootDir, 'public', 'android-icons', 'widget_knitted_preview.png');
  if (fs.existsSync(widgetKnittedPreviewSrc)) {
    fs.copyFileSync(widgetKnittedPreviewSrc, path.join(drawableNodpiDir, 'widget_knitted_preview.png'));
  }
  const widgetLyricsPreviewSrc = path.join(rootDir, 'public', 'android-icons', 'widget_lyrics_preview.png');
  if (fs.existsSync(widgetLyricsPreviewSrc)) {
    fs.copyFileSync(widgetLyricsPreviewSrc, path.join(drawableNodpiDir, 'widget_lyrics_preview.png'));
  }

  const manifestPath = path.join(androidDir, 'app', 'src', 'main', 'AndroidManifest.xml');
  patchAndroidManifest(manifestPath);

  const installKnittedAppIcons = () => {
    const srcIconsDir = path.join(rootDir, 'public', 'android-icons');
    if (!fs.existsSync(srcIconsDir)) return;
    const densities = ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'];
    for (const d of densities) {
      const dstDir = path.join(resDir, `mipmap-${d}`);
      fs.mkdirSync(dstDir, { recursive: true });
      const copies = [
        [`ic_launcher_${d}.png`, 'ic_launcher.png'],
        [`ic_launcher_round_${d}.png`, 'ic_launcher_round.png'],
        [`ic_launcher_foreground_${d}.png`, 'ic_launcher_foreground.png'],
      ];
      for (const [srcName, dstName] of copies) {
        const srcFile = path.join(srcIconsDir, srcName);
        if (fs.existsSync(srcFile)) {
          fs.copyFileSync(srcFile, path.join(dstDir, dstName));
        }
      }
      // Remove any Capacitor default webp/xml launcher icons that could shadow our PNGs
      for (const stale of ['ic_launcher.webp', 'ic_launcher_round.webp', 'ic_launcher_foreground.webp']) {
        const stalePath = path.join(dstDir, stale);
        if (fs.existsSync(stalePath)) fs.unlinkSync(stalePath);
      }
    }

    for (const drawableSub of ['drawable', 'drawable-v24']) {
      for (const vecFile of ['ic_launcher_foreground.xml', 'ic_launcher_background.xml']) {
        const p = path.join(resDir, drawableSub, vecFile);
        if (fs.existsSync(p)) fs.unlinkSync(p);
      }
    }

    const valuesDir = path.join(resDir, 'values');
    fs.mkdirSync(valuesDir, { recursive: true });
    fs.writeFileSync(
      path.join(valuesDir, 'ic_launcher_background.xml'),
      `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#F5EFE2</color>\n</resources>\n`,
      'utf8'
    );

    const anydpiDir = path.join(resDir, 'mipmap-anydpi-v26');
    fs.mkdirSync(anydpiDir, { recursive: true });
    const adaptiveXml = `<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    <background android:drawable="@color/ic_launcher_background" />\n    <foreground android:drawable="@mipmap/ic_launcher_foreground" />\n</adaptive-icon>\n`;
    fs.writeFileSync(path.join(anydpiDir, 'ic_launcher.xml'), adaptiveXml, 'utf8');
    fs.writeFileSync(path.join(anydpiDir, 'ic_launcher_round.xml'), adaptiveXml, 'utf8');
  };

  installKnittedAppIcons();

  const appBuildGradlePath = path.join(androidDir, 'app', 'build.gradle');
  if (fs.existsSync(appBuildGradlePath)) {
    let gradle = fs.readFileSync(appBuildGradlePath, 'utf8');
    const depsToAdd = [
      'implementation "androidx.documentfile:documentfile:1.0.1"',
      'implementation "org.nanohttpd:nanohttpd:2.3.1"',
      'implementation "com.google.android.gms:play-services-cast-framework:22.0.0"',
      'implementation "androidx.mediarouter:mediarouter:1.8.1"',
    ];
    for (const dep of depsToAdd) {
      const artifactKey = dep.split('"')[1]?.split(':').slice(0, 2).join(':');
      if (artifactKey && !gradle.includes(artifactKey)) {
        gradle = gradle.replace('dependencies {', `dependencies {\n    ${dep}`);
      }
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

    // Enable R8/ProGuard code & resource shrinking on release builds
    gradle = gradle.replace(/\bminifyEnabled\s+false\b/g, 'minifyEnabled true');
    if (!/\bminifyEnabled\s+true\b/.test(gradle)) {
      gradle = gradle.replace(
        /buildTypes\s*\{\s*release\s*\{/,
        `buildTypes {\n        release {\n            minifyEnabled true`
      );
    }
    if (!gradle.includes('shrinkResources')) {
      gradle = gradle.replace(
        /\bminifyEnabled\s+true\b/,
        'minifyEnabled true\n            shrinkResources true'
      );
    } else {
      gradle = gradle.replace(/\bshrinkResources\s+false\b/g, 'shrinkResources true');
    }
    gradle = gradle.replace(/proguard-android\.txt/g, 'proguard-android-optimize.txt');

    fs.writeFileSync(appBuildGradlePath, gradle, 'utf8');
  }

  const proguardPath = path.join(androidDir, 'app', 'proguard-rules.pro');
  if (fs.existsSync(proguardPath)) {
    let proguard = fs.readFileSync(proguardPath, 'utf8');
    const keepRules = [
      '-keep class com.tnhac.player.** { *; }',
      '-keep class com.tnhac.player.CastOptionsProvider { *; }',
      '-keep class com.getcapacitor.** { *; }',
      '-keepclassmembers class * extends com.getcapacitor.Plugin { @com.getcapacitor.PluginMethod <methods>; @com.getcapacitor.annotation.PermissionCallback <methods>; @com.getcapacitor.annotation.ActivityCallback <methods>; }',
      '-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }',
      '-keep class fi.iki.elonen.** { *; }',
      '-dontwarn fi.iki.elonen.**',
      '-keep class com.google.android.gms.cast.** { *; }',
      '-keep class androidx.mediarouter.** { *; }',
      '-dontwarn com.google.errorprone.annotations.**',
      '-dontwarn javax.annotation.**',
    ];
    for (const rule of keepRules) {
      if (!proguard.includes(rule)) {
        proguard += `\n${rule}`;
      }
    }
    proguard += '\n';
    fs.writeFileSync(proguardPath, proguard, 'utf8');
  }

  const gcsMirrorLine = 'maven { url = "https://maven-central.storage-download.googleapis.com/maven2/" }';
  const patchGradleMirrors = (filePath) => {
    if (!fs.existsSync(filePath)) return;
    let content = fs.readFileSync(filePath, 'utf8');
    if (content.includes('maven-central.storage-download.googleapis.com') || !content.includes('mavenCentral()')) {
      return;
    }
    content = content.replace(/^([ \t]*)mavenCentral\(\)/gm, `$1${gcsMirrorLine}\n$1mavenCentral()`);
    fs.writeFileSync(filePath, content, 'utf8');
  };

  patchGradleMirrors(path.join(androidDir, 'build.gradle'));
  patchGradleMirrors(path.join(androidDir, 'settings.gradle'));
  patchGradleMirrors(path.join(androidDir, 'capacitor-cordova-android-plugins', 'build.gradle'));
  patchGradleMirrors(path.join(rootDir, 'node_modules', '@capacitor', 'android', 'capacitor', 'build.gradle'));

  console.log('[prepare-android] Android project prepared successfully.');
}

main();
