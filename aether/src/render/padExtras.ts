import * as THREE from "three";
import { PadStyle } from "../sim/sites";

const carColors = [0x2a3238, 0x8b1e1e, 0xd8d4cc, 0x3a4a58, 0xf0f0ec];

function carMesh(color: number): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(4.6, 1.4, 2.1),
    new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.25 }),
  );
  body.position.y = 1.1;
  body.castShadow = true;
  g.add(body);
  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 0.9, 1.9),
    new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.4, metalness: 0.35 }),
  );
  cabin.position.set(-0.3, 1.85, 0);
  cabin.castShadow = true;
  g.add(cabin);
  const wheel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.42, 0.35, 10),
    new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 }),
  );
  for (const [x, z] of [
    [1.5, 1.05],
    [1.5, -1.05],
    [-1.5, 1.05],
    [-1.5, -1.05],
  ]) {
    const w = wheel.clone();
    w.rotation.z = Math.PI / 2;
    w.position.set(x, 0.42, z);
    g.add(w);
  }
  return g;
}

function vanMesh(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(5.8, 2.8, 2.4),
    new THREE.MeshStandardMaterial({ color: 0xe8e6e0, roughness: 0.65, metalness: 0.1 }),
  );
  body.position.y = 2.1;
  body.castShadow = true;
  g.add(body);
  const stripe = new THREE.Mesh(
    new THREE.BoxGeometry(5.82, 0.35, 2.42),
    new THREE.MeshStandardMaterial({ color: 0xc4552a, roughness: 0.5 }),
  );
  stripe.position.y = 2.5;
  g.add(stripe);
  return g;
}

/** Simple astronaut in suit near the white-room walkway. */
export function astronautFigure(): THREE.Group {
  const g = new THREE.Group();
  const suit = new THREE.MeshStandardMaterial({ color: 0xf2f4f6, roughness: 0.72, metalness: 0.05 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1a1c22, roughness: 0.45, metalness: 0.4 });
  const visor = new THREE.MeshStandardMaterial({
    color: 0x88c8e8,
    roughness: 0.15,
    metalness: 0.65,
    emissive: new THREE.Color(0x113344),
    emissiveIntensity: 0.35,
  });
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.62, 1.1, 12), suit);
  torso.position.y = 1.55;
  torso.castShadow = true;
  g.add(torso);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 12), suit);
  helmet.position.y = 2.35;
  helmet.castShadow = true;
  g.add(helmet);
  const glass = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), visor);
  glass.position.set(0, 2.38, 0.18);
  glass.rotation.x = -0.25;
  g.add(glass);
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.9, 0.28), dark);
  pack.position.set(0, 1.6, -0.38);
  g.add(pack);
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.95, 8), suit);
    leg.position.set(side * 0.22, 0.55, 0);
    g.add(leg);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.48), dark);
    boot.position.set(side * 0.22, 0.12, 0.08);
    g.add(boot);
  }
  g.scale.setScalar(1.05);
  return g;
}

export function buildPadConvoy(style: PadStyle, dress: boolean): THREE.Group {
  const root = new THREE.Group();
  if (!dress) return root;

  const spots: [number, number, number][] = [
    [-52, 0, 38],
    [-38, 0, 52],
    [48, 0, -42],
    [62, 0, -28],
    [-70, 0, -18],
  ];
  spots.forEach(([x, y, z], i) => {
    const c = (i % 3 === 0 ? vanMesh() : carMesh(carColors[i % carColors.length])).clone();
    c.position.set(x, y, z);
    c.rotation.y = (i * 0.9) % (Math.PI * 2);
    root.add(c);
  });

  const astro = astronautFigure();
  astro.position.set(10, 0, 14);
  astro.rotation.y = -0.6;
  root.add(astro);

  const walkway = new THREE.Mesh(
    new THREE.BoxGeometry(12, 0.25, 3),
    new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.7, metalness: 0.35 }),
  );
  walkway.position.set(8, 1.2, 12);
  walkway.rotation.y = -0.35;
  walkway.castShadow = true;
  root.add(walkway);

  if (style === "ksc" || style === "vandenberg") {
    const bus = vanMesh();
    bus.position.set(-24, 0, 8);
    bus.rotation.y = 0.4;
    root.add(bus);
  }
  return root;
}

export function buildPadLights(): THREE.Group {
  const g = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x5a6068, metalness: 0.7, roughness: 0.35 });
  for (const [x, z] of [
    [32, 32],
    [-32, 28],
    [40, -30],
    [-36, -34],
  ]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 14, 8), poleMat);
    pole.position.set(x, 7, z);
    pole.castShadow = true;
    g.add(pole);
    const lamp = new THREE.PointLight(0xffe8c8, 0, 45, 2);
    lamp.position.set(x, 13.5, z);
    g.add(lamp);
  }
  return g;
}

export function setPadLightsIntensity(group: THREE.Group, night: number): void {
  group.traverse((o) => {
    const l = o as THREE.PointLight;
    if (l.isLight) l.intensity = night * 1.8;
  });
}

/** KSC-style fixed service structure lattice beside the stack. */
export function attachFssLattice(pad: THREE.Group, height: number): void {
  const steel = new THREE.MeshStandardMaterial({ color: 0xb8bec6, roughness: 0.38, metalness: 0.78 });
  const lattice = new THREE.Group();
  lattice.name = "fss";
  const ox = 22;
  const w = 8;
  const d = 8;
  const h = height;
  const seg = Math.floor(h / 7);
  for (const corner of [
    [0, 0],
    [w, 0],
    [0, d],
    [w, d],
  ]) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.35, h, 0.35), steel);
    col.position.set(ox + corner[0] - w / 2, h / 2, corner[1] - d / 2);
    col.castShadow = true;
    lattice.add(col);
  }
  for (let i = 0; i <= seg; i++) {
    const y = (i / seg) * h;
    const beamX = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.22, 0.22), steel);
    beamX.position.set(ox, y, 0);
    lattice.add(beamX);
    const beamZ = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, d + 0.4), steel);
    beamZ.position.set(ox, y, 0);
    lattice.add(beamZ);
    if (i % 2 === 0) {
      const diag = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, Math.hypot(w, d)), steel);
      diag.position.set(ox, y, 0);
      diag.rotation.y = Math.atan2(d, w);
      diag.rotation.z = 0.55;
      lattice.add(diag);
    }
  }
  const arm = new THREE.Mesh(new THREE.BoxGeometry(14, 0.55, 0.55), steel);
  arm.position.set(ox - 5, Math.min(52, h * 0.58), 0);
  arm.castShadow = true;
  lattice.add(arm);
  pad.add(lattice);
}