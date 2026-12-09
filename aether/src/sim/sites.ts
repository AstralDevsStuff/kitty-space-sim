export type PadStyle = "ksc" | "starbase" | "vandenberg" | "baikonur" | "mahia";

export type LaunchSite = {
  id: string;
  name: string;
  /** Degrees north */
  latDeg: number;
  /** Degrees east */
  lonDeg: number;
  padStyle: PadStyle;
  blurb: string;
};

const DEG = Math.PI / 180;

export function siteLatRad(site: LaunchSite): number {
  return site.latDeg * DEG;
}

export function siteLonRad(site: LaunchSite): number {
  return site.lonDeg * DEG;
}

export const LAUNCH_SITES: LaunchSite[] = [
  {
    id: "lc39a",
    name: "Kennedy LC-39A",
    latDeg: 28.5721,
    lonDeg: -80.649,
    padStyle: "ksc",
    blurb: "Full KSC — VAB, crawlerway, 39A and 39B, Atlantic shore.",
  },
  {
    id: "lc39b",
    name: "Kennedy LC-39B",
    latDeg: 28.6272,
    lonDeg: -80.6208,
    padStyle: "ksc",
    blurb: "North pad at the Cape. Same crawlerway, same VAB.",
  },
  {
    id: "slc40",
    name: "Cape SLC-40",
    latDeg: 28.5621,
    lonDeg: -80.5772,
    padStyle: "ksc",
    blurb: "Falcon workhorse pad on the Cape Canaveral side.",
  },
  {
    id: "starbase",
    name: "Starbase OLM",
    latDeg: 25.9971,
    lonDeg: -97.1554,
    padStyle: "starbase",
    blurb: "Boca Chica — Mechazilla, orbital launch mount, tank farm, Gulf.",
  },
  {
    id: "slc4",
    name: "Vandenberg SLC-4",
    latDeg: 34.632,
    lonDeg: -120.611,
    padStyle: "vandenberg",
    blurb: "Pacific polar missions from the California coast.",
  },
  {
    id: "baikonur",
    name: "Baikonur 1/5",
    latDeg: 45.964,
    lonDeg: 63.305,
    padStyle: "baikonur",
    blurb: "Gagarin's Start on the Kazakh steppe.",
  },
  {
    id: "mahia",
    name: "Mahia LC-1",
    latDeg: -39.2615,
    lonDeg: 177.864,
    padStyle: "mahia",
    blurb: "Rocket Lab's peninsula on the New Zealand coast.",
  },
  {
    id: "wallops",
    name: "Wallops Pad 0A",
    latDeg: 37.833,
    lonDeg: -75.488,
    padStyle: "vandenberg",
    blurb: "Virginia Mid-Atlantic — small and medium lift.",
  },
  {
    id: "kourou",
    name: "Kourou ELA-3",
    latDeg: 5.239,
    lonDeg: -52.768,
    padStyle: "ksc",
    blurb: "French Guiana — near-equatorial European pads.",
  },
  {
    id: "tanegashima",
    name: "Tanegashima Yoshinobu",
    latDeg: 30.401,
    lonDeg: 130.975,
    padStyle: "mahia",
    blurb: "Japan's island launch site on the Pacific.",
  },
];

export const DEFAULT_SITE = LAUNCH_SITES[0];

export function siteById(id: string): LaunchSite {
  return LAUNCH_SITES.find((s) => s.id === id) ?? DEFAULT_SITE;
}

/** Default pad when entering the hangar with a given vehicle. */
export function defaultSiteForVehicle(vehicleId: string): LaunchSite {
  if (vehicleId === "starship") return siteById("starbase");
  if (vehicleId === "electron") return siteById("mahia");
  return siteById("lc39a");
}