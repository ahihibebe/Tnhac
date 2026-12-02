import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const androidDir = path.join(rootDir, 'android');
const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));

function run(cmd) {
  console.log(`> ${cmd}`);
  execSync(cmd, { stdio: 'inherit', cwd: rootDir });
}

if (!fs.existsSync(androidDir)) {
  run('npx cap add android');
}

run('npx cap sync android');

// Ensure AndroidManifest.xml has required permissions for background playback, Cast, and local music scanning
const manifestPath = path.join(androidDir, 'app', 'src', 'main', 'AndroidManifest.xml');
if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, 'utf8');
  const requiredPermissions = [
    '<uses-permission android:name="android.permission.INTERNET" />',
    '<uses-permission android:name="android.permission.ACCESS_WIFI_STATE" />',
    '<uses-permission android:name="android.permission.CHANGE_WIFI_MULTICAST_STATE" />',
    '<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />',
    '<uses-permission android:name="android.permission.WAKE_LOCK" />',
    '<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />',
    '<uses-permission android:name="android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_AUDIO" />',
    '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />',
  ];

  const missing = requiredPermissions.filter((perm) => {
    const nameMatch = /android:name="([^"]+)"/.exec(perm);
    return nameMatch && !manifest.includes(nameMatch[1]);
  });

  if (missing.length > 0) {
    manifest = manifest.replace(
      '<application',
      `    ${missing.join('\n    ')}\n\n    <application`
    );
  }

  if (!manifest.includes('android:usesCleartextTraffic')) {
    manifest = manifest.replace(
      '<application',
      '<application\n        android:usesCleartextTraffic="true"'
    );
  }

  if (!manifest.includes('android:requestLegacyExternalStorage')) {
    manifest = manifest.replace(
      '<application',
      '<application\n        android:requestLegacyExternalStorage="true"'
    );
  }

  fs.writeFileSync(manifestPath, manifest, 'utf8');
}

// Install native OfflineMusic Capacitor plugin & enable automatic media playback in MainActivity
const javaPkgDir = path.join(androidDir, 'app', 'src', 'main', 'java', 'com', 'tnhac', 'player');
fs.mkdirSync(javaPkgDir, { recursive: true });

const offlineMusicPluginJava = `package com.tnhac.player;

import android.Manifest;
import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.Intent;
import android.content.res.AssetFileDescriptor;
import android.content.Context;
import android.database.Cursor;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Environment;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.provider.Settings;
import androidx.activity.result.ActivityResult;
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
import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.channels.FileChannel;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@CapacitorPlugin(
    name = "OfflineMusic",
    permissions = {
        @Permission(strings = { Manifest.permission.READ_MEDIA_AUDIO }, alias = "audioMedia"),
        @Permission(strings = { Manifest.permission.READ_EXTERNAL_STORAGE }, alias = "legacyStorage")
    }
)
public class OfflineMusicPlugin extends Plugin {

    private static final Set<String> AUDIO_EXTS = new HashSet<>(
        Arrays.asList("mp3", "flac", "wav", "ogg", "m4a", "aac", "webm", "opus")
    );

    private static final Set<String> IGNORED_DIRS = new HashSet<>(
        Arrays.asList("android", ".thumbnails", ".trash", ".git")
    );

    private ServerSocket serverSocket;
    private int serverPort = 0;
    private final String serverToken = UUID.randomUUID().toString().replace("-", "");
    private final ExecutorService executor = Executors.newCachedThreadPool();
    private volatile boolean serverRunning = false;

    @Override
    public void load() {
        super.load();
        ensureLocalServerStarted();
    }

    @Override
    protected void handleOnDestroy() {
        serverRunning = false;
        if (serverSocket != null) {
            try {
                serverSocket.close();
            } catch (IOException ignored) {}
        }
        executor.shutdownNow();
        super.handleOnDestroy();
    }

    private synchronized void ensureLocalServerStarted() {
        if (serverRunning && serverPort > 0 && serverSocket != null && !serverSocket.isClosed()) {
            return;
        }
        try {
            serverSocket = new ServerSocket(0, 50, InetAddress.getByName("0.0.0.0"));
            serverPort = serverSocket.getLocalPort();
            serverRunning = true;
            Thread acceptThread = new Thread(() -> {
                while (serverRunning && serverSocket != null && !serverSocket.isClosed()) {
                    try {
                        Socket client = serverSocket.accept();
                        executor.execute(() -> handleHttpClient(client));
                    } catch (IOException ignored) {
                        if (!serverRunning) break;
                    }
                }
            }, "TNhac-LocalAudioProxy");
            acceptThread.setDaemon(true);
            acceptThread.start();
        } catch (IOException ignored) {
            serverRunning = false;
            serverPort = 0;
        }
    }

    private String getLocalWifiIpv4() {
        try {
            for (NetworkInterface nif : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (nif.isLoopback() || !nif.isUp()) continue;
                for (InetAddress addr : Collections.list(nif.getInetAddresses())) {
                    if (addr instanceof Inet4Address && !addr.isLoopbackAddress() && addr.isSiteLocalAddress()) {
                        return addr.getHostAddress();
                    }
                }
            }
        } catch (Exception ignored) {}
        return "";
    }

    private String getNativeDeviceName() {
        try {
            String globalName = Settings.Global.getString(getContext().getContentResolver(), "device_name");
            if (globalName != null && !globalName.trim().isEmpty()) {
                return globalName.trim();
            }
        } catch (Exception ignored) {}
        try {
            String btName = Settings.Secure.getString(getContext().getContentResolver(), "bluetooth_name");
            if (btName != null && !btName.trim().isEmpty()) {
                return btName.trim();
            }
        } catch (Exception ignored) {}
        String manufacturer = Build.MANUFACTURER != null ? Build.MANUFACTURER.trim() : "";
        String model = Build.MODEL != null ? Build.MODEL.trim() : "";
        if (!model.isEmpty()) {
            if (!manufacturer.isEmpty() && !model.toLowerCase(Locale.ROOT).startsWith(manufacturer.toLowerCase(Locale.ROOT))) {
                String capMaker = manufacturer.substring(0, 1).toUpperCase(Locale.ROOT) + manufacturer.substring(1);
                return capMaker + " " + model;
            }
            return model;
        }
        return "Android";
    }

    @PluginMethod
    public void getServerInfo(PluginCall call) {
        ensureLocalServerStarted();
        String lanIp = getLocalWifiIpv4();
        JSObject ret = new JSObject();
        ret.put("port", serverPort);
        ret.put("token", serverToken);
        ret.put("baseUrl", serverPort > 0 ? "http://127.0.0.1:" + serverPort : "");
        ret.put("lanIp", lanIp);
        ret.put("lanBaseUrl", (serverPort > 0 && !lanIp.isEmpty()) ? ("http://" + lanIp + ":" + serverPort) : "");
        ret.put("deviceName", getNativeDeviceName());
        call.resolve(ret);
    }

    @PluginMethod
    public void openCastSettings(PluginCall call) {
        try {
            Intent castIntent = new Intent(Settings.ACTION_CAST_SETTINGS);
            castIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(castIntent);
            call.resolve(new JSObject().put("opened", true));
            return;
        } catch (Exception ignored) {}
        try {
            Intent wifiDisplay = new Intent("android.settings.WIFI_DISPLAY_SETTINGS");
            wifiDisplay.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(wifiDisplay);
            call.resolve(new JSObject().put("opened", true));
            return;
        } catch (Exception ignored) {}
        try {
            Intent settingsIntent = new Intent(Settings.ACTION_SETTINGS);
            settingsIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(settingsIntent);
            call.resolve(new JSObject().put("opened", true));
            return;
        } catch (Exception e) {
            call.reject("Không thể mở cài đặt truyền màn hình trên thiết bị.");
        }
    }

    @PluginMethod
    public void pickAndScanFolder(PluginCall call) {
        ensureLocalServerStarted();
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        startActivityForResult(call, intent, "folderPickerCallback");
    }

    @ActivityCallback
    private void folderPickerCallback(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            call.reject("CANCELLED");
            return;
        }
        Uri treeUri = result.getData().getData();
        try {
            getContext().getContentResolver().takePersistableUriPermission(
                treeUri,
                Intent.FLAG_GRANT_READ_URI_PERMISSION
            );
        } catch (Exception ignored) {}

        new Thread(() -> {
            try {
                JSObject scanResult = scanDocumentTreeUri(treeUri);
                call.resolve(scanResult);
            } catch (Exception e) {
                call.reject("Lỗi khi quét thư mục đã chọn: " + e.getMessage());
            }
        }).start();
    }

    private void emitScanProgressBatch(JSArray pendingBatch, int totalFound) {
        if (pendingBatch == null || pendingBatch.length() == 0) return;
        try {
            JSObject payload = new JSObject();
            payload.put("tracks", pendingBatch);
            payload.put("totalFound", totalFound);
            payload.put("port", serverPort);
            payload.put("token", serverToken);
            notifyListeners("scanProgress", payload);
        } catch (Exception ignored) {}
    }

    private void pushScannedTrack(JSObject item, JSArray tracksArray, JSArray[] batchHolder) {
        tracksArray.put(item);
        if (batchHolder != null && batchHolder.length > 0) {
            batchHolder[0].put(item);
            if (batchHolder[0].length() >= 12) {
                emitScanProgressBatch(batchHolder[0], tracksArray.length());
                batchHolder[0] = new JSArray();
            }
        }
    }

    private JSObject scanDocumentTreeUri(Uri treeUri) {
        ensureLocalServerStarted();
        JSArray tracksArray = new JSArray();
        JSArray[] batchHolder = new JSArray[] { new JSArray() };
        String rootDocId = DocumentsContract.getTreeDocumentId(treeUri);
        String folderLabel = rootDocId;
        int colonIdx = rootDocId.lastIndexOf(':');
        if (colonIdx >= 0 && colonIdx + 1 < rootDocId.length()) {
            folderLabel = rootDocId.substring(colonIdx + 1);
        } else if (rootDocId.endsWith(":")) {
            folderLabel = "Bộ nhớ thiết bị";
        }
        walkDocumentTree(treeUri, rootDocId, folderLabel, 0, tracksArray, batchHolder);
        if (batchHolder[0].length() > 0) {
            emitScanProgressBatch(batchHolder[0], tracksArray.length());
        }
        JSObject result = new JSObject();
        result.put("tracks", tracksArray);
        result.put("totalCount", tracksArray.length());
        result.put("folderName", folderLabel);
        result.put("port", serverPort);
        result.put("token", serverToken);
        return result;
    }

    private void walkDocumentTree(
        Uri treeUri,
        String parentDocId,
        String folderLabel,
        int depth,
        JSArray tracksArray,
        JSArray[] batchHolder
    ) {
        if (depth > 8) return;
        ContentResolver resolver = getContext().getContentResolver();
        Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, parentDocId);
        String[] projection = new String[] {
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_MIME_TYPE,
            DocumentsContract.Document.COLUMN_SIZE,
            DocumentsContract.Document.COLUMN_LAST_MODIFIED
        };

        try (Cursor cursor = resolver.query(childrenUri, projection, null, null, null)) {
            if (cursor == null) return;
            int idCol = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DOCUMENT_ID);
            int nameCol = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME);
            int mimeCol = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_MIME_TYPE);
            int sizeCol = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_SIZE);
            int modCol = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_LAST_MODIFIED);

            while (cursor.moveToNext()) {
                String docId = idCol >= 0 ? cursor.getString(idCol) : null;
                String name = nameCol >= 0 ? cursor.getString(nameCol) : null;
                String mime = mimeCol >= 0 ? cursor.getString(mimeCol) : null;
                if (docId == null || name == null || name.startsWith(".")) continue;

                if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) {
                    if (IGNORED_DIRS.contains(name.toLowerCase(Locale.ROOT))) continue;
                    String nextLabel = folderLabel.isEmpty() ? name : (folderLabel + "/" + name);
                    walkDocumentTree(treeUri, docId, nextLabel, depth + 1, tracksArray, batchHolder);
                } else if (isAudioFileName(name) || (mime != null && mime.startsWith("audio/"))) {
                    long size = sizeCol >= 0 ? cursor.getLong(sizeCol) : 0L;
                    long mod = modCol >= 0 ? cursor.getLong(modCol) : System.currentTimeMillis();
                    Uri docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, docId);
                    String resolvedMime = normalizeAudioMime(mime, name);
                    String streamUrl = buildLocalStreamUrl(null, docUri.toString(), resolvedMime);

                    JSObject item = new JSObject();
                    item.put("id", "offline-saf-" + Math.abs(docId.hashCode()));
                    item.put("fileName", name);
                    item.put("title", "");
                    item.put("artist", "");
                    item.put("album", folderLabel);
                    item.put("folderName", folderLabel);
                    item.put("duration", 0.0);
                    item.put("format", getExtension(name));
                    item.put("fileSize", size);
                    item.put("contentUri", docUri.toString());
                    if (!streamUrl.isEmpty()) {
                        item.put("streamUrl", streamUrl);
                    }
                    item.put("createdAt", mod > 0 ? mod : System.currentTimeMillis());
                    pushScannedTrack(item, tracksArray, batchHolder);
                }
            }
        } catch (Exception ignored) {}
    }

    private void handleHttpClient(Socket client) {
        try {
            client.setSoTimeout(30000);
            BufferedReader reader = new BufferedReader(new InputStreamReader(client.getInputStream(), "UTF-8"));
            OutputStream out = client.getOutputStream();

            String requestLine = reader.readLine();
            if (requestLine == null || requestLine.isEmpty()) {
                client.close();
                return;
            }

            String[] reqParts = requestLine.split(" ");
            String method = reqParts.length >= 1 ? reqParts[0].toUpperCase(Locale.ROOT) : "GET";
            String rawTarget = reqParts.length >= 2 ? reqParts[1] : "/";

            Map<String, String> headers = new HashMap<>();
            String line;
            while ((line = reader.readLine()) != null && !line.isEmpty()) {
                int colon = line.indexOf(':');
                if (colon > 0) {
                    headers.put(
                        line.substring(0, colon).trim().toLowerCase(Locale.ROOT),
                        line.substring(colon + 1).trim()
                    );
                }
            }

            if ("OPTIONS".equals(method)) {
                sendSimpleResponse(out, 204, "No Content", "text/plain", new byte[0]);
                client.close();
                return;
            }

            String path = rawTarget;
            Map<String, String> query = new HashMap<>();
            int qIdx = rawTarget.indexOf('?');
            if (qIdx >= 0) {
                path = rawTarget.substring(0, qIdx);
                String qs = rawTarget.substring(qIdx + 1);
                for (String pair : qs.split("&")) {
                    int eq = pair.indexOf('=');
                    if (eq > 0) {
                        String k = URLDecoder.decode(pair.substring(0, eq), "UTF-8");
                        String v = URLDecoder.decode(pair.substring(eq + 1), "UTF-8");
                        query.put(k, v);
                    }
                }
            }

            if (!serverToken.equals(query.get("token"))) {
                sendSimpleResponse(out, 403, "Forbidden", "text/plain", "Forbidden".getBytes("UTF-8"));
                client.close();
                return;
            }

            boolean isHead = "HEAD".equals(method);
            String rangeHeader = headers.get("range");

            if ("/local".equals(path)) {
                serveLocalMedia(out, query, rangeHeader, isHead);
            } else if ("/b2".equals(path)) {
                serveRemoteB2Media(out, query, rangeHeader, isHead);
            } else {
                sendSimpleResponse(out, 404, "Not Found", "text/plain", "Not Found".getBytes("UTF-8"));
            }

            out.flush();
            client.close();
        } catch (IOException ignored) {
            try {
                client.close();
            } catch (IOException ignored2) {}
        }
    }

    private void sendSimpleResponse(OutputStream out, int code, String reason, String contentType, byte[] body) throws IOException {
        StringBuilder sb = new StringBuilder();
        sb.append("HTTP/1.1 ").append(code).append(" ").append(reason).append("\\r\\n");
        sb.append("Access-Control-Allow-Origin: *\\r\\n");
        sb.append("Access-Control-Allow-Methods: GET, HEAD, OPTIONS\\r\\n");
        sb.append("Access-Control-Allow-Headers: Range, Authorization, Content-Type\\r\\n");
        sb.append("Access-Control-Expose-Headers: Content-Length, Content-Range, Accept-Ranges\\r\\n");
        sb.append("Content-Type: ").append(contentType).append("\\r\\n");
        sb.append("Content-Length: ").append(body.length).append("\\r\\n");
        sb.append("Connection: close\\r\\n\\r\\n");
        out.write(sb.toString().getBytes("UTF-8"));
        if (body.length > 0) {
            out.write(body);
        }
    }

    private void serveLocalMedia(OutputStream out, Map<String, String> query, String rangeHeader, boolean isHead) throws IOException {
        String filePath = query.get("path");
        String contentUriStr = query.get("uri");
        String rawMime = query.get("mime");
        String mimeType = normalizeAudioMime(rawMime, filePath != null ? filePath : contentUriStr);

        if (filePath != null && !filePath.isEmpty()) {
            File file = new File(filePath);
            if (file.exists() && file.canRead() && file.isFile()) {
                long totalLen = file.length();
                serveSeekableFile(out, file, totalLen, mimeType, rangeHeader, isHead);
                return;
            }
        }

        if (contentUriStr != null && !contentUriStr.isEmpty()) {
            Uri uri = Uri.parse(contentUriStr);
            ContentResolver resolver = getContext().getContentResolver();
            try (AssetFileDescriptor afd = resolver.openAssetFileDescriptor(uri, "r")) {
                if (afd != null) {
                    long totalLen = afd.getLength();
                    try (FileInputStream fis = afd.createInputStream()) {
                        if (totalLen < 0) {
                            try {
                                totalLen = fis.getChannel().size();
                            } catch (Exception ignored) {}
                        }
                        if (totalLen > 0) {
                            serveSeekableChannel(out, fis.getChannel(), totalLen, mimeType, rangeHeader, isHead);
                            return;
                        } else {
                            // Unknown total length: stream 200 OK
                            StringBuilder sb = new StringBuilder();
                            sb.append("HTTP/1.1 200 OK\\r\\n");
                            sb.append("Access-Control-Allow-Origin: *\\r\\n");
                            sb.append("Content-Type: ").append(mimeType).append("\\r\\n");
                            sb.append("Connection: close\\r\\n\\r\\n");
                            out.write(sb.toString().getBytes("UTF-8"));
                            if (!isHead) {
                                byte[] buf = new byte[32768];
                                int n;
                                while ((n = fis.read(buf)) != -1) {
                                    out.write(buf, 0, n);
                                }
                            }
                            return;
                        }
                    }
                }
            } catch (Exception ignored) {}
        }

        sendSimpleResponse(out, 404, "Not Found", "text/plain", "Audio not found".getBytes("UTF-8"));
    }

    private long[] parseByteRange(String rangeHeader, long totalLen) {
        if (rangeHeader == null || !rangeHeader.toLowerCase(Locale.ROOT).startsWith("bytes=")) {
            return null;
        }
        String spec = rangeHeader.substring(6).trim();
        int comma = spec.indexOf(',');
        if (comma >= 0) spec = spec.substring(0, comma).trim();
        int dash = spec.indexOf('-');
        if (dash < 0) return null;

        String startStr = spec.substring(0, dash).trim();
        String endStr = spec.substring(dash + 1).trim();

        long start;
        long end;
        try {
            if (startStr.isEmpty()) {
                long suffixLen = Long.parseLong(endStr);
                start = Math.max(0L, totalLen - suffixLen);
                end = totalLen - 1;
            } else {
                start = Long.parseLong(startStr);
                end = endStr.isEmpty() ? totalLen - 1 : Math.min(totalLen - 1, Long.parseLong(endStr));
            }
        } catch (NumberFormatException e) {
            return null;
        }

        if (start < 0 || start >= totalLen || end < start) {
            return new long[] { -1L, -1L };
        }
        return new long[] { start, end };
    }

    private void serveSeekableFile(OutputStream out, File file, long totalLen, String mimeType, String rangeHeader, boolean isHead) throws IOException {
        try (RandomAccessFile raf = new RandomAccessFile(file, "r")) {
            long[] parsed = parseByteRange(rangeHeader, totalLen);
            if (parsed != null && parsed[0] == -1L) {
                String hdr = "HTTP/1.1 416 Range Not Satisfiable\\r\\nAccess-Control-Allow-Origin: *\\r\\nContent-Range: bytes */" + totalLen + "\\r\\nConnection: close\\r\\n\\r\\n";
                out.write(hdr.getBytes("UTF-8"));
                return;
            }

            long start = parsed != null ? parsed[0] : 0L;
            long end = parsed != null ? parsed[1] : (totalLen - 1L);
            long contentLen = Math.max(0L, end - start + 1L);

            StringBuilder sb = new StringBuilder();
            if (parsed != null) {
                sb.append("HTTP/1.1 206 Partial Content\\r\\n");
                sb.append("Content-Range: bytes ").append(start).append("-").append(end).append("/").append(totalLen).append("\\r\\n");
            } else {
                sb.append("HTTP/1.1 200 OK\\r\\n");
            }
            sb.append("Access-Control-Allow-Origin: *\\r\\n");
            sb.append("Access-Control-Expose-Headers: Content-Length, Content-Range, Accept-Ranges\\r\\n");
            sb.append("Accept-Ranges: bytes\\r\\n");
            sb.append("Content-Type: ").append(mimeType).append("\\r\\n");
            sb.append("Content-Length: ").append(contentLen).append("\\r\\n");
            sb.append("Connection: close\\r\\n\\r\\n");
            out.write(sb.toString().getBytes("UTF-8"));

            if (!isHead && contentLen > 0) {
                raf.seek(start);
                byte[] buf = new byte[32768];
                long remaining = contentLen;
                while (remaining > 0) {
                    int toRead = (int) Math.min(buf.length, remaining);
                    int n = raf.read(buf, 0, toRead);
                    if (n == -1) break;
                    out.write(buf, 0, n);
                    remaining -= n;
                }
            }
        }
    }

    private void serveSeekableChannel(OutputStream out, FileChannel channel, long totalLen, String mimeType, String rangeHeader, boolean isHead) throws IOException {
        long[] parsed = parseByteRange(rangeHeader, totalLen);
        if (parsed != null && parsed[0] == -1L) {
            String hdr = "HTTP/1.1 416 Range Not Satisfiable\\r\\nAccess-Control-Allow-Origin: *\\r\\nContent-Range: bytes */" + totalLen + "\\r\\nConnection: close\\r\\n\\r\\n";
            out.write(hdr.getBytes("UTF-8"));
            return;
        }

        long start = parsed != null ? parsed[0] : 0L;
        long end = parsed != null ? parsed[1] : (totalLen - 1L);
        long contentLen = Math.max(0L, end - start + 1L);

        StringBuilder sb = new StringBuilder();
        if (parsed != null) {
            sb.append("HTTP/1.1 206 Partial Content\\r\\n");
            sb.append("Content-Range: bytes ").append(start).append("-").append(end).append("/").append(totalLen).append("\\r\\n");
        } else {
            sb.append("HTTP/1.1 200 OK\\r\\n");
        }
        sb.append("Access-Control-Allow-Origin: *\\r\\n");
        sb.append("Access-Control-Expose-Headers: Content-Length, Content-Range, Accept-Ranges\\r\\n");
        sb.append("Accept-Ranges: bytes\\r\\n");
        sb.append("Content-Type: ").append(mimeType).append("\\r\\n");
        sb.append("Content-Length: ").append(contentLen).append("\\r\\n");
        sb.append("Connection: close\\r\\n\\r\\n");
        out.write(sb.toString().getBytes("UTF-8"));

        if (!isHead && contentLen > 0) {
            channel.position(start);
            java.nio.ByteBuffer bb = java.nio.ByteBuffer.allocate(32768);
            long remaining = contentLen;
            while (remaining > 0) {
                bb.clear();
                if (remaining < bb.capacity()) {
                    bb.limit((int) remaining);
                }
                int n = channel.read(bb);
                if (n <= 0) break;
                out.write(bb.array(), 0, n);
                remaining -= n;
            }
        }
    }

    private void serveRemoteB2Media(OutputStream out, Map<String, String> query, String rangeHeader, boolean isHead) throws IOException {
        String targetUrlStr = query.get("url");
        String authToken = query.get("auth");
        String fallbackMime = query.get("mime");
        if (targetUrlStr == null || targetUrlStr.isEmpty()) {
            sendSimpleResponse(out, 400, "Bad Request", "text/plain", "Missing url".getBytes("UTF-8"));
            return;
        }

        URL url = new URL(targetUrlStr);
        String host = url.getHost() != null ? url.getHost().toLowerCase(Locale.ROOT) : "";
        if (!"https".equalsIgnoreCase(url.getProtocol()) || (!host.endsWith(".backblazeb2.com") && !"backblazeb2.com".equals(host))) {
            sendSimpleResponse(out, 403, "Forbidden", "text/plain", "Host not allowed".getBytes("UTF-8"));
            return;
        }

        HttpURLConnection conn = (HttpURLConnection) url.openConnection();
        conn.setRequestMethod(isHead ? "HEAD" : "GET");
        conn.setConnectTimeout(15000);
        conn.setReadTimeout(30000);
        if (authToken != null && !authToken.isEmpty()) {
            conn.setRequestProperty("Authorization", authToken);
        }
        if (rangeHeader != null && !rangeHeader.isEmpty()) {
            conn.setRequestProperty("Range", rangeHeader);
        }

        int status = conn.getResponseCode();
        String statusMsg = conn.getResponseMessage();
        if (statusMsg == null || statusMsg.isEmpty()) statusMsg = status == 206 ? "Partial Content" : "OK";

        String upstreamMime = conn.getContentType();
        String lowerMime = upstreamMime != null ? upstreamMime.toLowerCase(Locale.ROOT) : "";
        String contentType;
        if (status >= 400 && upstreamMime != null && !upstreamMime.isEmpty()) {
            contentType = upstreamMime;
        } else if (lowerMime.startsWith("audio/")) {
            contentType = upstreamMime;
        } else {
            contentType = (fallbackMime != null && !fallbackMime.isEmpty()) ? fallbackMime : "audio/mpeg";
        }

        String contentLength = conn.getHeaderField("Content-Length");
        String contentRange = conn.getHeaderField("Content-Range");
        String acceptRanges = conn.getHeaderField("Accept-Ranges");

        StringBuilder sb = new StringBuilder();
        sb.append("HTTP/1.1 ").append(status).append(" ").append(statusMsg).append("\\r\\n");
        sb.append("Access-Control-Allow-Origin: *\\r\\n");
        sb.append("Access-Control-Expose-Headers: Content-Length, Content-Range, Accept-Ranges\\r\\n");
        sb.append("Accept-Ranges: ").append(acceptRanges != null ? acceptRanges : "bytes").append("\\r\\n");
        sb.append("Content-Type: ").append(contentType).append("\\r\\n");
        if (contentLength != null) sb.append("Content-Length: ").append(contentLength).append("\\r\\n");
        if (contentRange != null) sb.append("Content-Range: ").append(contentRange).append("\\r\\n");
        sb.append("Connection: close\\r\\n\\r\\n");
        out.write(sb.toString().getBytes("UTF-8"));

        if (!isHead) {
            InputStream stream = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
            if (stream != null) {
                try (InputStream in = stream) {
                    byte[] buf = new byte[32768];
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        out.write(buf, 0, n);
                    }
                }
            }
        }
        conn.disconnect();
    }

    private String normalizeAudioMime(String rawMime, String fileName) {
        if (rawMime != null) {
            String clean = rawMime.split(";")[0].trim().toLowerCase(Locale.ROOT);
            if ("audio/mp3".equals(clean) || "audio/x-mp3".equals(clean) || "audio/x-mpeg".equals(clean) || "audio/mpeg3".equals(clean)) {
                return "audio/mpeg";
            }
            if ("audio/x-wav".equals(clean) || "audio/wave".equals(clean) || "audio/vnd.wave".equals(clean)) {
                return "audio/wav";
            }
            if ("audio/x-m4a".equals(clean) || "audio/m4a".equals(clean) || "audio/mp4a-latm".equals(clean)) {
                return "audio/mp4";
            }
            if ("audio/x-aac".equals(clean)) {
                return "audio/aac";
            }
            if ("audio/x-flac".equals(clean)) {
                return "audio/flac";
            }
            if ("audio/vorbis".equals(clean) || "audio/opus".equals(clean)) {
                return "audio/ogg";
            }
            if (clean.startsWith("audio/") || clean.startsWith("image/")) {
                return clean;
            }
        }
        return guessAudioMime(fileName);
    }

    private String guessAudioMime(String fileName) {
        if (fileName == null) return "audio/mpeg";
        String lower = fileName.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".mp3")) return "audio/mpeg";
        if (lower.endsWith(".flac")) return "audio/flac";
        if (lower.endsWith(".wav")) return "audio/wav";
        if (lower.endsWith(".ogg") || lower.endsWith(".opus")) return "audio/ogg";
        if (lower.endsWith(".m4a")) return "audio/mp4";
        if (lower.endsWith(".aac")) return "audio/aac";
        if (lower.endsWith(".webm")) return "audio/webm";
        return "audio/mpeg";
    }

    private String getRequiredAlias() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return "audioMedia";
        }
        return "legacyStorage";
    }

    @PluginMethod
    public void scanAllAudio(PluginCall call) {
        ensureLocalServerStarted();
        String alias = getRequiredAlias();
        if (getPermissionState(alias) != PermissionState.GRANTED) {
            requestPermissionForAlias(alias, call, "audioPermissionsCallback");
            return;
        }
        runScanInBackground(call);
    }

    @PermissionCallback
    private void audioPermissionsCallback(PluginCall call) {
        String alias = getRequiredAlias();
        if (getPermissionState(alias) != PermissionState.GRANTED) {
            call.reject("Bạn cần cấp quyền truy cập Âm thanh/Bộ nhớ để quét nhạc trên máy và thư mục Download.");
            return;
        }
        runScanInBackground(call);
    }

    private void runScanInBackground(PluginCall call) {
        new Thread(() -> {
            try {
                JSObject result = performFullAudioScan();
                call.resolve(result);
            } catch (Exception e) {
                call.reject("Lỗi khi quét nhạc trên thiết bị: " + e.getMessage());
            }
        }).start();
    }

    private boolean isAudioFileName(String name) {
        if (name == null) return false;
        int dot = name.lastIndexOf('.');
        if (dot < 0 || dot == name.length() - 1) return false;
        String ext = name.substring(dot + 1).toLowerCase(Locale.ROOT);
        return AUDIO_EXTS.contains(ext);
    }

    private String getExtension(String name) {
        if (name == null) return "AUDIO";
        int dot = name.lastIndexOf('.');
        if (dot < 0 || dot == name.length() - 1) return "AUDIO";
        return name.substring(dot + 1).toUpperCase(Locale.ROOT);
    }

    private String buildLocalStreamUrl(String filePath, String contentUri, String mime) {
        if (serverPort <= 0) return "";
        try {
            StringBuilder sb = new StringBuilder();
            sb.append("http://127.0.0.1:").append(serverPort).append("/local?token=")
                .append(URLEncoder.encode(serverToken, "UTF-8"));
            if (filePath != null && !filePath.isEmpty()) {
                sb.append("&path=").append(URLEncoder.encode(filePath, "UTF-8"));
            }
            if (contentUri != null && !contentUri.isEmpty()) {
                sb.append("&uri=").append(URLEncoder.encode(contentUri, "UTF-8"));
            }
            if (mime != null && !mime.isEmpty()) {
                sb.append("&mime=").append(URLEncoder.encode(mime, "UTF-8"));
            }
            return sb.toString();
        } catch (Exception e) {
            return "";
        }
    }

    private String extractFolderLabel(String fullPath, String relativePath) {
        if (relativePath != null && !relativePath.trim().isEmpty()) {
            String trimmed = relativePath.replaceAll("^/+|/+$", "");
            if (!trimmed.isEmpty()) return trimmed;
        }
        if (fullPath != null) {
            File parent = new File(fullPath).getParentFile();
            if (parent != null) {
                String p = parent.getAbsolutePath();
                int idx = p.indexOf("/0/");
                if (idx >= 0 && idx + 3 < p.length()) {
                    return p.substring(idx + 3);
                }
                return parent.getName();
            }
        }
        return "Bộ nhớ thiết bị";
    }

    private boolean isDownloadPath(String pathOrFolder) {
        if (pathOrFolder == null) return false;
        String lower = pathOrFolder.toLowerCase(Locale.ROOT);
        return lower.contains("/download") || lower.startsWith("download");
    }

    private JSObject performFullAudioScan() {
        ensureLocalServerStarted();
        JSArray tracksArray = new JSArray();
        JSArray[] batchHolder = new JSArray[] { new JSArray() };
        Set<String> seenPaths = new HashSet<>();
        Set<String> seenSignatures = new HashSet<>();
        List<String> unindexedPaths = new ArrayList<>();
        int downloadsCount = 0;

        ContentResolver resolver = getContext().getContentResolver();
        Uri collection = MediaStore.Audio.Media.EXTERNAL_CONTENT_URI;

        List<String> projectionList = new ArrayList<>(Arrays.asList(
            MediaStore.Audio.Media._ID,
            MediaStore.Audio.Media.DISPLAY_NAME,
            MediaStore.Audio.Media.TITLE,
            MediaStore.Audio.Media.ARTIST,
            MediaStore.Audio.Media.ALBUM,
            MediaStore.Audio.Media.DURATION,
            MediaStore.Audio.Media.SIZE,
            MediaStore.Audio.Media.DATA,
            MediaStore.Audio.Media.DATE_ADDED,
            MediaStore.Audio.Media.ALBUM_ID
        ));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            projectionList.add(MediaStore.Audio.Media.RELATIVE_PATH);
        }

        String[] projection = projectionList.toArray(new String[0]);
        String sortOrder = MediaStore.Audio.Media.DATE_ADDED + " DESC";

        try (Cursor cursor = resolver.query(collection, projection, null, null, sortOrder)) {
            if (cursor != null) {
                int idCol = cursor.getColumnIndex(MediaStore.Audio.Media._ID);
                int nameCol = cursor.getColumnIndex(MediaStore.Audio.Media.DISPLAY_NAME);
                int titleCol = cursor.getColumnIndex(MediaStore.Audio.Media.TITLE);
                int artistCol = cursor.getColumnIndex(MediaStore.Audio.Media.ARTIST);
                int albumCol = cursor.getColumnIndex(MediaStore.Audio.Media.ALBUM);
                int durCol = cursor.getColumnIndex(MediaStore.Audio.Media.DURATION);
                int sizeCol = cursor.getColumnIndex(MediaStore.Audio.Media.SIZE);
                int dataCol = cursor.getColumnIndex(MediaStore.Audio.Media.DATA);
                int dateCol = cursor.getColumnIndex(MediaStore.Audio.Media.DATE_ADDED);
                int albumIdCol = cursor.getColumnIndex(MediaStore.Audio.Media.ALBUM_ID);
                int relCol = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                    ? cursor.getColumnIndex(MediaStore.Audio.Media.RELATIVE_PATH)
                    : -1;

                while (cursor.moveToNext()) {
                    long id = idCol >= 0 ? cursor.getLong(idCol) : 0L;
                    String dataPath = dataCol >= 0 ? cursor.getString(dataCol) : null;
                    String displayName = nameCol >= 0 ? cursor.getString(nameCol) : null;
                    if ((displayName == null || displayName.isEmpty()) && dataPath != null) {
                        displayName = new File(dataPath).getName();
                    }
                    if (displayName == null || !isAudioFileName(displayName)) continue;

                    long size = sizeCol >= 0 ? cursor.getLong(sizeCol) : 0L;
                    String relPath = relCol >= 0 ? cursor.getString(relCol) : null;
                    String folderName = extractFolderLabel(dataPath, relPath);
                    boolean inDownload = isDownloadPath(dataPath) || isDownloadPath(folderName);

                    if (size > 0 && size < 20480 && !inDownload) {
                        continue;
                    }

                    if (dataPath != null && !dataPath.isEmpty()) {
                        try {
                            String canonical = new File(dataPath).getCanonicalPath();
                            seenPaths.add(canonical);
                        } catch (Exception ignored) {
                            seenPaths.add(dataPath);
                        }
                    }
                    seenSignatures.add(displayName.toLowerCase(Locale.ROOT) + ":" + size);

                    Uri contentUri = ContentUris.withAppendedId(collection, id);
                    String readablePath = null;
                    if (dataPath != null && !dataPath.isEmpty()) {
                        File f = new File(dataPath);
                        if (f.exists() && f.canRead()) {
                            readablePath = f.getAbsolutePath();
                        }
                    }

                    String mime = guessAudioMime(displayName);
                    String streamUrl = buildLocalStreamUrl(readablePath, contentUri.toString(), mime);

                    JSObject item = new JSObject();
                    item.put("id", "offline-ms-" + id);
                    item.put("fileName", displayName);
                    item.put("title", titleCol >= 0 ? cursor.getString(titleCol) : "");
                    item.put("artist", artistCol >= 0 ? cursor.getString(artistCol) : "");
                    item.put("album", albumCol >= 0 ? cursor.getString(albumCol) : "");
                    item.put("folderName", folderName);
                    double durSec = durCol >= 0 ? (cursor.getLong(durCol) / 1000.0) : 0.0;
                    item.put("duration", durSec);
                    item.put("format", getExtension(displayName));
                    item.put("fileSize", size);
                    if (readablePath != null) {
                        item.put("filePath", readablePath);
                    }
                    item.put("contentUri", contentUri.toString());
                    if (!streamUrl.isEmpty()) {
                        item.put("streamUrl", streamUrl);
                    }

                    if (albumIdCol >= 0) {
                        long albumId = cursor.getLong(albumIdCol);
                        if (albumId > 0) {
                            Uri artUri = ContentUris.withAppendedId(
                                Uri.parse("content://media/external/audio/albumart"),
                                albumId
                            );
                            String coverStream = buildLocalStreamUrl(null, artUri.toString(), "image/jpeg");
                            if (!coverStream.isEmpty()) {
                                item.put("coverUrl", coverStream);
                            }
                            item.put("coverUri", artUri.toString());
                        }
                    }
                    long dateSec = dateCol >= 0 ? cursor.getLong(dateCol) : 0L;
                    item.put("createdAt", dateSec > 0 ? dateSec * 1000L : System.currentTimeMillis());

                    if (inDownload) downloadsCount++;
                    pushScannedTrack(item, tracksArray, batchHolder);
                }
            }
        }

        // Also walk Download, Music, Documents, and external storage roots directly so freshly downloaded/unindexed files are never missed
        List<File> scanRoots = new ArrayList<>();
        addUniqueDir(scanRoots, Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS));
        addUniqueDir(scanRoots, Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MUSIC));
        addUniqueDir(scanRoots, Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS));
        addUniqueDir(scanRoots, Environment.getExternalStorageDirectory());

        File[] appExternalDirs = getContext().getExternalFilesDirs(null);
        if (appExternalDirs != null) {
            for (File appDir : appExternalDirs) {
                if (appDir == null) continue;
                String p = appDir.getAbsolutePath();
                int idx = p.indexOf("/Android/");
                if (idx > 0) {
                    addUniqueDir(scanRoots, new File(p.substring(0, idx)));
                }
            }
        }

        for (File root : scanRoots) {
            downloadsCount += walkStorageDirectory(
                root,
                0,
                seenPaths,
                seenSignatures,
                tracksArray,
                batchHolder,
                unindexedPaths
            );
        }

        if (batchHolder[0].length() > 0) {
            emitScanProgressBatch(batchHolder[0], tracksArray.length());
        }

        if (!unindexedPaths.isEmpty()) {
            MediaScannerConnection.scanFile(
                getContext(),
                unindexedPaths.toArray(new String[0]),
                null,
                null
            );
        }

        JSObject result = new JSObject();
        result.put("tracks", tracksArray);
        result.put("totalCount", tracksArray.length());
        result.put("downloadsCount", downloadsCount);
        result.put("port", serverPort);
        result.put("token", serverToken);
        return result;
    }

    private void addUniqueDir(List<File> dirs, File candidate) {
        if (candidate == null || !candidate.exists() || !candidate.isDirectory()) return;
        try {
            String candCanon = candidate.getCanonicalPath();
            for (File existing : dirs) {
                if (existing.getCanonicalPath().equals(candCanon)) return;
            }
            dirs.add(candidate);
        } catch (Exception ignored) {
            if (!dirs.contains(candidate)) dirs.add(candidate);
        }
    }

    private int walkStorageDirectory(
        File dir,
        int depth,
        Set<String> seenPaths,
        Set<String> seenSignatures,
        JSArray tracksArray,
        JSArray[] batchHolder,
        List<String> unindexedPaths
    ) {
        if (depth > 10 || dir == null || !dir.exists() || !dir.isDirectory() || !dir.canRead()) {
            return 0;
        }
        File[] children = dir.listFiles();
        if (children == null) return 0;

        int dlAdded = 0;
        for (File child : children) {
            String name = child.getName();
            if (name == null || name.startsWith(".")) continue;

            if (child.isDirectory()) {
                if (IGNORED_DIRS.contains(name.toLowerCase(Locale.ROOT))) continue;
                dlAdded += walkStorageDirectory(
                    child,
                    depth + 1,
                    seenPaths,
                    seenSignatures,
                    tracksArray,
                    batchHolder,
                    unindexedPaths
                );
            } else if (child.isFile() && child.canRead() && isAudioFileName(name)) {
                String canonical;
                try {
                    canonical = child.getCanonicalPath();
                } catch (Exception e) {
                    canonical = child.getAbsolutePath();
                }
                long size = child.length();
                String sig = name.toLowerCase(Locale.ROOT) + ":" + size;
                if (seenPaths.contains(canonical) || seenSignatures.contains(sig)) {
                    continue;
                }
                seenPaths.add(canonical);
                seenSignatures.add(sig);
                unindexedPaths.add(canonical);

                String folderName = extractFolderLabel(canonical, null);
                boolean inDownload = isDownloadPath(canonical) || isDownloadPath(folderName);

                String mime = guessAudioMime(name);
                String streamUrl = buildLocalStreamUrl(canonical, null, mime);

                JSObject item = new JSObject();
                item.put("id", "offline-fs-" + Math.abs(canonical.hashCode()));
                item.put("fileName", name);
                item.put("title", "");
                item.put("artist", "");
                item.put("album", folderName);
                item.put("folderName", folderName);
                item.put("duration", 0.0);
                item.put("format", getExtension(name));
                item.put("fileSize", size);
                item.put("filePath", canonical);
                if (!streamUrl.isEmpty()) {
                    item.put("streamUrl", streamUrl);
                }
                item.put("createdAt", child.lastModified() > 0 ? child.lastModified() : System.currentTimeMillis());

                if (inDownload) dlAdded++;
                pushScannedTrack(item, tracksArray, batchHolder);
            }
        }
        return dlAdded;
    }

    // ---------------- Native DLNA / UPnP SSDP Discovery & SOAP Control ----------------

    private boolean isPrivateLanHost(String host) {
        if (host == null || host.isEmpty()) return false;
        String[] parts = host.split("\\\\.");
        if (parts.length != 4) return false;
        try {
            int a = Integer.parseInt(parts[0]);
            int b = Integer.parseInt(parts[1]);
            if (a == 10) return true;
            if (a == 172 && b >= 16 && b <= 31) return true;
            if (a == 192 && b == 168) return true;
        } catch (NumberFormatException ignored) {}
        return false;
    }

    private String readHttpText(String urlStr) throws IOException {
        URL url = new URL(urlStr);
        if (!"http".equalsIgnoreCase(url.getProtocol()) || !isPrivateLanHost(url.getHost())) {
            throw new IOException("Invalid LAN URL");
        }
        HttpURLConnection conn = (HttpURLConnection) url.openConnection();
        conn.setRequestMethod("GET");
        conn.setConnectTimeout(2500);
        conn.setReadTimeout(2500);
        int status = conn.getResponseCode();
        if (status < 200 || status >= 300) {
            conn.disconnect();
            throw new IOException("HTTP " + status);
        }
        try (InputStream in = conn.getInputStream();
             ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) != -1) {
                bos.write(buf, 0, n);
            }
            return bos.toString("UTF-8");
        } finally {
            conn.disconnect();
        }
    }

    private String extractXmlTagValue(String xml, String tag) {
        if (xml == null) return "";
        Pattern p = Pattern.compile("<(?:[a-zA-Z0-9_-]+:)?" + tag + "[^>]*>([\\\\s\\\\S]*?)</(?:[a-zA-Z0-9_-]+:)?" + tag + ">", Pattern.CASE_INSENSITIVE);
        Matcher m = p.matcher(xml);
        if (!m.find()) return "";
        return m.group(1)
            .replace("&lt;", "<")
            .replace("&gt;", ">")
            .replace("&quot;", "\\"")
            .replace("&apos;", "'")
            .replace("&amp;", "&")
            .trim();
    }

    private String extractServiceControlUrl(String xml, String serviceKeyword, String baseUrl) {
        Pattern p = Pattern.compile("<service[^>]*>([\\\\s\\\\S]*?)</service>", Pattern.CASE_INSENSITIVE);
        Matcher m = p.matcher(xml);
        while (m.find()) {
            String block = m.group(1);
            String serviceType = extractXmlTagValue(block, "serviceType");
            if (serviceType.toLowerCase(Locale.ROOT).contains(serviceKeyword.toLowerCase(Locale.ROOT))) {
                String ctrl = extractXmlTagValue(block, "controlURL");
                if (!ctrl.isEmpty()) {
                    try {
                        return new URL(new URL(baseUrl), ctrl).toString();
                    } catch (Exception ignored) {}
                }
            }
        }
        return "";
    }

    private JSObject fetchAndParseDlnaDevice(String locationUrl) {
        try {
            URL loc = new URL(locationUrl);
            if (!"http".equalsIgnoreCase(loc.getProtocol()) || !isPrivateLanHost(loc.getHost())) {
                return null;
            }
            String xml = readHttpText(locationUrl);
            String urlBase = extractXmlTagValue(xml, "URLBase");
            if (urlBase.isEmpty()) {
                urlBase = loc.getProtocol() + "://" + loc.getAuthority();
            }
            String avCtrl = extractServiceControlUrl(xml, "AVTransport", urlBase);
            if (avCtrl.isEmpty()) return null;
            URL avUrl = new URL(avCtrl);
            if (!isPrivateLanHost(avUrl.getHost())) return null;

            String renCtrl = extractServiceControlUrl(xml, "RenderingControl", urlBase);
            String friendlyName = extractXmlTagValue(xml, "friendlyName");
            if (friendlyName.isEmpty()) friendlyName = "DLNA Renderer (" + loc.getHost() + ")";

            JSObject dev = new JSObject();
            dev.put("id", loc.getHost() + ":" + avCtrl);
            dev.put("friendlyName", friendlyName);
            dev.put("manufacturer", extractXmlTagValue(xml, "manufacturer"));
            dev.put("modelName", extractXmlTagValue(xml, "modelName"));
            dev.put("locationUrl", locationUrl);
            dev.put("host", loc.getHost());
            dev.put("avTransportControlUrl", avCtrl);
            if (!renCtrl.isEmpty()) {
                dev.put("renderingControlUrl", renCtrl);
            }
            return dev;
        } catch (Exception ignored) {
            return null;
        }
    }

    @PluginMethod
    public void discoverDlnaDevices(PluginCall call) {
        new Thread(() -> {
            WifiManager.MulticastLock multicastLock = null;
            DatagramSocket socket = null;
            try {
                WifiManager wifi = (WifiManager) getContext().getApplicationContext().getSystemService(Context.WIFI_SERVICE);
                if (wifi != null) {
                    multicastLock = wifi.createMulticastLock("tnhac_ssdp");
                    multicastLock.setReferenceCounted(true);
                    multicastLock.acquire();
                }

                socket = new DatagramSocket();
                socket.setSoTimeout(400);
                InetAddress group = InetAddress.getByName("239.255.255.250");
                String[] targets = new String[] {
                    "urn:schemas-upnp-org:service:AVTransport:1",
                    "urn:schemas-upnp-org:device:MediaRenderer:1"
                };
                for (String st : targets) {
                    String req = "M-SEARCH * HTTP/1.1\\r\\n"
                        + "HOST: 239.255.255.250:1900\\r\\n"
                        + "MAN: \\"ssdp:discover\\"\\r\\n"
                        + "MX: 2\\r\\n"
                        + "ST: " + st + "\\r\\n\\r\\n";
                    byte[] data = req.getBytes("UTF-8");
                    DatagramPacket packet = new DatagramPacket(data, data.length, group, 1900);
                    socket.send(packet);
                }

                Set<String> locations = new LinkedHashSet<>();
                long deadline = System.currentTimeMillis() + 2200;
                byte[] buf = new byte[4096];
                Pattern locPattern = Pattern.compile("^LOCATION:\\\\s*(.+)$", Pattern.CASE_INSENSITIVE | Pattern.MULTILINE);
                while (System.currentTimeMillis() < deadline) {
                    DatagramPacket resp = new DatagramPacket(buf, buf.length);
                    try {
                        socket.receive(resp);
                        String text = new String(resp.getData(), 0, resp.getLength(), "UTF-8");
                        Matcher m = locPattern.matcher(text);
                        if (m.find()) {
                            locations.add(m.group(1).trim());
                        }
                    } catch (SocketTimeoutException ignored) {}
                }

                JSArray devices = new JSArray();
                Set<String> seenIds = new HashSet<>();
                for (String loc : locations) {
                    JSObject dev = fetchAndParseDlnaDevice(loc);
                    if (dev != null) {
                        String id = dev.getString("id");
                        if (id != null && !seenIds.contains(id)) {
                            seenIds.add(id);
                            devices.put(dev);
                        }
                    }
                }

                JSObject res = new JSObject();
                res.put("devices", devices);
                call.resolve(res);
            } catch (Exception e) {
                call.reject("Không thể quét thiết bị DLNA/UPnP: " + e.getMessage());
            } finally {
                if (socket != null) {
                    try { socket.close(); } catch (Exception ignored) {}
                }
                if (multicastLock != null && multicastLock.isHeld()) {
                    try { multicastLock.release(); } catch (Exception ignored) {}
                }
            }
        }).start();
    }

    @PluginMethod
    public void probeDlnaDevice(PluginCall call) {
        String address = call.getString("address", "").trim();
        if (address.isEmpty()) {
            call.reject("Vui lòng nhập địa chỉ IP hoặc URL thiết bị DLNA.");
            return;
        }
        new Thread(() -> {
            List<String> candidates = new ArrayList<>();
            if (address.startsWith("http://") || address.startsWith("https://")) {
                candidates.add(address);
            } else if (address.contains(":")) {
                candidates.add("http://" + address + "/description.xml");
                candidates.add("http://" + address + "/dmr/description.xml");
                candidates.add("http://" + address + "/DeviceDescription.xml");
                candidates.add("http://" + address + "/");
            } else {
                candidates.add("http://" + address + ":49152/description.xml");
                candidates.add("http://" + address + ":8200/rootDesc.xml");
                candidates.add("http://" + address + ":1400/xml/device_description.xml");
                candidates.add("http://" + address + ":9197/dmr");
                candidates.add("http://" + address + ":38400/description.xml");
                candidates.add("http://" + address + ":8060/");
            }

            for (String url : candidates) {
                JSObject dev = fetchAndParseDlnaDevice(url);
                if (dev != null) {
                    call.resolve(new JSObject().put("device", dev));
                    return;
                }
            }
            call.reject("Không tìm thấy dịch vụ DLNA/UPnP AVTransport tại địa chỉ này.");
        }).start();
    }

    private String escapeXmlText(String s) {
        if (s == null) return "";
        return s.replace("&", "&amp;")
            .replace("<", "&lt;")
            .replace(">", "&gt;")
            .replace("\\"", "&quot;")
            .replace("'", "&apos;");
    }

    private void sendSoapAction(String controlUrl, String serviceUrn, String action, String innerBody) throws IOException {
        URL url = new URL(controlUrl);
        if (!"http".equalsIgnoreCase(url.getProtocol()) || !isPrivateLanHost(url.getHost())) {
            throw new IOException("Control URL must be on LAN");
        }
        String envelope = "<?xml version=\\"1.0\\" encoding=\\"utf-8\\"?>"
            + "<s:Envelope xmlns:s=\\"http://schemas.xmlsoap.org/soap/envelope/\\" s:encodingStyle=\\"http://schemas.xmlsoap.org/soap/encoding/\\">"
            + "<s:Body><u:" + action + " xmlns:u=\\"" + serviceUrn + "\\">" + innerBody + "</u:" + action + "></s:Body>"
            + "</s:Envelope>";
        byte[] payload = envelope.getBytes("UTF-8");
        HttpURLConnection conn = (HttpURLConnection) url.openConnection();
        conn.setRequestMethod("POST");
        conn.setConnectTimeout(4000);
        conn.setReadTimeout(5000);
        conn.setDoOutput(true);
        conn.setRequestProperty("Content-Type", "text/xml; charset=\\"utf-8\\"");
        conn.setRequestProperty("SOAPACTION", "\\"" + serviceUrn + "#" + action + "\\"");
        try (OutputStream os = conn.getOutputStream()) {
            os.write(payload);
        }
        int status = conn.getResponseCode();
        conn.disconnect();
        if (status < 200 || status >= 300) {
            throw new IOException("DLNA SOAP " + action + " HTTP " + status);
        }
    }

    @PluginMethod
    public void dlnaPlayMedia(PluginCall call) {
        String avUrl = call.getString("avTransportControlUrl", "");
        String audioUrl = call.getString("audioUrl", "");
        String title = call.getString("title", "TNhac");
        String artist = call.getString("artist", "TNhac");
        String album = call.getString("album", "TNhac");
        String coverUrl = call.getString("coverUrl", "");
        String mimeType = call.getString("mimeType", "audio/mpeg");

        if (avUrl.isEmpty() || audioUrl.isEmpty()) {
            call.reject("Thiếu thông tin thiết bị DLNA hoặc đường dẫn nhạc.");
            return;
        }

        new Thread(() -> {
            try {
                String didl = "<DIDL-Lite xmlns=\\"urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/\\" xmlns:dc=\\"http://purl.org/dc/elements/1.1/\\" xmlns:upnp=\\"urn:schemas-upnp-org:metadata-1-0/upnp/\\">"
                    + "<item id=\\"tnhac-0\\" parentID=\\"-1\\" restricted=\\"1\\">"
                    + "<dc:title>" + escapeXmlText(title) + "</dc:title>"
                    + "<upnp:artist>" + escapeXmlText(artist) + "</upnp:artist>"
                    + "<upnp:album>" + escapeXmlText(album) + "</upnp:album>"
                    + (coverUrl.isEmpty() ? "" : "<upnp:albumArtURI>" + escapeXmlText(coverUrl) + "</upnp:albumArtURI>")
                    + "<upnp:class>object.item.audioItem.musicTrack</upnp:class>"
                    + "<res protocolInfo=\\"http-get:*:" + escapeXmlText(mimeType) + ":*\\">" + escapeXmlText(audioUrl) + "</res>"
                    + "</item></DIDL-Lite>";

                sendSoapAction(
                    avUrl,
                    "urn:schemas-upnp-org:service:AVTransport:1",
                    "SetAVTransportURI",
                    "<InstanceID>0</InstanceID><CurrentURI>" + escapeXmlText(audioUrl) + "</CurrentURI><CurrentURIMetaData>" + escapeXmlText(didl) + "</CurrentURIMetaData>"
                );
                sendSoapAction(
                    avUrl,
                    "urn:schemas-upnp-org:service:AVTransport:1",
                    "Play",
                    "<InstanceID>0</InstanceID><Speed>1</Speed>"
                );
                call.resolve(new JSObject().put("ok", true));
            } catch (Exception e) {
                call.reject("Không thể phát tới thiết bị DLNA: " + e.getMessage());
            }
        }).start();
    }

    @PluginMethod
    public void dlnaControl(PluginCall call) {
        String action = call.getString("action", "");
        String avUrl = call.getString("avTransportControlUrl", "");
        String renUrl = call.getString("renderingControlUrl", "");
        int volume = call.getInt("volume", 85);

        new Thread(() -> {
            try {
                if ("play".equals(action)) {
                    sendSoapAction(avUrl, "urn:schemas-upnp-org:service:AVTransport:1", "Play", "<InstanceID>0</InstanceID><Speed>1</Speed>");
                } else if ("pause".equals(action)) {
                    sendSoapAction(avUrl, "urn:schemas-upnp-org:service:AVTransport:1", "Pause", "<InstanceID>0</InstanceID>");
                } else if ("stop".equals(action)) {
                    sendSoapAction(avUrl, "urn:schemas-upnp-org:service:AVTransport:1", "Stop", "<InstanceID>0</InstanceID>");
                } else if ("setVolume".equals(action) && !renUrl.isEmpty()) {
                    int clamped = Math.max(0, Math.min(100, volume));
                    sendSoapAction(renUrl, "urn:schemas-upnp-org:service:RenderingControl:1", "SetVolume", "<InstanceID>0</InstanceID><Channel>Master</Channel><DesiredVolume>" + clamped + "</DesiredVolume>");
                } else {
                    call.reject("Thao tác DLNA không hợp lệ.");
                    return;
                }
                call.resolve(new JSObject().put("ok", true));
            } catch (Exception e) {
                call.reject("Điều khiển DLNA thất bại: " + e.getMessage());
            }
        }).start();
    }
}
`;

fs.writeFileSync(path.join(javaPkgDir, 'OfflineMusicPlugin.java'), offlineMusicPluginJava, 'utf8');

const mainActivityJava = `package com.tnhac.player;

import android.os.Bundle;
import android.webkit.WebSettings;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(OfflineMusicPlugin.class);
        super.onCreate(savedInstanceState);
        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebSettings settings = this.bridge.getWebView().getSettings();
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        }
    }
}
`;

fs.writeFileSync(path.join(javaPkgDir, 'MainActivity.java'), mainActivityJava, 'utf8');

// Sync versionName and versionCode in android/app/build.gradle
const buildGradlePath = path.join(androidDir, 'app', 'build.gradle');
if (fs.existsSync(buildGradlePath)) {
  let gradle = fs.readFileSync(buildGradlePath, 'utf8');
  const rawVersion = (process.env.VERSION_NAME || pkg.version || '1.0.0').replace(/^v/, '');
  const cleanVersion = rawVersion.replace(/[^0-9.]/g, '') || '1.0.0';
  const versionCode = Number(process.env.VERSION_CODE || 1) || 1;

  gradle = gradle
    .replace(/versionCode\s+\d+/, `versionCode ${versionCode}`)
    .replace(/versionName\s+"[^"]+"/, `versionName "${cleanVersion}"`);

  fs.writeFileSync(buildGradlePath, gradle, 'utf8');
}

console.log('Android project prepared successfully for TNhac (with local HTTP range proxy & OfflineMusicPlugin).');
