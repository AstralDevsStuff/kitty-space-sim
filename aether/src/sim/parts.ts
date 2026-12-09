import { StageSpec } from "./craft";
import { VehicleSpec } from "./catalog";

export type PartRole = "stack" | "decoupler" | "radial" | "fairing";

export type PartDef = {
  id: string;
  name: string;
  blurb: string;
  height: number;
  radius: number;
  dry: number;
  fuel: number;
  thrustSL: number;
  thrustVac: number;
  ispSL: number;
  ispVac: number;
  stability: number;
  role: PartRole;
  plume?: [number, number, number];
  paint: string;
  accent: string;
};

const sea: [number, number, number] = [1, 0.6, 0.25];
const vac: [number, number, number] = [0.7, 0.82, 1];
const solid: [number, number, number] = [1, 0.74, 0.35];

export const PARTS: PartDef[] = [
  { id: "capsule", name: "Crew capsule", blurb: "A place to sit. Stays attached until you stage it.", height: 3.4, radius: 1.7, dry: 4_200, fuel: 0, thrustSL: 0, thrustVac: 0, ispSL: 0, ispVac: 0, stability: 0.05, role: "stack", paint: "#f4f1ea", accent: "#c4a574" },
  { id: "probe", name: "Probe core", blurb: "Uncrewed nose. Light, and it still flies.", height: 1.2, radius: 0.7, dry: 280, fuel: 40, thrustSL: 0, thrustVac: 0, ispSL: 0, ispVac: 0, stability: 0, role: "stack", paint: "#d9dee6", accent: "#6f8fa8" },
  { id: "nose", name: "Nose cone", blurb: "Just a point. Low drag, no fuel.", height: 2.2, radius: 1.15, dry: 350, fuel: 0, thrustSL: 0, thrustVac: 0, ispSL: 0, ispVac: 0, stability: 0.04, role: "stack", paint: "#f7f7f5", accent: "#b7bcc4" },
  { id: "fairing", name: "Payload fairing", blurb: "Sheds itself once you are above the Kármán line.", height: 6.5, radius: 1.85, dry: 1_600, fuel: 0, thrustSL: 0, thrustVac: 0, ispSL: 0, ispVac: 0, stability: 0.08, role: "fairing", paint: "#f3f4f6", accent: "#9aa3ad" },
  { id: "tank-s", name: "Tank, 2 m", blurb: "Short tank for kick stages and small launchers.", height: 2.4, radius: 1.15, dry: 380, fuel: 6_500, thrustSL: 0, thrustVac: 0, ispSL: 0, ispVac: 0, stability: 0, role: "stack", paint: "#f2f0eb", accent: "#2a2e33" },
  { id: "tank-m", name: "Tank, 6 m", blurb: "The everyday tank.", height: 6, radius: 1.85, dry: 1_800, fuel: 42_000, thrustSL: 0, thrustVac: 0, ispSL: 0, ispVac: 0, stability: 0, role: "stack", paint: "#f4f2ec", accent: "#24282d" },
  { id: "tank-l", name: "Tank, 12 m", blurb: "A long core tank. Heavy when full.", height: 12, radius: 1.85, dry: 3_400, fuel: 92_000, thrustSL: 0, thrustVac: 0, ispSL: 0, ispVac: 0, stability: 0, role: "stack", paint: "#f7f5f0", accent: "#1e2226" },
  { id: "tank-wide", name: "Wide tank", blurb: "Five-meter class. For heavy stacks.", height: 10, radius: 2.5, dry: 6_000, fuel: 160_000, thrustSL: 0, thrustVac: 0, ispSL: 0, ispVac: 0, stability: 0, role: "stack", paint: "#eeeae2", accent: "#3a342c" },
  { id: "merlin", name: "Sea engine", blurb: "One sea-level engine. About 845 kN on the pad.", height: 2.2, radius: 0.9, dry: 750, fuel: 0, thrustSL: 845_000, thrustVac: 981_000, ispSL: 282, ispVac: 311, stability: 0, role: "stack", plume: sea, paint: "#2b3036", accent: "#8d949c" },
  { id: "triple", name: "Engine triple", blurb: "Three sea-level bells on one thrust structure.", height: 2.4, radius: 1.7, dry: 2_200, fuel: 0, thrustSL: 2_530_000, thrustVac: 2_900_000, ispSL: 282, ispVac: 311, stability: 0, role: "stack", plume: sea, paint: "#262b31", accent: "#a8b0b8" },
  { id: "vacuum", name: "Vacuum engine", blurb: "A large bell. Weak in the air, strong once the sky is black.", height: 3.1, radius: 1.35, dry: 900, fuel: 0, thrustSL: 280_000, thrustVac: 981_000, ispSL: 250, ispVac: 348, stability: 0, role: "stack", plume: vac, paint: "#30343a", accent: "#d7dbe0" },
  { id: "heavy", name: "Heavy engine", blurb: "A single very large chamber. For wide tanks.", height: 4.2, radius: 1.9, dry: 8_400, fuel: 0, thrustSL: 6_770_000, thrustVac: 7_770_000, ispSL: 263, ispVac: 304, stability: 0, role: "stack", plume: sea, paint: "#3a332c", accent: "#c9b59a" },
  { id: "hydro", name: "Hydrolox engine", blurb: "High specific impulse. Bring a lot of tank.", height: 2.6, radius: 1.1, dry: 1_400, fuel: 0, thrustSL: 1_450_000, thrustVac: 1_860_000, ispSL: 366, ispVac: 452, stability: 0, role: "stack", plume: [0.65, 0.84, 1], paint: "#cfd6dc", accent: "#7f8b96" },
  { id: "srb", name: "Solid booster", blurb: "Side-mounted. Burns with the core, then falls away.", height: 14, radius: 0.85, dry: 4_000, fuel: 42_000, thrustSL: 1_250_000, thrustVac: 1_400_000, ispSL: 250, ispVac: 270, stability: 0.05, role: "radial", plume: solid, paint: "#f0f0ec", accent: "#222" },
  { id: "decoupler", name: "Decoupler", blurb: "Splits the stack. Everything below it is the next stage to drop.", height: 0.35, radius: 1.85, dry: 180, fuel: 0, thrustSL: 0, thrustVac: 0, ispSL: 0, ispVac: 0, stability: 0, role: "decoupler", paint: "#c4552a", accent: "#6e2c16" },
  { id: "fins", name: "Fin set", blurb: "Four fins. They weathercock the rocket into the wind.", height: 1.6, radius: 2.4, dry: 280, fuel: 0, thrustSL: 0, thrustVac: 0, ispSL: 0, ispVac: 0, stability: 0.45, role: "stack", paint: "#2c3138", accent: "#8b929a" },
  { id: "rcs", name: "RCS module", blurb: "A little extra attitude authority, counted as stability.", height: 0.6, radius: 1.85, dry: 220, fuel: 180, thrustSL: 0, thrustVac: 0, ispSL: 0, ispVac: 0, stability: 0.15, role: "stack", paint: "#d5d8dc", accent: "#66707a" },
];

const byId = new Map(PARTS.map((p) => [p.id, p]));

export function partById(id: string): PartDef {
  const p = byId.get(id);
  if (!p) throw new Error(`Unknown part ${id}`);
  return p;
}

export const TEMPLATES: { id: string; name: string; blurb: string; parts: string[] }[] = [
  {
    id: "sounding",
    name: "Sounding",
    blurb: "A small stack aimed at the Kármán line.",
    parts: ["fins", "merlin", "tank-s", "tank-s", "tank-s", "tank-s", "nose"],
  },
  {
    id: "orbital",
    name: "Orbital",
    blurb: "Two stages. Sea-level triple underneath, vacuum engine above.",
    parts: ["fins", "triple", "tank-m", "tank-l", "decoupler", "vacuum", "tank-m", "capsule"],
  },
  {
    id: "heavy",
    name: "Heavy",
    blurb: "Wide core, two solids, and a hydrolox upper stage.",
    parts: ["fins", "srb", "srb", "heavy", "tank-wide", "tank-wide", "decoupler", "hydro", "tank-wide", "fairing", "capsule"],
  },
];

/** parts are bottom → top. */
export function compileParts(name: string, ids: string[]): VehicleSpec {
  const parts = ids.map(partById);
  const radials = parts.filter((p) => p.role === "radial");
  const fairing = parts.filter((p) => p.role === "fairing");
  const column = parts.filter((p) => p.role !== "radial");

  type Group = PartDef[];
  const groups: Group[] = [];
  let cur: Group = [];
  for (const p of column) {
    cur.push(p);
    if (p.role === "decoupler") {
      groups.push(cur);
      cur = [];
    }
  }
  if (cur.length) groups.push(cur);
  if (!groups.length) groups.push([]);

  const stages: StageSpec[] = [];
  if (radials.length) {
    stages.push(sumGroup("Radial boosters", radials, true));
  }
  groups.forEach((g, i) => {
    const label = groups.length === 1 ? "Stage" : i === groups.length - 1 ? "Upper stage" : `Stage ${i + 1}`;
    stages.push(sumGroup(radials.length && i === 0 ? "Core" : label, g, false));
  });

  let height = 0;
  let radius = 0.6;
  let stability = 0.25;
  for (const p of column) {
    height += p.height;
    radius = Math.max(radius, p.radius);
    stability += p.stability;
  }
  for (const p of radials) stability += p.stability * 0.25;

  const span = Math.max(height, 1);
  let y = 0;
  const bandFor = (group: PartDef[], booster: boolean) => {
    const h = group.reduce((s, p) => s + (p.role === "radial" ? 0 : p.height), 0);
    if (booster) return { y0: 0, y1: Math.min(0.72, (h || 8) / span) };
    const y0 = y / span;
    y += h;
    return { y0, y1: Math.max(y0 + 0.02, y / span) };
  };

  let stageIndex = 0;
  if (radials.length) {
    const band = bandFor(radials, true);
    stages[stageIndex].y0 = 0;
    stages[stageIndex].y1 = 0.7;
    stageIndex++;
    void band;
  }
  for (const g of groups) {
    const band = bandFor(g, false);
    if (stages[stageIndex]) {
      stages[stageIndex].y0 = band.y0;
      stages[stageIndex].y1 = band.y1;
    }
    stageIndex++;
  }

  return {
    id: "custom",
    name,
    height: Math.max(8, height),
    protectMaterials: false,
    credits: "Built in the hangar",
    license: "Original parts",
    tagline: "Custom stack",
    summary: "Your stack — bolts, tanks, and ambition. No tour guide, just the machine you bolted together.",
    area: Math.PI * radius * radius,
    cd: 0.36,
    stability: Math.min(1.4, stability),
    fairingMass: fairing.reduce((s, p) => s + p.dry, 0),
    kind: "procedural",
    stages,
  };
}

function sumGroup(name: string, parts: PartDef[], booster: boolean): StageSpec {
  let dry = 0;
  let fuel = 0;
  let thrustSL = 0;
  let thrustVac = 0;
  let ispSL = 0;
  let ispVac = 0;
  let plume: [number, number, number] = [1, 0.64, 0.28];
  for (const p of parts) {
    if (p.role === "fairing") continue;
    dry += p.dry;
    fuel += p.fuel;
    thrustSL += p.thrustSL;
    thrustVac += p.thrustVac;
    if (p.thrustVac > 0) {
      ispSL = p.ispSL;
      ispVac = p.ispVac;
      if (p.plume) plume = p.plume;
    }
  }
  return {
    name,
    dry,
    fuel,
    thrustSL,
    thrustVac,
    ispSL: ispSL || 1,
    ispVac: ispVac || 1,
    booster,
    plume,
    y0: 0,
    y1: 1,
  };
}

export function stackHeight(ids: string[]): number {
  return ids.map(partById).filter((p) => p.role !== "radial").reduce((s, p) => s + p.height, 0);
}
