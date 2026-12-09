export type MissionId = "dress" | "karman" | "orbit";

export type Mission = {
  id: MissionId;
  name: string;
  blurb: string;
  dressRehearsal: boolean;
  targetApoKm: number;
  targetPeriKm: number;
};

export const MISSIONS: Mission[] = [
  {
    id: "dress",
    name: "Pad dress rehearsal",
    blurb: "Convoy, white room, and your stack on the deck. No rush.",
    dressRehearsal: true,
    targetApoKm: 0,
    targetPeriKm: 0,
  },
  {
    id: "karman",
    name: "Kármán hop",
    blurb: "Cross 100 km with the stack you brought.",
    dressRehearsal: false,
    targetApoKm: 120,
    targetPeriKm: 80,
  },
  {
    id: "orbit",
    name: "Orbit attempt",
    blurb: "Manual flight to a stable orbit. You are the guidance computer.",
    dressRehearsal: false,
    targetApoKm: 400,
    targetPeriKm: 180,
  },
];

export function missionById(id: MissionId): Mission {
  return MISSIONS.find((m) => m.id === id) ?? MISSIONS[0];
}