import {
  EARTH_R,
  G0,
  LAUNCH_LAT,
  LAUNCH_LON,
  Q,
  V3,
  clamp,
  copy3,
  cross3,
  density,
  dot3,
  len3,
  localFrame,
  mad3,
  norm3,
  qFromBasis,
  qIntegrate,
  qRot,
  latLonOf,
  qid,
  scale3,
  set3,
  sub3,
  surfacePoint,
  v3,
} from "./math";

export type StageSpec = {
  name: string;
  dry: number;
  fuel: number;
  thrustSL: number;
  thrustVac: number;
  ispSL: number;
  ispVac: number;
  booster?: boolean;
  plume: [number, number, number];
  /** Visual band along the rocket, base 0 to nose 1. */
  y0: number;
  y1: number;
};

export type Stage = StageSpec & {
  fuelLeft: number;
  dropped: boolean;
};

export type Craft = {
  name: string;
  area: number;
  cd: number;
  stability: number;
  stages: Stage[];
  pos: V3;
  vel: V3;
  q: Q;
  /** Body rates: x pitch, y roll, z yaw. Radians per second. */
  ang: V3;
  throttle: number;
  fairingMass: number;
  fairingGone: boolean;
  qDyn: number;
  twr: number;
  gLoad: number;
  time: number;
  heat: number;
};

export type Stick = {
  pitch: number;
  yaw: number;
  roll: number;
  sas: boolean;
};

const acc = v3();
const air = v3();
const rel = v3();
const nose = v3();
const axis = v3();
const bodyAxis = v3();
const up = v3();
const east = v3();
const north = v3();
const qOut: Q = qid();

export function makeStage(spec: StageSpec): Stage {
  return { ...spec, plume: [...spec.plume], fuelLeft: spec.fuel, dropped: false };
}

export function freshCraft(opts: {
  name: string;
  area: number;
  cd: number;
  stability: number;
  stages: StageSpec[];
  fairingMass?: number;
  lat?: number;
  lon?: number;
  alt?: number;
}): Craft {
  const pos = surfacePoint(v3(), opts.lat ?? LAUNCH_LAT, opts.lon ?? LAUNCH_LON, opts.alt ?? 3);
  const vel = v3();
  localFrame(pos, up, east, north);
  const q = qFromBasis(qid(), east, up, north);
  return {
    name: opts.name,
    area: opts.area,
    cd: opts.cd,
    stability: opts.stability,
    stages: opts.stages.map(makeStage),
    pos,
    vel,
    q,
    ang: v3(),
    throttle: 0,
    fairingMass: opts.fairingMass ?? 0,
    fairingGone: (opts.fairingMass ?? 0) <= 0,
    qDyn: 0,
    twr: 0,
    gLoad: 0,
    time: 0,
    heat: 0,
  };
}

export function wetMass(c: Craft): number {
  let m = c.fairingGone ? 0 : c.fairingMass;
  for (const s of c.stages) {
    if (s.dropped) continue;
    m += s.dry + Math.max(0, s.fuelLeft);
  }
  return Math.max(m, 1);
}

export function liveStages(c: Craft): Stage[] {
  return c.stages.filter((s) => !s.dropped);
}

/** Boosters burn with the first live core. Empty cores under a live stage are not burned. */
export function burningStages(c: Craft): Stage[] {
  const out: Stage[] = [];
  let core = false;
  for (const s of c.stages) {
    if (s.dropped) continue;
    if (s.booster) {
      if (!core && s.fuelLeft > 0) out.push(s);
      continue;
    }
    if (!core) {
      core = true;
      if (s.fuelLeft > 0) out.push(s);
    } else break;
  }
  return out;
}

export function jettisonFairing(c: Craft): boolean {
  if (c.fairingGone || c.fairingMass <= 0) return false;
  c.fairingGone = true;
  return true;
}

function isPayload(s: Stage): boolean {
  return s.fuel <= 1 && s.thrustSL <= 1 && s.thrustVac <= 1;
}

/** Drop spent boosters and the lowest empty core. Payload with no engine stays attached. */
export function releaseSpent(c: Craft): number[] {
  const dropped: number[] = [];
  let blocked = false;
  c.stages.forEach((s, i) => {
    if (s.dropped) return;
    if (s.booster) {
      if (s.fuelLeft <= 1) {
        s.dropped = true;
        dropped.push(i);
      }
      return;
    }
    if (blocked) return;
    if (isPayload(s)) {
      blocked = true;
      return;
    }
    if (s.fuelLeft <= 1) {
      s.dropped = true;
      dropped.push(i);
    } else {
      blocked = true;
    }
  });
  return dropped;
}

export function manualStage(c: Craft): number | null {
  for (let i = 0; i < c.stages.length; i++) {
    const s = c.stages[i];
    if (s.dropped) continue;
    s.dropped = true;
    s.fuelLeft = 0;
    return i;
  }
  return null;
}

function atmosphereThrust(stage: Stage, p: number, throttle: number): { thrust: number; mdot: number } {
  const pressure = clamp(p, 0, 1);
  const thrust = (stage.thrustVac + (stage.thrustSL - stage.thrustVac) * pressure) * throttle;
  const isp = stage.ispVac + (stage.ispSL - stage.ispVac) * pressure;
  const mdot = isp > 1 ? thrust / (isp * G0) : 0;
  return { thrust: Math.max(0, thrust), mdot };
}

/**
 * Advance the craft. `dt` may be large; the step is subdivided.
 * Returns names of stages that were released this call.
 */
export function stepCraft(c: Craft, dt: number, stick: Stick): number[] {
  const events: number[] = [];
  const sub = Math.max(1, Math.ceil(dt / 0.04));
  const h = dt / sub;
  for (let i = 0; i < sub; i++) events.push(...substep(c, h, stick));
  return events;
}

function substep(c: Craft, dt: number, stick: Stick): number[] {
  const released = releaseSpent(c);
  const mass = wetMass(c);
  const r = len3(c.pos) || 1;
  const alt = r - EARTH_R;
  const rho = density(alt);
  const p = clamp(rho / 1.225, 0, 1.4);

  copy3(rel, c.vel);
  const airspeed = len3(rel);
  c.qDyn = 0.5 * rho * airspeed * airspeed;

  const burning = burningStages(c);
  let thrust = 0;
  for (const s of burning) {
    const bit = atmosphereThrust(s, p, c.throttle);
    const room = Math.max(0, s.fuelLeft);
    const used = Math.min(room, bit.mdot * dt);
    const frac = bit.mdot * dt > 1e-8 ? used / (bit.mdot * dt) : 0;
    s.fuelLeft = room - used;
    thrust += bit.thrust * frac;
  }

  const g = -MU_OVER(r);
  set3(acc, c.pos.x * g, c.pos.y * g, c.pos.z * g);

  qRot(nose, c.q, { x: 0, y: 1, z: 0 });
  if (thrust > 0) mad3(acc, acc, nose, thrust / mass);

  if (airspeed > 1 && rho > 0) {
    const drag = (c.qDyn * c.cd * c.area) / mass;
    mad3(acc, acc, rel, -drag / airspeed);
    norm3(rel, rel);
    cross3(axis, nose, rel);
    qRot(bodyAxis, { x: -c.q.x, y: -c.q.y, z: -c.q.z, w: c.q.w }, axis);
    const aero = c.stability * rho * Math.min(airspeed, 900) * 0.0035;
    c.ang.x += bodyAxis.x * aero * dt;
    c.ang.y += bodyAxis.y * aero * dt;
    c.ang.z += bodyAxis.z * aero * dt;
    const damp = Math.min(2.2, rho * 1.1 + 0.12);
    c.ang.x -= c.ang.x * damp * dt;
    c.ang.y -= c.ang.y * damp * dt;
    c.ang.z -= c.ang.z * damp * dt;
  }

  // SFS-like: SAS is rate-command (stick = target rate). Off = torque, rocket can tumble.
  const maxRate = 1.45;
  if (stick.sas) {
    const k = 11;
    c.ang.x += (stick.pitch * maxRate - c.ang.x) * k * dt;
    c.ang.z += (stick.yaw * maxRate - c.ang.z) * k * dt;
    c.ang.y += (stick.roll * maxRate - c.ang.y) * k * dt;
  } else {
    const torque = 3.8;
    c.ang.x += stick.pitch * torque * dt;
    c.ang.z += stick.yaw * torque * dt;
    c.ang.y += stick.roll * torque * dt;
    const vac = 0.18;
    c.ang.x -= c.ang.x * vac * dt;
    c.ang.y -= c.ang.y * vac * dt;
    c.ang.z -= c.ang.z * vac * dt;
  }

  mad3(c.vel, c.vel, acc, dt);
  const speedNow = len3(c.vel);
  if (speedNow > 30_000) scale3(c.vel, c.vel, 30_000 / speedNow);
  mad3(c.pos, c.pos, c.vel, dt);
  const radiusNow = len3(c.pos);
  if (radiusNow > 8e7) scale3(c.pos, c.pos, 8e7 / radiusNow);
  qIntegrate(qOut, c.q, c.ang, dt);
  c.q.x = qOut.x;
  c.q.y = qOut.y;
  c.q.z = qOut.z;
  c.q.w = qOut.w;

  c.time += dt;
  c.twr = thrust / (mass * 9.80665);
  c.gLoad = len3(acc) / 9.80665;

  const altNow = len3(c.pos) - EARTH_R;
  const vr = dot3(c.pos, c.vel) / (len3(c.pos) || 1);
  const heating = c.qDyn * airspeed * 2.2e-12;
  const cool = altNow > 90_000 ? 0.35 : 0.12;
  c.heat = Math.max(0, c.heat + (heating - cool) * dt);
  if (c.heat > 1.65 && c.qDyn > 40_000) {
    c.heat = 9;
  }

  // Bolted to the pad until TWR > 1. Do not slide/hop from a 10% throttle twitch.
  if (altNow < 18 && c.twr < 1.02 && vr < 12) {
    const ll = latLonOf(c.pos);
    surfacePoint(c.pos, ll.lat, ll.lon, 3);
    set3(c.vel, 0, 0, 0);
    if (c.twr < 0.88) {
      c.ang.x *= 0.12;
      c.ang.y *= 0.12;
      c.ang.z *= 0.12;
    }
  }
  return released;
}

function MU_OVER(r: number): number {
  return 3.986004418e14 / (r * r * r);
}

export function altitudeOf(c: Craft): number {
  return len3(c.pos) - EARTH_R;
}

export function radialRate(c: Craft): number {
  const r = len3(c.pos) || 1;
  return dot3(c.pos, c.vel) / r;
}

export function destroyCraft(c: Craft): boolean {
  return altitudeOf(c) < 0 && c.time > 2 && radialRate(c) < -20;
}

export function fuelFraction(c: Craft): { name: string; fuel: number; cap: number; booster: boolean }[] {
  return c.stages
    .filter((s) => !s.dropped)
    .map((s) => ({ name: s.name, fuel: Math.max(0, s.fuelLeft), cap: s.fuel, booster: !!s.booster }));
}
