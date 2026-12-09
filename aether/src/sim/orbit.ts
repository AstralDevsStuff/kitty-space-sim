import {
  EARTH_R,
  MU,
  V3,
  add3,
  clamp,
  copy3,
  cross3,
  dot3,
  len3,
  mad3,
  norm3,
  scale3,
  sub3,
  v3,
} from "./math";

export type Elements = {
  e: number;
  a: number;
  energy: number;
  peri: number;
  apo: number;
  periAlt: number;
  apoAlt: number;
  hyperbolic: boolean;
};

const h = v3();
const eVec = v3();
const tmp = v3();
const tmp2 = v3();

export function elements(pos: V3, vel: V3): Elements {
  const r = len3(pos) || 1;
  const v = len3(vel);
  cross3(h, pos, vel);
  cross3(tmp, vel, h);
  scale3(tmp, tmp, 1 / MU);
  scale3(tmp2, pos, 1 / r);
  sub3(eVec, tmp, tmp2);
  const e = len3(eVec);
  const energy = (v * v) / 2 - MU / r;
  const hyperbolic = energy >= -1e-4;
  const a = Math.abs(energy) < 1e-8 ? Infinity : -MU / (2 * energy);
  const peri = Number.isFinite(a) ? a * (1 - e) : r;
  const apo = hyperbolic || !Number.isFinite(a) ? Infinity : a * (1 + e);
  return {
    e,
    a,
    energy,
    peri,
    apo,
    periAlt: peri - EARTH_R,
    apoAlt: Number.isFinite(apo) ? apo - EARTH_R : Infinity,
    hyperbolic,
  };
}

export function timeToApoapsis(pos: V3, vel: V3): number | null {
  const el = elements(pos, vel);
  if (el.hyperbolic || !Number.isFinite(el.a) || el.a <= 0) return null;
  if (el.e < 1e-4) return 0;
  const r = len3(pos) || 1;
  const vr = dot3(pos, vel) / r;
  cross3(h, pos, vel);
  cross3(tmp, vel, h);
  scale3(tmp, tmp, 1 / MU);
  scale3(tmp2, pos, 1 / r);
  sub3(eVec, tmp, tmp2);
  const e = len3(eVec) || 1e-8;
  const cosNu = clamp(dot3(eVec, pos) / (e * r), -1, 1);
  const nu = Math.acos(cosNu);
  const trueA = vr >= 0 ? nu : Math.PI * 2 - nu;
  const cosE = clamp((e + Math.cos(trueA)) / (1 + e * Math.cos(trueA)), -1, 1);
  let E = Math.acos(cosE);
  if (trueA > Math.PI) E = Math.PI * 2 - E;
  const n = Math.sqrt(MU / (el.a * el.a * el.a));
  const M = E - e * Math.sin(E);
  let dM = Math.PI - M;
  if (dM < 0) dM += Math.PI * 2;
  return dM / n;
}

const ehat = v3();
const hhat = v3();
const phat = v3();
const radial = v3();

/** Closed orbit samples in inertial space, or null on an escape trajectory. */
export function sampleEllipse(pos: V3, vel: V3, count = 192): V3[] | null {
  const el = elements(pos, vel);
  if (el.hyperbolic || !Number.isFinite(el.a) || el.a <= 0 || el.e >= 1) return null;
  cross3(h, pos, vel);
  norm3(hhat, h);
  if (el.e > 1e-3) {
    cross3(tmp, vel, h);
    scale3(tmp, tmp, 1 / MU);
    scale3(tmp2, pos, 1 / len3(pos));
    sub3(eVec, tmp, tmp2);
    norm3(ehat, eVec);
  } else {
    norm3(ehat, pos);
  }
  cross3(phat, hhat, ehat);
  norm3(phat, phat);
  const pts: V3[] = [];
  const p = el.a * (1 - el.e * el.e);
  for (let i = 0; i <= count; i++) {
    const nu = (i / count) * Math.PI * 2;
    const radius = p / (1 + el.e * Math.cos(nu));
    scale3(radial, ehat, Math.cos(nu) * radius);
    mad3(radial, radial, phat, Math.sin(nu) * radius);
    pts.push(copy3(v3(), radial));
  }
  return pts;
}

const pPos = v3();
const pVel = v3();
const pAcc = v3();

/** Gravity-only path for the flight line. Points are inertial. */
export function predictPath(pos: V3, vel: V3, seconds = 600, step = 4): V3[] {
  copy3(pPos, pos);
  copy3(pVel, vel);
  const pts: V3[] = [copy3(v3(), pPos)];
  const n = Math.min(400, Math.ceil(seconds / step));
  for (let i = 0; i < n; i++) {
    const r = len3(pPos) || 1;
    if (r < EARTH_R * 0.98) break;
    const g = -MU / (r * r * r);
    scale3(pAcc, pPos, g);
    mad3(pVel, pVel, pAcc, step);
    mad3(pPos, pPos, pVel, step);
    if (i % 2 === 0) pts.push(copy3(v3(), pPos));
  }
  return pts;
}

export function flightAngles(pos: V3, vel: V3): { alt: number; radial: number; horizontal: number; speed: number } {
  const r = len3(pos) || 1;
  const speed = len3(vel);
  const radialVel = dot3(pos, vel) / r;
  const horizontal = Math.sqrt(Math.max(0, speed * speed - radialVel * radialVel));
  return { alt: r - EARTH_R, radial: radialVel, horizontal, speed };
}
