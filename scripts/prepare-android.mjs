import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const nativeTemplateDir = path.join(rootDir, 'android-native');
const androidDir = path.join(rootDir, 'android');

function copyRecursive(src, dest) {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      copyRecursive(path.join(src, entry), path.join(dest, entry));
    }
    return;
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

function extractGradleWrapper() {
  const templateTar = path.join(
    rootDir,
    'node_modules',
    '@capacitor',
    'cli',
    'assets',
    'android-template.tar.gz'
  );
  if (!fs.existsSync(templateTar)) {
    throw new Error(
      'Missing Gradle wrapper archive at node_modules/@capacitor/cli/assets/android-template.tar.gz. Run npm install first.'
    );
  }

  const wrapperEntries = [
    'gradlew',
    'gradlew.bat',
    'gradle/wrapper/gradle-wrapper.jar',
    'gradle/wrapper/gradle-wrapper.properties',
  ];

  execFileSync('tar', ['-xzf', templateTar, '-C', androidDir, ...wrapperEntries], {
    stdio: 'inherit',
  });

  const gradlewPath = path.join(androidDir, 'gradlew');
  if (fs.existsSync(gradlewPath)) {
    fs.chmodSync(gradlewPath, 0o755);
  }
}

function installIconsAndDrawables() {
  const resDir = path.join(androidDir, 'app', 'src', 'main', 'res');
  const drawableNodpiDir = path.join(resDir, 'drawable-nodpi');
  fs.mkdirSync(drawableNodpiDir, { recursive: true });

  const appIconSrc = path.join(rootDir, 'public', 'app-icon.png');
  const fallbackIconSrc = path.join(rootDir, 'public', 'favicon.png');
  const iconToUse = fs.existsSync(appIconSrc) ? appIconSrc : fallbackIconSrc;
  if (fs.existsSync(iconToUse)) {
    fs.copyFileSync(
      iconToUse,
      path.join(drawableNodpiDir, 'widget_knitted_default_icon.png')
    );
  }

  const builtinAssets = [
    ['simple_minimal_cover_1796907660006.jpg', 'default_minimal_cover.jpg'],
    ['wallpaper_minimal_clouds_1796010502154.jpg', 'wallpaper_minimal_clouds.jpg'],
    ['wallpaper_botanical_glass_1796010501962.jpg', 'wallpaper_botanical_glass.jpg'],
    ['wallpaper_acoustic_studio_1796010502263.jpg', 'wallpaper_acoustic_studio.jpg'],
  ];
  for (const [srcName, destName] of builtinAssets) {
    const srcFile = path.join(rootDir, 'src', 'assets', 'images', srcName);
    if (fs.existsSync(srcFile)) {
      fs.copyFileSync(srcFile, path.join(drawableNodpiDir, destName));
    }
  }

  const iconsSrcDir = path.join(rootDir, 'public', 'android-icons');
  const densities = ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'];
  if (fs.existsSync(iconsSrcDir)) {
    for (const density of densities) {
      const mipmapDir = path.join(resDir, `mipmap-${density}`);
      fs.mkdirSync(mipmapDir, { recursive: true });

      const mappings = [
        [`ic_launcher_${density}.png`, 'ic_launcher.png'],
        [`ic_launcher_round_${density}.png`, 'ic_launcher_round.png'],
        [`ic_launcher_foreground_${density}.png`, 'ic_launcher_foreground.png'],
      ];
      for (const [srcName, destName] of mappings) {
        const srcFile = path.join(iconsSrcDir, srcName);
        if (fs.existsSync(srcFile)) {
          fs.copyFileSync(srcFile, path.join(mipmapDir, destName));
        }
      }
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
}

function patchSettingsMirrors() {
  const settingsKtsPath = path.join(androidDir, 'settings.gradle.kts');
  if (!fs.existsSync(settingsKtsPath)) return;
  let content = fs.readFileSync(settingsKtsPath, 'utf8');
  const gcsMirrorKts =
    'maven { url = uri("https://maven-central.storage-download.googleapis.com/maven2/") }';
  if (!content.includes('maven-central.storage-download.googleapis.com')) {
    content = content.replace(
      /^([ \t]*)mavenCentral\(\)/gm,
      `$1${gcsMirrorKts}\n$1mavenCentral()`
    );
    fs.writeFileSync(settingsKtsPath, content, 'utf8');
  }
}

function main() {
  if (!fs.existsSync(nativeTemplateDir)) {
    throw new Error('Missing android-native directory.');
  }

  console.log('[prepare-android] Assembling pure Native Android project (Kotlin + Compose + Media3)...');
  fs.rmSync(androidDir, { recursive: true, force: true });
  copyRecursive(nativeTemplateDir, androidDir);

  extractGradleWrapper();
  installIconsAndDrawables();
  patchSettingsMirrors();

  console.log('[prepare-android] Native Android project ready at ./android');
}

main();
