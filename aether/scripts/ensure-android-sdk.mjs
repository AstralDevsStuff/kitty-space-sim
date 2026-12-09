/**
 * Locate or install Android SDK command-line tools + platform/build-tools
 * needed to assemble the Capacitor debug APK.
 *
 * Google's 2026 cmdline-tools wrap `sdkmanager.bat` to `android.exe`.
 * Packages are `platforms/android-37.0`, not `platforms;android-37`.
 */
import { spawnSync } from "node:child_process";
import { createWriteStream, existsSync, readdirSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";

const CMDTOOLS_URL = "https://dl.google.com/android/repository/commandlinetools-win_latest.zip";

export function defaultSdkRoot() {
  if (process.env.ANDROID_HOME) return process.env.ANDROID_HOME;
  if (process.env.ANDROID_SDK_ROOT) return process.env.ANDROID_SDK_ROOT;
  if (process.platform === "win32") {
    return path.join(
      process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"),
      "Android",
      "Sdk",
    );
  }
  return path.join(os.homedir(), "Android", "Sdk");
}

export function resolveJdkHome() {
  const wanted = [];
  if (process.env.JAVA_HOME) wanted.push(process.env.JAVA_HOME);
  if (process.platform === "win32") {
    const searchRoots = [
      path.join(os.homedir(), "AppData", "Local", "Programs", "Eclipse Adoptium"),
      "C:\\Program Files\\Eclipse Adoptium",
      "C:\\Program Files\\Microsoft",
      "C:\\Program Files\\Java",
    ];
    for (const root of searchRoots) {
      if (!existsSync(root)) continue;
      for (const name of readdirSync(root)) wanted.push(path.join(root, name));
    }
    const studioJbr = "C:\\Program Files\\Android\\Android Studio\\jbr";
    if (existsSync(studioJbr)) wanted.push(studioJbr);
  }

  const javaName = process.platform === "win32" ? "java.exe" : "java";
  const scored = wanted
    .filter((home) => existsSync(path.join(home, "bin", javaName)))
    .map((home) => {
      const n = home.toLowerCase();
      let score = 10;
      if (/jdk-21|(?:^|[-_.])21(?:[-_.]|$)/.test(n)) score = 100;
      else if (/jdk-17|(?:^|[-_.])17(?:[-_.]|$)/.test(n)) score = 50;
      else if (/jdk-25|(?:^|[-_.])25(?:[-_.]|$)/.test(n)) score = 20;
      return { home, score };
    })
    .sort((a, b) => b.score - a.score);

  return scored[0]?.home ?? process.env.JAVA_HOME ?? "";
}

function androidCliPath(sdkRoot) {
  const exe = process.platform === "win32" ? "android.exe" : "android";
  const p = path.join(sdkRoot, "cmdline-tools", "latest", "bin", exe);
  return existsSync(p) ? p : null;
}

function sdkmanagerPath(sdkRoot) {
  const names = process.platform === "win32" ? ["sdkmanager.bat"] : ["sdkmanager"];
  const dirs = [
    path.join(sdkRoot, "cmdline-tools", "latest", "bin"),
    path.join(sdkRoot, "cmdline-tools", "bin"),
    path.join(sdkRoot, "tools", "bin"),
  ];
  for (const dir of dirs) {
    for (const name of names) {
      const p = path.join(dir, name);
      if (existsSync(p)) return p;
    }
  }
  return null;
}

async function download(url, dest) {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Download failed ${res.status} ${url}`);
  await fs.mkdir(path.dirname(dest), { recursive: true });
  await pipeline(Readable.fromWeb(res.body), createWriteStream(dest));
}

function spawnTool(cmd, args, env) {
  const isBat = /\.bat$/i.test(cmd);
  const r = spawnSync(cmd, args, {
    stdio: "inherit",
    env,
    shell: isBat,
    windowsVerbatimArguments: isBat,
  });
  return r.status ?? 1;
}

async function installCmdlineTools(sdkRoot) {
  const zip = path.join(os.tmpdir(), "commandlinetools-win_latest.zip");
  console.log(`Downloading Android command-line tools (~150 MB)\n  ${CMDTOOLS_URL}`);
  await download(CMDTOOLS_URL, zip);
  const staging = path.join(os.tmpdir(), `cmdline-tools-unpack-${Date.now()}`);
  await fs.mkdir(staging, { recursive: true });
  const tar = spawnSync("tar", ["-xf", zip, "-C", staging], { stdio: "inherit" });
  if (tar.status !== 0) throw new Error("Failed to unzip command-line tools (tar).");
  const nested = path.join(staging, "cmdline-tools");
  const dest = path.join(sdkRoot, "cmdline-tools", "latest");
  await fs.mkdir(path.dirname(dest), { recursive: true });
  if (existsSync(dest)) await fs.rm(dest, { recursive: true, force: true });
  await fs.cp(nested, dest, { recursive: true });
  await fs.rm(staging, { recursive: true, force: true });
  console.log(`Installed cmdline-tools at ${dest}`);
}

function toModernPackage(name) {
  return String(name).replaceAll(";", "/");
}

function packagesForApi(api) {
  const platform = api >= 37 ? `platforms/android-${api}.0` : `platforms/android-${api}`;
  return ["platform-tools", platform, `build-tools/${api}.0.0`, "build-tools/35.0.0"];
}

function platformInstalled(sdkRoot, api) {
  return (
    existsSync(path.join(sdkRoot, "platforms", `android-${api}`)) ||
    existsSync(path.join(sdkRoot, "platforms", `android-${api}.0`))
  );
}

function aliasPlatformFolder(sdkRoot, api) {
  const canonical = path.join(sdkRoot, "platforms", `android-${api}`);
  const dotted = path.join(sdkRoot, "platforms", `android-${api}.0`);
  if (existsSync(canonical) || !existsSync(dotted)) return;
  if (process.platform === "win32") {
    const r = spawnSync("cmd", ["/c", "mklink", "/J", canonical, dotted], { stdio: "inherit" });
    if ((r.status ?? 1) !== 0) {
      console.warn("mklink /J failed; copying platform folder (slow).");
      spawnSync("xcopy", [dotted, canonical, "/E", "/I", "/H", "/Y"], { stdio: "inherit", shell: true });
    }
  } else {
    spawnSync("ln", ["-s", dotted, canonical], { stdio: "inherit" });
  }
}

export async function ensureAndroidSdk(packages, api = 37) {
  const sdkRoot = defaultSdkRoot();
  const javaHome = resolveJdkHome();
  const env = {
    ...process.env,
    ANDROID_HOME: sdkRoot,
    ANDROID_SDK_ROOT: sdkRoot,
  };
  if (javaHome) {
    env.JAVA_HOME = javaHome;
    env.PATH = `${path.join(javaHome, "bin")}${path.delimiter}${env.PATH || ""}`;
  }

  await fs.mkdir(sdkRoot, { recursive: true });
  if (!androidCliPath(sdkRoot) && !sdkmanagerPath(sdkRoot)) {
    if (process.platform !== "win32") {
      throw new Error(
        `Android SDK not found at ${sdkRoot}. Install Android Studio or command-line tools and set ANDROID_HOME.`,
      );
    }
    await installCmdlineTools(sdkRoot);
  }

  const android = androidCliPath(sdkRoot);
  const wanted = (packages?.length ? packages : packagesForApi(api)).map(toModernPackage);

  if (android) {
    console.log("Installing SDK packages via Android CLI:\n  " + wanted.join("\n  "));
    const status = spawnTool(android, ["--sdk", sdkRoot, "sdk", "install", ...wanted], env);
    if (status !== 0 && !platformInstalled(sdkRoot, api)) {
      const fallbackApi = api >= 37 ? 36 : 35;
      console.warn(`android sdk install exited ${status}; trying platforms/android-${fallbackApi}`);
      const fb = packagesForApi(fallbackApi);
      const s2 = spawnTool(android, ["--sdk", sdkRoot, "sdk", "install", ...fb], env);
      if (s2 !== 0 && !platformInstalled(sdkRoot, fallbackApi) && !platformInstalled(sdkRoot, api)) {
        throw new Error("Android CLI failed to install platforms/build-tools.");
      }
    }
  } else {
    const sm = sdkmanagerPath(sdkRoot);
    if (!sm) throw new Error(`Neither android CLI nor sdkmanager found under ${sdkRoot}`);
    console.log("Installing SDK packages via sdkmanager:\n  " + wanted.join("\n  "));
    const quoted = wanted.map((p) => (p.includes("/") || p.includes(";") ? `"${p.replaceAll("/", ";")}"` : p));
    const status = spawnTool(sm, [`--sdk_root=${sdkRoot}`, ...quoted], env);
    if (status !== 0 && !platformInstalled(sdkRoot, api)) {
      throw new Error("sdkmanager failed to install Android platforms/build-tools.");
    }
  }

  if (!platformInstalled(sdkRoot, api) && !platformInstalled(sdkRoot, 36) && !platformInstalled(sdkRoot, 35)) {
    throw new Error(`No Android platform found under ${path.join(sdkRoot, "platforms")}`);
  }

  aliasPlatformFolder(sdkRoot, api);
  aliasPlatformFolder(sdkRoot, 36);
  aliasPlatformFolder(sdkRoot, 35);

  return { sdkRoot, javaHome, env };
}

const self = fileURLToPath(import.meta.url);
if (process.argv[1] && path.resolve(process.argv[1]) === self) {
  ensureAndroidSdk().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
