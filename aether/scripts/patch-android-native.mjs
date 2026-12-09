/**
 * Idempotent patches to the Capacitor Android shell: landscape, fullscreen,
 * largeHeap, no cleartext, keep-screen-on, branded splash.
 */
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const appSrc = path.join(root, "android", "app", "src", "main");

function upsertAttr(tag, name, value) {
  const re = new RegExp(`\\s+android:${name}="[^"]*"`);
  if (re.test(tag)) return tag.replace(re, ` android:${name}="${value}"`);
  return tag.replace(/\s*\/?\s*>$/, ` android:${name}="${value}">`);
}

async function patchManifest() {
  const file = path.join(appSrc, "AndroidManifest.xml");
  let xml = await fs.readFile(file, "utf8");

  if (!xml.includes("android.permission.INTERNET")) {
    xml = xml.replace(
      /<manifest([^>]*)>/,
      `<manifest$1>\n    <uses-permission android:name="android.permission.INTERNET" />`,
    );
  }

  xml = xml.replace(/<application\b[^>]*>/, (tag) => {
    let t = tag;
    t = upsertAttr(t, "hardwareAccelerated", "true");
    t = upsertAttr(t, "largeHeap", "true");
    t = upsertAttr(t, "usesCleartextTraffic", "false");
    return t;
  });

  xml = xml.replace(/<activity\b[^>]*android:name="\.MainActivity"[^>]*>/, (tag) => {
    let t = tag;
    t = upsertAttr(t, "screenOrientation", "sensorLandscape");
    t = upsertAttr(t, "hardwareAccelerated", "true");
    t = upsertAttr(t, "theme", "@style/AppTheme.NoActionBarLaunch");
    return t;
  });

  await fs.writeFile(file, xml, "utf8");
  console.log("Patched AndroidManifest.xml (landscape, largeHeap, no cleartext)");
}

async function patchStyles() {
  const file = path.join(appSrc, "res", "values", "styles.xml");
  const xml = `<?xml version="1.0" encoding="utf-8"?>
<resources>

    <style name="AppTheme" parent="Theme.AppCompat.Light.DarkActionBar">
        <item name="colorPrimary">@color/colorPrimary</item>
        <item name="colorPrimaryDark">@color/colorPrimaryDark</item>
        <item name="colorAccent">@color/colorAccent</item>
    </style>

    <style name="AppTheme.NoActionBar" parent="Theme.AppCompat.DayNight.NoActionBar">
        <item name="windowActionBar">false</item>
        <item name="windowNoTitle">true</item>
        <item name="android:background">@null</item>
        <item name="android:windowFullscreen">true</item>
        <item name="android:windowLayoutInDisplayCutoutMode">shortEdges</item>
        <item name="android:statusBarColor">@android:color/transparent</item>
        <item name="android:navigationBarColor">@android:color/transparent</item>
        <item name="android:windowDrawsSystemBarBackgrounds">true</item>
    </style>

    <style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">
        <item name="android:background">@drawable/splash</item>
        <item name="windowSplashScreenBackground">#07080c</item>
        <item name="windowSplashScreenAnimatedIcon">@mipmap/ic_launcher_foreground</item>
        <item name="postSplashScreenTheme">@style/AppTheme.NoActionBar</item>
        <item name="android:windowFullscreen">true</item>
        <item name="android:windowLayoutInDisplayCutoutMode">shortEdges</item>
    </style>
</resources>
`;
  await fs.writeFile(file, xml, "utf8");
  console.log("Patched styles.xml (fullscreen / splash)");
}

async function patchLayout() {
  const file = path.join(appSrc, "res", "layout", "activity_main.xml");
  if (!existsSync(file)) return;
  let xml = await fs.readFile(file, "utf8");
  if (!xml.includes("keepScreenOn")) {
    xml = xml.replace(
      "<androidx.coordinatorlayout.widget.CoordinatorLayout",
      '<androidx.coordinatorlayout.widget.CoordinatorLayout\n    android:keepScreenOn="true"',
    );
    await fs.writeFile(file, xml, "utf8");
  }
}

async function patchMainActivity() {
  const javaDir = path.join(appSrc, "java", "space", "kitty", "simulator");
  const javaFile = path.join(javaDir, "MainActivity.java");
  const source = `package space.kitty.simulator;

import android.os.Bundle;
import android.view.WindowManager;
import androidx.activity.EdgeToEdge;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat bars =
            WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (bars != null) {
            bars.hide(WindowInsetsCompat.Type.statusBars() | WindowInsetsCompat.Type.navigationBars());
            bars.setSystemBarsBehavior(
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        }
    }
}
`;
  await fs.mkdir(javaDir, { recursive: true });
  await fs.writeFile(javaFile, source, "utf8");
  console.log("Wrote MainActivity.java (immersive + keep screen on)");
}

async function patchColors() {
  const values = path.join(appSrc, "res", "values");
  await fs.writeFile(
    path.join(values, "ic_launcher_background.xml"),
    `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#1A2838</color>
</resources>
`,
    "utf8",
  );
  await fs.writeFile(
    path.join(values, "colors.xml"),
    `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="colorPrimary">#1A2838</color>
    <color name="colorPrimaryDark">#07080C</color>
    <color name="colorAccent">#E07A3D</color>
</resources>
`,
    "utf8",
  );
}

async function patchGradleMemory() {
  const file = path.join(root, "android", "gradle.properties");
  if (!existsSync(file)) return;
  let text = await fs.readFile(file, "utf8");
  text = text.replace(/org\.gradle\.jvmargs=-Xmx\d+m/, "org.gradle.jvmargs=-Xmx2048m");
  await fs.writeFile(file, text, "utf8");
}

async function main() {
  if (!existsSync(appSrc)) {
    console.error("android/app/src/main missing — run npx cap add android first.");
    process.exit(1);
  }
  await patchManifest();
  await patchStyles();
  await patchLayout();
  await patchMainActivity();
  await patchColors();
  await patchGradleMemory();
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
