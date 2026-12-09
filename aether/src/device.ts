/** Phone vs desktop — drives touch UI vs WASD/keyboard hints (see style.css + main.ts). */
export type DeviceKind = "phone" | "desktop";

export interface DeviceProfile {
  kind: DeviceKind;
  /** Coarse pointer or narrow viewport — on-screen stick/throttle. */
  touchPrimary: boolean;
  showTouchUi: boolean;
  showKeyboardUi: boolean;
}

function queryTouchPrimary(): boolean {
  const narrow = window.matchMedia("(max-width: 820px)").matches;
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const noHover = window.matchMedia("(hover: none)").matches;
  return narrow || coarse || (noHover && coarse);
}

export function detectDevice(): DeviceProfile {
  const touchPrimary = queryTouchPrimary();
  const kind: DeviceKind = touchPrimary ? "phone" : "desktop";
  return {
    kind,
    touchPrimary,
    showTouchUi: touchPrimary,
    showKeyboardUi: !touchPrimary,
  };
}

/** Live profile; refreshed on viewport / pointer media changes. */
export let device: DeviceProfile = detectDevice();

function applyDeviceDom(profile: DeviceProfile): void {
  const root = document.documentElement;
  root.dataset.device = profile.kind;
  root.dataset.touchUi = profile.showTouchUi ? "1" : "0";
  root.classList.toggle("device-phone", profile.kind === "phone");
  root.classList.toggle("device-desktop", profile.kind === "desktop");

  for (const el of document.querySelectorAll<HTMLElement>(".kb-hint, .desktop-only")) {
    el.classList.toggle("hidden", !profile.showKeyboardUi);
  }
  const pcHint = document.getElementById("pc-hint");
  if (pcHint) pcHint.classList.toggle("hidden", !profile.showKeyboardUi);
}

export function initDevice(): void {
  const refresh = (): void => {
    device = detectDevice();
    applyDeviceDom(device);
  };
  refresh();

  const media = ["(max-width: 820px)", "(pointer: coarse)", "(hover: none)"];
  for (const q of media) {
    window.matchMedia(q).addEventListener("change", refresh);
  }
  window.addEventListener("orientationchange", refresh);
}