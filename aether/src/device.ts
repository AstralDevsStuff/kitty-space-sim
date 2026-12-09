/** Phone/tablet vs desktop — touch HUD, GPU tier (see style.css + main.ts). */
export type DeviceKind = "phone" | "tablet" | "desktop";

export interface GfxSettings {
  tier: "desktop" | "mobile";
  pixelRatioCap: number;
  shadows: boolean;
  shadowMapSize: number;
  earthSegments: [number, number];
  cloudSegments: [number, number];
  atmoSegments: [number, number];
  karmanSegments: [number, number];
  skySegments: [number, number];
  /** Patch terrain vertex grid; 0 = keep mesh but never deform/show. */
  patchGrid: number;
  patchEnabled: boolean;
  particleMax: number;
  particleRate: number;
  earthAnisotropy: number;
  powerPreference: WebGLPowerPreference;
}

export interface DeviceProfile {
  kind: DeviceKind;
  /** Coarse pointer, touch hardware, or tablet UA — on-screen stick/throttle. */
  touchPrimary: boolean;
  showTouchUi: boolean;
  showKeyboardUi: boolean;
}

function isAppleTouchUa(): boolean {
  const ua = navigator.userAgent;
  if (/iPad|iPhone|iPod/i.test(ua)) return true;
  // iPadOS 13+ desktop UA
  return navigator.maxTouchPoints > 1 && /Macintosh/i.test(ua);
}

function queryTouchPrimary(): boolean {
  const narrow = window.matchMedia("(max-width: 820px)").matches;
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const noHover = window.matchMedia("(hover: none)").matches;
  const touchHw = navigator.maxTouchPoints > 0;
  const apple = isAppleTouchUa();
  const shortSide = Math.min(window.innerWidth, window.innerHeight);
  const shortViewport = shortSide <= 920;
  if (apple) return true;
  if (narrow) return true;
  if (touchHw && (coarse || noHover)) return true;
  if (touchHw && shortViewport) return true;
  return false;
}

function classifyKind(touchPrimary: boolean): DeviceKind {
  if (!touchPrimary) return "desktop";
  const shortSide = Math.min(window.innerWidth, window.innerHeight);
  if (shortSide > 600 && Math.max(window.innerWidth, window.innerHeight) >= 900) return "tablet";
  return "phone";
}

export function gfxForProfile(profile: DeviceProfile): GfxSettings {
  if (profile.touchPrimary) {
    const dpr = window.devicePixelRatio || 1;
    return {
      tier: "mobile",
      pixelRatioCap: Math.min(dpr, dpr > 2 ? 1 : 1.25),
      shadows: false,
      shadowMapSize: 512,
      earthSegments: [72, 36],
      cloudSegments: [48, 24],
      atmoSegments: [48, 24],
      karmanSegments: [32, 16],
      skySegments: [32, 20],
      patchGrid: 36,
      patchEnabled: false,
      particleMax: 1200,
      particleRate: 0.42,
      earthAnisotropy: 4,
      powerPreference: "default",
    };
  }
  return {
    tier: "desktop",
    pixelRatioCap: Math.min(window.devicePixelRatio || 1, 1.75),
    shadows: true,
    shadowMapSize: 2048,
    earthSegments: [160, 80],
    cloudSegments: [96, 48],
    atmoSegments: [96, 48],
    karmanSegments: [64, 32],
    skySegments: [48, 32],
    patchGrid: 80,
    patchEnabled: true,
    particleMax: 4096,
    particleRate: 1,
    earthAnisotropy: 16,
    powerPreference: "high-performance",
  };
}

export function detectDevice(): DeviceProfile {
  const touchPrimary = queryTouchPrimary();
  const kind = classifyKind(touchPrimary);
  return {
    kind,
    touchPrimary,
    showTouchUi: touchPrimary,
    showKeyboardUi: !touchPrimary,
  };
}

export let device: DeviceProfile = detectDevice();
export let gfx: GfxSettings = gfxForProfile(device);

function applyDeviceDom(profile: DeviceProfile): void {
  const root = document.documentElement;
  const body = document.body;
  root.dataset.device = profile.kind;
  root.dataset.touchUi = profile.showTouchUi ? "1" : "0";
  root.classList.toggle("device-phone", profile.kind === "phone");
  root.classList.toggle("device-tablet", profile.kind === "tablet");
  root.classList.toggle("device-desktop", profile.kind === "desktop");

  body.classList.toggle("mobile", profile.touchPrimary);
  body.classList.toggle("touch", profile.touchPrimary);
  body.classList.toggle("desktop", !profile.touchPrimary);
  body.classList.toggle(
    "landscape",
    window.matchMedia("(orientation: landscape)").matches,
  );
  body.classList.toggle(
    "portrait",
    window.matchMedia("(orientation: portrait)").matches,
  );

  for (const el of document.querySelectorAll<HTMLElement>(".kb-hint, .desktop-only")) {
    el.classList.toggle("hidden", !profile.showKeyboardUi);
  }
  const pcHint = document.getElementById("pc-hint");
  if (pcHint) pcHint.classList.toggle("hidden", !profile.showKeyboardUi);
}

export function initDevice(): void {
  const refresh = (): void => {
    device = detectDevice();
    gfx = gfxForProfile(device);
    applyDeviceDom(device);
  };
  refresh();

  const media = [
    "(max-width: 820px)",
    "(pointer: coarse)",
    "(hover: none)",
    "(orientation: landscape)",
    "(orientation: portrait)",
  ];
  for (const q of media) {
    window.matchMedia(q).addEventListener("change", refresh);
  }
  window.addEventListener("orientationchange", refresh);
  window.addEventListener("resize", refresh);
}

export function effectivePixelRatio(): number {
  return Math.min(window.devicePixelRatio || 1, gfx.pixelRatioCap);
}