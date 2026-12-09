export type V3 = { x: number; y: number; z: number };
export type Q = { x: number; y: number; z: number; w: number };

export const EARTH_R = 6_371_000;
export const MU = 3.986004418e14;
export const G0 = 9.80665;
export const OMEGA = 7.292115e-5;
export const KARMAN = 100_000;
export const RHO0 = 1.225;
export const SCALE_H = 8_500;
export const LAUNCH_LAT = (28.5721 * Math.PI) / 180;
export const LAUNCH_LON = (-80.649 * Math.PI) / 180;

export function v3(x = 0, y = 0, z = 0): V3 {
  return { x, y, z };
}

export function qid(): Q {
  return { x: 0, y: 0, z: 0, w: 1 };
}

export function copy3(out: V3, a: V3): V3 {
  out.x = a.x;
  out.y = a.y;
  out.z = a.z;
  return out;
}

export function set3(out: V3, x: number, y: number, z: number): V3 {
  out.x = x;
  out.y = y;
  out.z = z;
  return out;
}

export function add3(out: V3, a: V3, b: V3): V3 {
  out.x = a.x + b.x;
  out.y = a.y + b.y;
  out.z = a.z + b.z;
  return out;
}

export function sub3(out: V3, a: V3, b: V3): V3 {
  out.x = a.x - b.x;
  out.y = a.y - b.y;
  out.z = a.z - b.z;
  return out;
}

export function scale3(out: V3, a: V3, s: number): V3 {
  out.x = a.x * s;
  out.y = a.y * s;
  out.z = a.z * s;
  return out;
}

export function mad3(out: V3, a: V3, b: V3, s: number): V3 {
  out.x = a.x + b.x * s;
  out.y = a.y + b.y * s;
  out.z = a.z + b.z * s;
  return out;
}

export function dot3(a: V3, b: V3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function len3(a: V3): number {
  return Math.hypot(a.x, a.y, a.z);
}

export function cross3(out: V3, a: V3, b: V3): V3 {
  const x = a.y * b.z - a.z * b.y;
  const y = a.z * b.x - a.x * b.z;
  const z = a.x * b.y - a.y * b.x;
  out.x = x;
  out.y = y;
  out.z = z;
  return out;
}

export function norm3(out: V3, a: V3): V3 {
  const l = len3(a) || 1;
  out.x = a.x / l;
  out.y = a.y / l;
  out.z = a.z / l;
  return out;
}

export function lerp3(out: V3, a: V3, b: V3, t: number): V3 {
  out.x = a.x + (b.x - a.x) * t;
  out.y = a.y + (b.y - a.y) * t;
  out.z = a.z + (b.z - a.z) * t;
  return out;
}

export function clamp(n: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, n));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(a: number, b: number, x: number): number {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

export function qCopy(out: Q, a: Q): Q {
  out.x = a.x;
  out.y = a.y;
  out.z = a.z;
  out.w = a.w;
  return out;
}

export function qNorm(out: Q, a: Q): Q {
  const l = Math.hypot(a.x, a.y, a.z, a.w) || 1;
  out.x = a.x / l;
  out.y = a.y / l;
  out.z = a.z / l;
  out.w = a.w / l;
  return out;
}

export function qMul(out: Q, a: Q, b: Q): Q {
  const x = a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y;
  const y = a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x;
  const z = a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w;
  const w = a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z;
  out.x = x;
  out.y = y;
  out.z = z;
  out.w = w;
  return out;
}

export function qConj(out: Q, a: Q): Q {
  out.x = -a.x;
  out.y = -a.y;
  out.z = -a.z;
  out.w = a.w;
  return out;
}

export function qRot(out: V3, q: Q, v: V3): V3 {
  const tx = 2 * (q.y * v.z - q.z * v.y);
  const ty = 2 * (q.z * v.x - q.x * v.z);
  const tz = 2 * (q.x * v.y - q.y * v.x);
  out.x = v.x + q.w * tx + (q.y * tz - q.z * ty);
  out.y = v.y + q.w * ty + (q.z * tx - q.x * tz);
  out.z = v.z + q.w * tz + (q.x * ty - q.y * tx);
  return out;
}

/** Body X, Y, Z axes expressed in world space become the quaternion. */
export function qFromBasis(out: Q, x: V3, y: V3, z: V3): Q {
  const m00 = x.x;
  const m10 = x.y;
  const m20 = x.z;
  const m01 = y.x;
  const m11 = y.y;
  const m21 = y.z;
  const m02 = z.x;
  const m12 = z.y;
  const m22 = z.z;
  const trace = m00 + m11 + m22;
  if (trace > 0) {
    const s = Math.sqrt(trace + 1) * 2;
    out.w = 0.25 * s;
    out.x = (m21 - m12) / s;
    out.y = (m02 - m20) / s;
    out.z = (m10 - m01) / s;
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    out.w = (m21 - m12) / s;
    out.x = 0.25 * s;
    out.y = (m01 + m10) / s;
    out.z = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    out.w = (m02 - m20) / s;
    out.x = (m01 + m10) / s;
    out.y = 0.25 * s;
    out.z = (m12 + m21) / s;
  } else {
    const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
    out.w = (m10 - m01) / s;
    out.x = (m02 + m20) / s;
    out.y = (m12 + m21) / s;
    out.z = 0.25 * s;
  }
  return qNorm(out, out);
}

export function qIntegrate(out: Q, q: Q, w: V3, dt: number): Q {
  const hx = w.x * dt * 0.5;
  const hy = w.y * dt * 0.5;
  const hz = w.z * dt * 0.5;
  const dq = qMul(out, q, { x: hx, y: hy, z: hz, w: 1 });
  return qNorm(out, dq);
}

export function surfacePoint(out: V3, lat: number, lon: number, alt: number): V3 {
  const r = EARTH_R + alt;
  const cl = Math.cos(lat);
  out.x = r * cl * Math.cos(lon);
  out.y = r * Math.sin(lat);
  out.z = r * cl * Math.sin(lon);
  return out;
}

export function latLonOf(pos: V3): { lat: number; lon: number; alt: number } {
  const r = len3(pos) || 1;
  return {
    lat: Math.asin(clamp(pos.y / r, -1, 1)),
    lon: Math.atan2(pos.z, pos.x),
    alt: r - EARTH_R,
  };
}

export function density(alt: number): number {
  if (alt > 180_000) return 0;
  return RHO0 * Math.exp(-Math.max(-2000, alt) / SCALE_H);
}

export function airVelocity(out: V3, pos: V3): V3 {
  out.x = -OMEGA * pos.z;
  out.y = 0;
  out.z = OMEGA * pos.x;
  return out;
}

export function localFrame(pos: V3, up: V3, east: V3, north: V3): void {
  norm3(up, pos);
  const pole = { x: 0, y: 1, z: 0 };
  cross3(east, up, pole);
  if (len3(east) < 1e-6) set3(east, 1, 0, 0);
  norm3(east, east);
  cross3(north, east, up);
  norm3(north, north);
}

export function formatAlt(m: number): string {
  if (!Number.isFinite(m)) return "escape";
  const a = Math.abs(m);
  const sign = m < 0 ? "-" : "";
  if (a >= 100_000) return `${sign}${(a / 1000).toFixed(1)} km`;
  if (a >= 1000) return `${sign}${(a / 1000).toFixed(2)} km`;
  return `${sign}${a.toFixed(0)} m`;
}

export function formatSpeed(mps: number): string {
  if (!Number.isFinite(mps)) return "—";
  if (Math.abs(mps) >= 1000) return `${(mps / 1000).toFixed(2)} km/s`;
  return `${mps.toFixed(0)} m/s`;
}
