import { StageSpec } from "./craft";

export type VehicleKind = "bands" | "falcon-heavy" | "sls" | "starship" | "procedural";

export type VehicleSpec = {
  id: string;
  name: string;
  file?: string;
  /** Real height the model is scaled to, in meters. */
  height: number;
  protectMaterials: boolean;
  credits: string;
  license: string;
  /** Short hangar list subtitle — mission flavor, not legal text. */
  tagline: string;
  summary: string;
  area: number;
  cd: number;
  stability: number;
  fairingMass: number;
  stages: StageSpec[];
  kind: VehicleKind;
};

const kerolox: [number, number, number] = [1, 0.58, 0.22];
const hydrolox: [number, number, number] = [0.62, 0.82, 1];
const methalox: [number, number, number] = [0.55, 0.78, 1];
const solid: [number, number, number] = [1, 0.72, 0.32];

export const VEHICLES: VehicleSpec[] = [
  {
    id: "falcon-9",
    name: "Falcon 9",
    file: "falcon-9.glb",
    height: 70,
    protectMaterials: false,
    credits: "artemycz",
    license: "CC BY 4.0",
    tagline: "Cape workhorse",
    summary:
      "The fleet’s everyday ride out of the Cape. Roll nine engines to full, shrug off the low clouds, and let the upper stage finish the argument above the atmosphere.",
    area: Math.PI * 1.83 * 1.83,
    cd: 0.32,
    stability: 0.55,
    fairingMass: 1_700,
    kind: "bands",
    stages: [
      { name: "First stage", dry: 25_600, fuel: 411_000, thrustSL: 7_607_000, thrustVac: 8_227_000, ispSL: 282, ispVac: 311, y0: 0, y1: 0.63, plume: kerolox },
      { name: "Second stage", dry: 4_500, fuel: 92_670, thrustSL: 420_000, thrustVac: 981_000, ispSL: 260, ispVac: 348, y0: 0.63, y1: 1, plume: kerolox },
    ],
  },
  {
    id: "falcon-heavy",
    name: "Falcon Heavy",
    file: "falcon-heavy.glb",
    height: 70,
    protectMaterials: false,
    credits: "SunnyChen753",
    license: "CC BY 4.0",
    tagline: "Triple-core thunder",
    summary:
      "When one core isn’t enough — two strap-ons join the party, all three scream off the pad, then the outsides peel away so the center can earn its keep before the final burn.",
    area: Math.PI * 1.83 * 1.83 * 2.4,
    cd: 0.38,
    stability: 0.62,
    fairingMass: 1_700,
    kind: "falcon-heavy",
    stages: [
      { name: "Side boosters", booster: true, dry: 50_000, fuel: 640_000, thrustSL: 15_200_000, thrustVac: 16_400_000, ispSL: 283, ispVac: 311, y0: 0, y1: 0.63, plume: kerolox },
      { name: "Center core", dry: 25_600, fuel: 395_700, thrustSL: 7_600_000, thrustVac: 8_200_000, ispSL: 283, ispVac: 311, y0: 0, y1: 0.63, plume: kerolox },
      { name: "Second stage", dry: 4_500, fuel: 92_670, thrustSL: 420_000, thrustVac: 981_000, ispSL: 260, ispVac: 348, y0: 0.63, y1: 1, plume: kerolox },
    ],
  },
  {
    id: "starship",
    name: "Starship",
    file: "starship.glb",
    height: 50,
    protectMaterials: false,
    credits: "Clarence365",
    license: "CC BY 4.0",
    tagline: "Pad to black",
    summary:
      "Stainless steel, steering flaps, and a wall of Raptors. One vehicle from ignition to the black — no booster fairy tale, just you against the sky.",
    area: Math.PI * 4.5 * 4.5,
    cd: 0.42,
    stability: 0.7,
    fairingMass: 0,
    kind: "bands",
    stages: [
      { name: "Starship", dry: 120_000, fuel: 1_200_000, thrustSL: 7_200_000, thrustVac: 14_500_000, ispSL: 327, ispVac: 380, y0: 0, y1: 1, plume: methalox },
    ],
  },
  {
    id: "saturn-v",
    name: "Saturn V",
    file: "saturn-v.glb",
    height: 110.6,
    protectMaterials: true,
    credits: "Stanley Creative",
    license: "CC BY-ND 4.0",
    tagline: "Lunar express",
    summary:
      "The stack that stole the Moon. Act one shakes the marsh; act two climbs on hydrogen grace; act three is the gentle push that turns history into trajectories.",
    area: Math.PI * 5.05 * 5.05,
    cd: 0.34,
    stability: 0.48,
    fairingMass: 0,
    kind: "bands",
    stages: [
      { name: "S-IC", dry: 130_000, fuel: 2_080_000, thrustSL: 33_850_000, thrustVac: 38_700_000, ispSL: 263, ispVac: 304, y0: 0, y1: 0.4, plume: kerolox },
      { name: "S-II", dry: 40_100, fuel: 451_000, thrustSL: 3_200_000, thrustVac: 5_115_000, ispSL: 200, ispVac: 421, y0: 0.4, y1: 0.64, plume: hydrolox },
      { name: "S-IVB", dry: 48_000, fuel: 108_000, thrustSL: 480_000, thrustVac: 1_031_000, ispSL: 200, ispVac: 421, y0: 0.64, y1: 1, plume: hydrolox },
    ],
  },
  {
    id: "sls",
    name: "SLS Block 1",
    file: "sls.glb",
    height: 98.1,
    protectMaterials: false,
    credits: "Clarence365",
    license: "CC BY 4.0",
    tagline: "Artemis muscle",
    summary:
      "Twin solids rattle the coast, four RS-25s inherit the flame, and a lithe upper stage nudges your payload where the binoculars lose track.",
    area: Math.PI * 4.2 * 4.2 * 1.6,
    cd: 0.4,
    stability: 0.58,
    fairingMass: 0,
    kind: "sls",
    stages: [
      { name: "Solid boosters", booster: true, dry: 180_000, fuel: 1_300_000, thrustSL: 32_000_000, thrustVac: 35_000_000, ispSL: 269, ispVac: 280, y0: 0, y1: 0.62, plume: solid },
      { name: "Core stage", dry: 98_000, fuel: 980_000, thrustSL: 7_440_000, thrustVac: 9_100_000, ispSL: 366, ispVac: 452, y0: 0, y1: 0.75, plume: hydrolox },
      { name: "ICPS", dry: 28_000, fuel: 28_000, thrustSL: 40_000, thrustVac: 110_000, ispSL: 300, ispVac: 450, y0: 0.75, y1: 1, plume: hydrolox },
    ],
  },
  {
    id: "electron",
    name: "Electron",
    file: "electron.glb",
    height: 18,
    protectMaterials: false,
    credits: "Stanley Creative",
    license: "CC BY 4.0",
    tagline: "Small-sat needle",
    summary:
      "Carbon fiber, modest thrust, same hard vacuum waiting above. Built for the missions that don’t need a cathedral of metal to reach orbit.",
    area: Math.PI * 0.6 * 0.6,
    cd: 0.3,
    stability: 0.5,
    fairingMass: 40,
    kind: "bands",
    stages: [
      { name: "First stage", dry: 950, fuel: 9_800, thrustSL: 224_000, thrustVac: 250_000, ispSL: 269, ispVac: 311, y0: 0, y1: 0.74, plume: kerolox },
      { name: "Second stage", dry: 250, fuel: 2_300, thrustSL: 16_000, thrustVac: 25_800, ispSL: 290, ispVac: 343, y0: 0.74, y1: 1, plume: kerolox },
    ],
  },
  {
    id: "ares-v",
    name: "Ares V",
    file: "ares-v.glb",
    height: 116,
    protectMaterials: true,
    credits: "NIKOLAS_PH",
    license: "Sketchfab Standard",
    tagline: "What-if heavy lift",
    summary:
      "The heavy-lifter that lived on blueprints and dreams. Solids, hydrolox core, and an Earth-departure finale — fly the alternate history stack from the pad.",
    area: Math.PI * 5 * 5 * 1.7,
    cd: 0.4,
    stability: 0.56,
    fairingMass: 4_000,
    kind: "sls",
    stages: [
      { name: "Boosters", booster: true, dry: 250_000, fuel: 1_600_000, thrustSL: 36_000_000, thrustVac: 40_000_000, ispSL: 265, ispVac: 275, y0: 0, y1: 0.58, plume: solid },
      { name: "Core", dry: 120_000, fuel: 1_400_000, thrustSL: 16_000_000, thrustVac: 18_000_000, ispSL: 360, ispVac: 414, y0: 0, y1: 0.78, plume: hydrolox },
      { name: "Departure stage", dry: 23_000, fuel: 160_000, thrustSL: 400_000, thrustVac: 1_300_000, ispSL: 280, ispVac: 448, y0: 0.78, y1: 1, plume: hydrolox },
    ],
  },
];

export function vehicleById(id: string): VehicleSpec | undefined {
  return VEHICLES.find((v) => v.id === id);
}

/** Title-screen credits line: `creator — rocket · license`. */
export function vehicleCreditLine(v: VehicleSpec): string {
  return `${v.credits} — ${v.name} · ${v.license}`;
}

export function vehicleCreditNote(v: VehicleSpec): string | null {
  if (v.id === "saturn-v") return "Materials unmodified (CC BY-ND); in-game lighting only.";
  if (v.id === "ares-v") return "Local copy (Sketchfab Standard); in-game lighting only — not for redistribution.";
  return null;
}
