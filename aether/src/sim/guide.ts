import { burningStages, Craft, Stick } from "./craft";
import {
  V3,
  clamp,
  cross3,
  dot3,
  len3,
  localFrame,
  norm3,
  qRot,
  scale3,
  set3,
  v3,
} from "./math";
import { elements, flightAngles, timeToApoapsis } from "./orbit";

export type GuideMode = "ascent" | "stability" | "prograde" | "retrograde" | "manual";

export const GUIDE_CYCLE: GuideMode[] = ["manual", "ascent", "stability", "prograde", "retrograde"];

export function guideLabel(mode: GuideMode): string {
  switch (mode) {
    case "ascent":
      return "Ascent";
    case "stability":
      return "Stability";
    case "prograde":
      return "Prograde";
    case "retrograde":
      return "Retrograde";
    default:
      return "Manual";
  }
}

export type GuideOut = {
  stick: Stick;
  throttle: number;
  phase: string;
};

const up = v3();
const east = v3();
const north = v3();
const desired = v3();
const prograde = v3();
const nose = v3();
const err = v3();
const errBody = v3();
const conj = { x: 0, y: 0, z: 0, w: 1 };

function toward(c: Craft, dir: V3, sas: boolean): Stick {
  norm3(desired, dir);
  qRot(nose, c.q, { x: 0, y: 1, z: 0 });
  if (dot3(nose, desired) < -0.2) {
    localFrame(c.pos, up, east, north);
    desired.x += east.x * 0.35;
    desired.y += east.y * 0.35;
    desired.z += east.z * 0.35;
    norm3(desired, desired);
  }
  cross3(err, nose, desired);
  conj.x = -c.q.x;
  conj.y = -c.q.y;
  conj.z = -c.q.z;
  conj.w = c.q.w;
  qRot(errBody, conj, err);
  const p = 3.1;
  const d = 2.1;
  return {
    pitch: clamp(errBody.x * p - c.ang.x * d, -1, 1),
    yaw: clamp(errBody.z * p - c.ang.z * d, -1, 1),
    roll: clamp(-c.ang.y * 2.4, -1, 1),
    sas,
  };
}

function noBurn(c: Craft): boolean {
  return burningStages(c).length === 0;
}

export function guide(
  c: Craft,
  mode: GuideMode,
  manual: Stick & { throttle: number },
  targetApo = 185_000,
  targetPeri = 175_000,
): GuideOut {
  if (mode === "manual") {
    return {
      stick: { pitch: manual.pitch, yaw: manual.yaw, roll: manual.roll, sas: manual.sas },
      throttle: manual.throttle,
      phase: manual.sas ? "Manual + SAS" : "Manual",
    };
  }
  if (mode === "stability") {
    return {
      stick: { pitch: manual.pitch, yaw: manual.yaw, roll: manual.roll, sas: true },
      throttle: manual.throttle,
      phase: "Stability",
    };
  }

  localFrame(c.pos, up, east, north);
  const angles = flightAngles(c.pos, c.vel);
  const el = elements(c.pos, c.vel);

  if (mode === "prograde" || mode === "retrograde") {
    if (angles.speed < 5) copyUp();
    else {
      norm3(prograde, c.vel);
      if (mode === "retrograde") scale3(prograde, prograde, -1);
      copy3(desired, prograde);
    }
    return {
      stick: toward(c, desired, true),
      throttle: noBurn(c) ? 0 : manual.throttle,
      phase: mode === "prograde" ? "Prograde" : "Retrograde",
    };
  }

  let throttle = 1;
  let phase = "Liftoff";
  copyUp();

  const inOrbit = !el.hyperbolic && el.periAlt > targetPeri && el.e < 0.08;
  const tta = timeToApoapsis(c.pos, c.vel);
  const horizontal = angles.horizontal;

  if (inOrbit) {
    if (angles.speed > 8) norm3(desired, c.vel);
    throttle = 0;
    phase = "Orbit";
  } else if (angles.alt < 900) {
    phase = "Liftoff";
    throttle = 1;
  } else if (horizontal < 7450 && el.apoAlt < 800_000) {
    phase = "Ascent";
    let theta = 0;
    if (angles.alt > 1_200) {
      const t = clamp((angles.alt - 1_200) / 62_000, 0, 1);
      theta = Math.pow(t, 0.62) * 1.2;
    }
    if (el.apoAlt > 110_000 && horizontal < 6_800) theta += 0.55;
    if (el.apoAlt < 70_000 && angles.alt > 32_000) theta -= 0.35;
    if (angles.radial < -40 && angles.alt < 100_000 && horizontal < 6_500) theta -= 0.4;
    const maxTheta = horizontal > 7_000 ? 1.52 : 1.32;
    theta = clamp(theta, 0, maxTheta);
    const ca = Math.cos(theta);
    const sa = Math.sin(theta);
    set3(desired, up.x * ca + east.x * sa, up.y * ca + east.y * sa, up.z * ca + east.z * sa);
    norm3(desired, desired);
    throttle = el.apoAlt > 420_000 ? 0.25 : 1;
  } else if (!el.hyperbolic && el.periAlt < targetPeri) {
    const flat = horizontal > 6_600;
    const upShare = flat ? 0.02 : 0.2;
    set3(
      desired,
      east.x * (1 - upShare) + up.x * upShare,
      east.y * (1 - upShare) + up.y * upShare,
      east.z * (1 - upShare) + up.z * upShare,
    );
    norm3(desired, desired);
    const nearApo = tta == null || tta < 50 || angles.radial < 15;
    if (noBurn(c)) {
      throttle = 0;
      phase = "Coast";
    } else if (angles.alt > 100_000 && nearApo && el.apoAlt > 140_000) {
      throttle = 1;
      phase = "Circularize";
      if (angles.speed > 20) norm3(desired, c.vel);
      const upComp = desired.x * up.x + desired.y * up.y + desired.z * up.z;
      if (upComp < 0) {
        desired.x -= up.x * upComp;
        desired.y -= up.y * upComp;
        desired.z -= up.z * upComp;
        norm3(desired, desired);
      }
    } else {
      throttle = 0;
      phase = "Coast";
    }
  } else if (el.hyperbolic) {
    if (angles.speed > 8) norm3(desired, c.vel);
    throttle = 0;
    phase = "Escape";
  } else {
    if (angles.speed > 8) norm3(desired, c.vel);
    throttle = 0;
    phase = "Orbit";
  }

  if (noBurn(c)) throttle = 0;
  return { stick: toward(c, desired, true), throttle, phase };
}

function copyUp(): void {
  desired.x = up.x;
  desired.y = up.y;
  desired.z = up.z;
}

function copy3(out: V3, a: V3): void {
  out.x = a.x;
  out.y = a.y;
  out.z = a.z;
}
