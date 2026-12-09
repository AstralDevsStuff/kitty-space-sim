import { freshCraft, jettisonFairing, stepCraft } from "../src/sim/craft";
import { VEHICLES } from "../src/sim/catalog";
import { guide } from "../src/sim/guide";
import { altitudeOf } from "../src/sim/craft";
import { elements } from "../src/sim/orbit";
import { TEMPLATES, compileParts } from "../src/sim/parts";
import { KARMAN } from "../src/sim/math";

const manual = { pitch: 0, yaw: 0, roll: 0, throttle: 1, sas: true };

function fly(name: string, make: () => ReturnType<typeof freshCraft>) {
  const c = make();
  let maxAlt = 0;
  let karman = false;
  let crashed = false;
  const dt = 0.1;
  for (let t = 0; t < 2400; t += dt) {
    const g = guide(c, "ascent", manual);
    c.throttle = g.throttle;
    if (!c.fairingGone && altitudeOf(c) > KARMAN) jettisonFairing(c);
    stepCraft(c, dt, g.stick);
    const alt = altitudeOf(c);
    if (alt > maxAlt) maxAlt = alt;
    if (alt >= KARMAN) karman = true;
    if (alt < 0 && c.time > 8) {
      crashed = true;
      break;
    }
    const el = elements(c.pos, c.vel);
    if (!el.hyperbolic && el.periAlt > 160_000 && el.e < 0.1 && alt > 120_000) {
      console.log(
        `${name.padEnd(16)} ORBIT   apo ${(el.apoAlt / 1000).toFixed(0)} km  peri ${(el.periAlt / 1000).toFixed(0)} km  e ${el.e.toFixed(3)}  t ${c.time.toFixed(0)}s  phase ${g.phase}`,
      );
      return;
    }
    if (g.phase === "Escape" && alt > 200_000) {
      console.log(`${name.padEnd(16)} ESCAPE  max ${(maxAlt / 1000).toFixed(0)} km`);
      return;
    }
  }
  const el = elements(c.pos, c.vel);
  console.log(
    `${name.padEnd(16)} ${crashed ? "CRASH" : "END"}    max ${(maxAlt / 1000).toFixed(1)} km  karman ${karman}  apo ${Number.isFinite(el.apoAlt) ? (el.apoAlt / 1000).toFixed(1) : "inf"}  peri ${(el.periAlt / 1000).toFixed(1)}  e ${el.e.toFixed(3)}  alt ${(altitudeOf(c) / 1000).toFixed(1)}  t ${c.time.toFixed(0)}`,
  );
}

for (const v of VEHICLES) {
  fly(v.name, () =>
    freshCraft({
      name: v.name,
      area: v.area,
      cd: v.cd,
      stability: v.stability,
      stages: v.stages,
      fairingMass: v.fairingMass,
    }),
  );
}

for (const t of TEMPLATES) {
  const spec = compileParts(t.name, t.parts);
  fly(t.name, () =>
    freshCraft({
      name: spec.name,
      area: spec.area,
      cd: spec.cd,
      stability: spec.stability,
      stages: spec.stages,
      fairingMass: spec.fairingMass,
    }),
  );
}
