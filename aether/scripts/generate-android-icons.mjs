/**
 * Rasterize public/icon.svg into Android launcher mipmaps so the APK
 * is not the default Capacitor robot.
 */
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const resRoot = path.join(root, "android", "app", "src", "main", "res");

const LEGACY = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
const FOREGROUND = { mdpi: 108, hdpi: 162, xhdpi: 216, xxhdpi: 324, xxxhdpi: 432 };

const FOREGROUND_SVG = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <g transform="translate(256 256) scale(0.72) translate(-256 -256)">
    <path fill="#e07a3d" d="M256 72 L296 320 L272 320 L264 380 L248 380 L240 320 L216 320 Z"/>
    <ellipse cx="256" cy="400" rx="48" ry="12" fill="#c4552a" opacity="0.9"/>
    <circle cx="380" cy="140" r="36" fill="#f4e8d0"/>
  </g>
</svg>
`;

async function loadResvg() {
  try {
    return await import("@resvg/resvg-js");
  } catch {
    throw new Error(
      "Need @resvg/resvg-js to rasterize icons. Run: npm install -D @resvg/resvg-js",
    );
  }
}

function render(Resvg, svg, size) {
  const r = new Resvg(svg, {
    fitTo: { mode: "width", value: size },
    background: "rgba(0,0,0,0)",
  });
  return r.render().asPng();
}

async function writePng(file, bytes) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, bytes);
}

async function main() {
  if (!existsSync(resRoot)) {
    console.error("android res/ missing — run npx cap add android first.");
    process.exit(1);
  }
  const { Resvg } = await loadResvg();
  const iconSvg = await fs.readFile(path.join(root, "public", "icon.svg"), "utf8");

  for (const [dens, size] of Object.entries(LEGACY)) {
    const dir = path.join(resRoot, `mipmap-${dens}`);
    const png = render(Resvg, iconSvg, size);
    await writePng(path.join(dir, "ic_launcher.png"), png);
    await writePng(path.join(dir, "ic_launcher_round.png"), png);
    const fg = render(Resvg, FOREGROUND_SVG, FOREGROUND[dens]);
    await writePng(path.join(dir, "ic_launcher_foreground.png"), fg);
  }

  const splashPng = render(Resvg, iconSvg, 512);
  const { readdirSync, statSync } = await import("node:fs");
  for (const name of readdirSync(resRoot)) {
    if (!name.startsWith("drawable")) continue;
    const dir = path.join(resRoot, name);
    if (!statSync(dir).isDirectory()) continue;
    const splash = path.join(dir, "splash.png");
    if (existsSync(splash) || name === "drawable") {
      await writePng(splash, splashPng);
    }
  }

  const bgColorFile = path.join(resRoot, "values", "ic_launcher_background.xml");
  if (existsSync(bgColorFile)) {
    let xml = await fs.readFile(bgColorFile, "utf8");
    xml = xml.replace(/#[0-9A-Fa-f]{6,8}/, "#1A2838");
    await fs.writeFile(bgColorFile, xml, "utf8");
  } else {
    await fs.mkdir(path.dirname(bgColorFile), { recursive: true });
    await fs.writeFile(
      bgColorFile,
      `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#1A2838</color>\n</resources>\n`,
      "utf8",
    );
  }

  const iosIcon = path.join(
    root,
    "ios",
    "App",
    "App",
    "Assets.xcassets",
    "AppIcon.appiconset",
    "AppIcon-512@2x.png",
  );
  if (existsSync(path.dirname(iosIcon))) {
    await writePng(iosIcon, render(Resvg, iconSvg, 1024));
    console.log("Wrote iOS AppIcon-512@2x.png");
  }

  console.log("Wrote launcher icons from public/icon.svg");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
