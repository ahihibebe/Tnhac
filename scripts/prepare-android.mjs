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

  fs.writeFileSync(manifestPath, manifest, 'utf8');
}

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

console.log('Android project prepared successfully for TNhac.');
