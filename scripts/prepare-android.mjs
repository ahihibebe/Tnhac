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
import android.content.ContentResolver;
import android.content.ContentUris;
import android.database.Cursor;
import android.media.MediaMetadataRetriever;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.File;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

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

    private String getRequiredAlias() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return "audioMedia";
        }
        return "legacyStorage";
    }

    @PluginMethod
    public void scanAllAudio(PluginCall call) {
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
        JSArray tracksArray = new JSArray();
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

                    if (albumIdCol >= 0) {
                        long albumId = cursor.getLong(albumIdCol);
                        if (albumId > 0) {
                            Uri artUri = ContentUris.withAppendedId(
                                Uri.parse("content://media/external/audio/albumart"),
                                albumId
                            );
                            item.put("coverUri", artUri.toString());
                        }
                    }
                    long dateSec = dateCol >= 0 ? cursor.getLong(dateCol) : 0L;
                    item.put("createdAt", dateSec > 0 ? dateSec * 1000L : System.currentTimeMillis());

                    if (inDownload) downloadsCount++;
                    tracksArray.put(item);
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
                unindexedPaths
            );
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

                String metaTitle = "";
                String metaArtist = "";
                String metaAlbum = "";
                double durationSec = 0.0;
                try (MediaMetadataRetriever mmr = new MediaMetadataRetriever()) {
                    mmr.setDataSource(canonical);
                    metaTitle = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE);
                    metaArtist = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST);
                    metaAlbum = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUM);
                    String durStr = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION);
                    if (durStr != null) {
                        durationSec = Long.parseLong(durStr) / 1000.0;
                    }
                } catch (Exception ignored) {
                    // Fallback to filename parsing in JS
                }

                JSObject item = new JSObject();
                item.put("id", "offline-fs-" + Math.abs(canonical.hashCode()));
                item.put("fileName", name);
                item.put("title", metaTitle != null ? metaTitle : "");
                item.put("artist", metaArtist != null ? metaArtist : "");
                item.put("album", metaAlbum != null ? metaAlbum : "");
                item.put("folderName", folderName);
                item.put("duration", durationSec);
                item.put("format", getExtension(name));
                item.put("fileSize", size);
                item.put("filePath", canonical);
                item.put("createdAt", child.lastModified() > 0 ? child.lastModified() : System.currentTimeMillis());

                if (inDownload) dlAdded++;
                tracksArray.put(item);
            }
        }
        return dlAdded;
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

console.log('Android project prepared successfully for TNhac (with OfflineMusicPlugin + media playback config).');
