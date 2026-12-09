import * as THREE from "three";
import { gfx } from "../device";
import { PadStyle } from "../sim/sites";
import { attachFssLattice } from "./padExtras";

const surfaceCache = new Map<string, THREE.CanvasTexture>();

function hash(i: number): number {
  let n = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b);
  n ^= n >>> 13;
  return ((Math.imul(n, 0xc2b2ae35) ^ (n >>> 16)) >>> 0) / 4294967296;
}

function surfaceTex(kind: "grass" | "sand" | "concrete" | "water" | "asphalt" | "steel"): THREE.CanvasTexture {
  const hit = surfaceCache.get(kind);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const g = c.getContext("2d");
  if (!g) throw new Error("No 2D context");
  const img = g.createImageData(512, 512);
  for (let y = 0; y < 512; y++) {
    for (let x = 0; x < 512; x++) {
      const n = hash(x * 734 + y * 913 + kind.length * 17);
      const n2 = hash(x * 19 + y * 41 + 90);
      let r = 0;
      let ge = 0;
      let b = 0;
      if (kind === "grass") {
        r = 46 + n * 36 + n2 * 12;
        ge = 92 + n * 50;
        b = 38 + n * 18;
      } else if (kind === "sand") {
        r = 196 + n * 28;
        ge = 168 + n * 22;
        b = 118 + n * 16;
      } else if (kind === "concrete") {
        const crack = n > 0.97 ? 18 : 0;
        r = 168 - crack + n * 22;
        ge = 164 - crack + n * 18;
        b = 154 - crack + n * 16;
      } else if (kind === "water") {
        r = 18 + n * 14;
        ge = 78 + n * 30;
        b = 128 + n2 * 40;
      } else if (kind === "asphalt") {
        r = 58 + n * 18;
        ge = 56 + n * 16;
        b = 52 + n * 14;
      } else {
        r = 186 + n * 28;
        ge = 194 + n * 24;
        b = 202 + n * 22;
      }
      const i = (y * 512 + x) * 4;
      img.data[i] = r;
      img.data[i + 1] = ge;
      img.data[i + 2] = b;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  if (kind === "concrete") {
    g.strokeStyle = "rgba(255,255,255,0.08)";
    g.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      g.beginPath();
      g.moveTo(i * 64, 0);
      g.lineTo(i * 64, 512);
      g.stroke();
      g.beginPath();
      g.moveTo(0, i * 64);
      g.lineTo(512, i * 64);
      g.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  surfaceCache.set(kind, tex);
  return tex;
}

function mapped(kind: "grass" | "sand" | "concrete" | "water" | "asphalt" | "steel", color: number, roughness: number, metalness: number, repeat: number): THREE.MeshStandardMaterial {
  const map = surfaceTex(kind).clone();
  map.repeat.set(repeat, repeat);
  map.needsUpdate = true;
  return new THREE.MeshStandardMaterial({
    color,
    map,
    roughness,
    metalness,
  });
}

function std(color: number, roughness = 0.72, metalness = 0.08): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function box(w: number, h: number, d: number, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.castShadow = gfx.shadows;
  m.receiveShadow = gfx.shadows;
  return m;
}

function cyl(rTop: number, rBot: number, h: number, mat: THREE.Material, seg = 20): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, gfx.litePad ? 10 : seg), mat);
  m.castShadow = gfx.shadows;
  m.receiveShadow = gfx.shadows;
  return m;
}

function sphere(r: number, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, gfx.litePad ? 10 : 18, gfx.litePad ? 8 : 14), mat);
  m.castShadow = gfx.shadows;
  m.receiveShadow = gfx.shadows;
  return m;
}

function place(obj: THREE.Object3D, x: number, y: number, z: number): THREE.Object3D {
  obj.position.set(x, y, z);
  return obj;
}

function building(w: number, h: number, d: number, color: number, windows = true): THREE.Group {
  const g = new THREE.Group();
  const wall = std(color, 0.78, 0.04);
  g.add(place(box(w, h, d, wall), 0, h / 2, 0));
  if (windows) {
    const glass = std(0x3a5a78, 0.18, 0.55);
    glass.emissive = new THREE.Color(0x102030);
    glass.emissiveIntensity = 0.25;
    const pane = box(w * 0.86, h * 0.55, 0.2, glass);
    pane.position.set(0, h * 0.55, d / 2 + 0.12);
    g.add(pane);
  }
  const roof = box(w + 1.2, 1.1, d + 1.2, std(0x3a3a38, 0.9, 0.05));
  roof.position.y = h + 0.4;
  g.add(roof);
  return g;
}

function crawler(): THREE.Group {
  const g = new THREE.Group();
  const body = box(18, 6, 22, std(0xc4b45a, 0.7, 0.2));
  body.position.y = 5;
  g.add(body);
  const deck = box(20, 1.2, 24, std(0x8a8478, 0.85, 0.1));
  deck.position.y = 8.4;
  g.add(deck);
  for (const x of [-7, 7]) {
    for (const z of [-8, 8]) {
      const t = box(5.5, 2.2, 6.5, std(0x2a2a28, 0.9, 0.15));
      t.position.set(x, 1.2, z);
      g.add(t);
    }
  }
  return g;
}

function mlpDeck(): THREE.Group {
  const g = new THREE.Group();
  const conc = mapped("concrete", 0xe8e4dc, 0.86, 0.04, 6);
  const dark = std(0x2a2927, 0.62, 0.18);
  g.add(place(cyl(26, 27.5, 1.4, conc, 40), 0, 0, 0));
  g.add(place(box(90, 0.35, 48, conc), -8, -0.35, 0));
  g.add(place(box(7, 3.2, 32, dark), 0, -1.4, 10));
  g.add(place(cyl(6.5, 6.5, 0.55, conc, 24), 0, 0.85, 0));
  return g;
}

function lightningMasts(g: THREE.Group, radius: number): void {
  const steel = std(0xd0d6dc, 0.32, 0.78);
  for (const a of [0.5, 1.6, 2.7, 3.9, 5.1]) {
    const mast = cyl(0.18, 0.22, 32, steel, 8);
    mast.position.set(Math.cos(a) * radius, 16, Math.sin(a) * radius);
    g.add(mast);
    g.add(place(sphere(0.6, steel), Math.cos(a) * radius, 32.4, Math.sin(a) * radius));
  }
}

function vab(): THREE.Group {
  const g = new THREE.Group();
  const skin = std(0xded9cf, 0.74, 0.04);
  g.add(place(box(158, 160, 118, skin), 0, 80, 0));
  const stripe = box(158.4, 8, 118.4, std(0xc45a2a, 0.55, 0.05));
  stripe.position.y = 156;
  g.add(stripe);
  const door = box(42, 110, 2, std(0x4a6a88, 0.35, 0.25));
  door.position.set(0, 55, 60);
  g.add(door);
  const flag = box(18, 10, 0.4, std(0x1a3a8a, 0.5, 0.05));
  flag.position.set(50, 140, 59.5);
  g.add(flag);
  return g;
}

function buildKsc(): THREE.Group {
  const g = new THREE.Group();
  g.name = "ksc";
  const grass = mapped("grass", 0xc5d8b8, 0.95, 0.02, 90);
  const sand = mapped("sand", 0xf0e2c4, 0.92, 0.02, 70);
  const water = mapped("water", 0x7eb0d4, 0.18, 0.06, 40);
  water.transparent = true;
  water.opacity = 0.94;
  const asphalt = mapped("asphalt", 0xb0aea8, 0.92, 0.04, 40);
  const conc = mapped("concrete", 0xe8e4dc, 0.86, 0.04, 8);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(5200, 5200), grass);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.7;
  ground.receiveShadow = true;
  g.add(ground);
  const beach = new THREE.Mesh(new THREE.PlaneGeometry(900, 5200), sand);
  beach.rotation.x = -Math.PI / 2;
  beach.position.set(2100, -0.62, 0);
  beach.receiveShadow = true;
  g.add(beach);
  const ocean = new THREE.Mesh(new THREE.PlaneGeometry(2800, 5200), water);
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.set(3400, -1.4, 0);
  g.add(ocean);

  const padA = mlpDeck();
  padA.name = "lc39a";
  g.add(padA);
  attachFssLattice(g, 86);
  lightningMasts(g, 42);

  const rss = box(16, 72, 10, std(0x8a9098, 0.4, 0.65));
  rss.position.set(28, 36, 14);
  g.add(rss);
  const whiteRoom = box(10, 8, 12, std(0xe8e6e0, 0.6, 0.08));
  whiteRoom.position.set(12, 48, 0);
  g.add(whiteRoom);

  const padB = mlpDeck();
  padB.position.set(40, 0, 780);
  padB.scale.setScalar(0.92);
  g.add(padB);
  const fssB = box(10, 74, 10, std(0xb8bec6, 0.38, 0.78));
  fssB.position.set(62, 37, 780);
  g.add(fssB);

  const crawlerway = box(22, 0.4, 980, asphalt);
  crawlerway.position.set(-48, -0.45, 280);
  g.add(crawlerway);
  const spur = box(22, 0.4, 420, asphalt);
  spur.position.set(-180, -0.45, -40);
  spur.rotation.y = 0.55;
  g.add(spur);
  const road = box(18, 0.28, 1600, asphalt);
  road.position.set(-40, -0.5, -200);
  g.add(road);

  const v = vab();
  v.position.set(-980, 0, 180);
  g.add(v);
  const lcc = building(48, 18, 36, 0xcfc8bc);
  lcc.position.set(-620, 0, 80);
  g.add(lcc);
  const press = building(28, 10, 16, 0xd8d2c6);
  press.position.set(-210, 0, 260);
  g.add(press);
  const opf = building(70, 22, 40, 0xd0ccc4);
  opf.position.set(-760, 0, -120);
  g.add(opf);

  const c = crawler();
  c.position.set(-70, 0, 220);
  c.rotation.y = 0.08;
  g.add(c);

  g.add(place(cyl(3.4, 3.4, 10, conc, 16), -34, 5, 28));
  g.add(place(sphere(4.4, conc), -34, 13, 28));

  for (let i = 0; i < 8; i++) {
    const car = box(4.4, 1.4, 2, std([0x2a3238, 0x8b1e1e, 0xd8d4cc, 0x3a4a58][i % 4], 0.5, 0.25));
    car.position.set(-90 - (i % 4) * 7, 0.8, 40 + Math.floor(i / 4) * 8);
    g.add(car);
  }
  return g;
}

function chopstick(side: number): THREE.Group {
  const g = new THREE.Group();
  g.name = side < 0 ? "chop-left" : "chop-right";
  const steel = std(0xc5ccd3, 0.28, 0.82);
  const arm = box(28, 2.4, 3.2, steel);
  arm.position.set(-14, 0, 0);
  g.add(arm);
  const jaw = box(6, 2.8, 8, steel);
  jaw.position.set(-28, 0, 0);
  g.add(jaw);
  const rail = box(26, 0.5, 0.5, std(0xe07a3d, 0.4, 0.5));
  rail.position.set(-14, 1.5, 1.4);
  g.add(rail);
  return g;
}

function buildStarbase(): THREE.Group {
  const g = new THREE.Group();
  g.name = "starbase";
  const sand = mapped("sand", 0xf2dfb8, 0.94, 0.02, 70);
  const water = mapped("water", 0x7eb7d8, 0.16, 0.08, 36);
  const conc = mapped("concrete", 0xd8d4cc, 0.86, 0.06, 8);
  const steel = mapped("steel", 0xe8eef2, 0.28, 0.78, 4);
  const dark = std(0x2a2927, 0.55, 0.25);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(3600, 3600), sand);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.7;
  ground.receiveShadow = true;
  g.add(ground);
  const gulf = new THREE.Mesh(new THREE.PlaneGeometry(2200, 3600), water);
  gulf.rotation.x = -Math.PI / 2;
  gulf.position.set(1600, -1.5, 0);
  g.add(gulf);
  const highway = box(18, 0.35, 2400, std(0x5a5854, 0.9, 0.04));
  highway.position.set(-220, -0.4, 0);
  g.add(highway);

  g.add(place(cyl(30, 31, 2.2, conc, 40), 0, 0.2, 0));
  const olm = cyl(9.5, 10.5, 8, dark, 24);
  olm.position.y = 4.2;
  g.add(olm);
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    const peg = cyl(0.28, 0.32, 1.6, steel, 8);
    peg.position.set(Math.cos(a) * 8.2, 8.4, Math.sin(a) * 8.2);
    g.add(peg);
  }
  g.add(place(box(22, 1.6, 9, dark), 6, 8.8, 0));

  const mz = new THREE.Group();
  mz.name = "mechazilla";
  const tower = box(10, 146, 10, steel);
  tower.position.set(22, 73, 0);
  mz.add(tower);
  const climber = box(12, 10, 12, std(0x4a4e54, 0.45, 0.6));
  climber.name = "chop-carriage";
  climber.position.set(22, 78, 0);
  mz.add(climber);
  const left = chopstick(-1);
  left.position.set(17, 78, -5.5);
  left.rotation.y = 0.08;
  mz.add(left);
  const right = chopstick(1);
  right.position.set(17, 78, 5.5);
  right.rotation.y = -0.08;
  mz.add(right);
  const qd = box(16, 1.1, 2.2, steel);
  qd.name = "ship-qd";
  qd.position.set(8, 112, 0);
  mz.add(qd);
  const bqd = box(10, 1.1, 2.4, std(0xe07a3d, 0.45, 0.4));
  bqd.position.set(10, 42, 0);
  mz.add(bqd);
  g.add(mz);

  for (let i = 0; i < 6; i++) {
    const tank = sphere(7.5, std(i % 2 ? 0xe8e4dc : 0xd0d6dc, 0.28, 0.35));
    tank.position.set(-70 - (i % 3) * 22, 8, -40 + Math.floor(i / 3) * 28);
    g.add(tank);
    const skirt = cyl(3.2, 3.6, 4, conc, 12);
    skirt.position.copy(tank.position);
    skirt.position.y = 2;
    g.add(skirt);
  }
  const flare = cyl(0.7, 1.1, 28, std(0x6a6e74, 0.4, 0.7), 10);
  flare.position.set(-120, 14, 30);
  g.add(flare);

  const mega = building(80, 48, 36, 0xb8bcc0, false);
  mega.position.set(-180, 0, -90);
  g.add(mega);
  const high = building(42, 36, 28, 0xc2c6ca, false);
  high.position.set(-150, 0, 40);
  g.add(high);
  const tent = box(60, 8, 24, std(0x8a9aaa, 0.7, 0.05));
  tent.position.set(-90, 4, 80);
  g.add(tent);

  lightningMasts(g, 48);
  g.add(place(box(16, 0.3, 80, conc), -30, 0.1, 0));
  return g;
}

function buildCoastal(style: PadStyle): THREE.Group {
  const g = new THREE.Group();
  const grass = mapped("grass", style === "baikonur" ? 0xd5d4a8 : 0xc5d8b8, 0.95, 0.02, 70);
  const water = mapped("water", 0x7eb0d4, 0.18, 0.08, 36);
  const conc = mapped("concrete", 0xe8e4dc, 0.86, 0.04, 8);
  const steel = mapped("steel", 0xe8eef2, 0.3, 0.78, 4);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(3600, 3600), grass);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.65;
  ground.receiveShadow = true;
  g.add(ground);
  if (style !== "baikonur") {
    const ocean = new THREE.Mesh(new THREE.PlaneGeometry(2000, 3600), water);
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.set(style === "vandenberg" ? -1600 : 1600, -1.4, 0);
    g.add(ocean);
  }
  g.add(mlpDeck());
  attachFssLattice(g, style === "mahia" ? 42 : style === "baikonur" ? 78 : 62);
  lightningMasts(g, 36);
  const hangar = building(40, 16, 28, 0xc8c4ba);
  hangar.position.set(-80, 0, -40);
  g.add(hangar);
  g.add(place(box(18, 0.28, 400, std(0x6f6c66, 0.92)), -40, -0.5, -80));
  if (style === "baikonur") {
    const gantry = box(4, 70, 4, std(0x6a4a32, 0.7, 0.35));
    gantry.position.set(-14, 35, 0);
    g.add(gantry);
  }
  g.add(place(cyl(3.2, 3.2, 8, conc, 16), -28, 4, 22));
  g.add(place(sphere(4.2, conc), -28, 12, 22));
  g.add(place(box(10, 18, 10, steel), 18, 9, 0));
  return g;
}

function buildLitePad(style: PadStyle): THREE.Group {
  const g = new THREE.Group();
  g.name = style;
  const conc = std(0xe8e4dc, 0.86, 0.04);
  const steel = std(0xc5ccd3, 0.35, 0.7);
  const dark = std(0x2a2927, 0.62, 0.18);
  g.add(place(cyl(16, 18, 1.2, conc, 20), 0, 0, 0));
  g.add(place(box(36, 0.28, 22, conc), 0, -0.45, 0));
  g.add(place(box(6, 2.4, 18, dark), 0, -1.1, 8));
  const th = style === "mahia" ? 22 : style === "starbase" ? 28 : 36;
  g.add(place(box(3.4, th, 3.4, steel), 12, th / 2, 0));
  g.add(place(box(10, 0.45, 0.45, steel), 5, th * 0.58, 0));
  return g;
}

export function buildLaunchComplex(style: PadStyle): THREE.Group {
  if (gfx.litePad) return buildLitePad(style);
  if (style === "ksc") return buildKsc();
  if (style === "starbase") return buildStarbase();
  return buildCoastal(style);
}

export function updateMechanisms(pad: THREE.Group, time: number, throttle: number, onPad: boolean): void {
  const mz = pad.getObjectByName("mechazilla");
  if (!mz) return;
  const left = mz.getObjectByName("chop-left");
  const right = mz.getObjectByName("chop-right");
  const carriage = mz.getObjectByName("chop-carriage");
  const qd = mz.getObjectByName("ship-qd");
  const open = onPad ? 0.16 : 0.55 + Math.sin(time * 0.15) * 0.04;
  if (left) left.rotation.z = open;
  if (right) right.rotation.z = -open;
  if (carriage) carriage.position.y = 78 + (onPad ? 0 : Math.sin(time * 0.12) * 6);
  if (qd) qd.position.x = onPad ? 8 : 14;
  void throttle;
}
