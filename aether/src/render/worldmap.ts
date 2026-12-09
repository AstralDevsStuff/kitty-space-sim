import * as THREE from "three";
import { gfx } from "../device";
import { EARTH_R, V3, surfacePoint } from "../sim/math";
import { LAUNCH_SITES, LaunchSite } from "../sim/sites";

const PAD_LIFT = 40_000;
// Meter radii — from ~2.35 Earth-radii the old 1–3 km spheres were sub-pixel.
const DOT_R = gfx.tier === "mobile" ? 95_000 : 70_000;
const HIT_R = gfx.tier === "mobile" ? 320_000 : 180_000;
const CRAFT_CORE = gfx.tier === "mobile" ? 110_000 : 80_000;
const CRAFT_HALO = gfx.tier === "mobile" ? 170_000 : 120_000;

function labelTexture(text: string, hot: boolean): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 384;
  c.height = 64;
  const g = c.getContext("2d")!;
  g.clearRect(0, 0, 384, 64);
  g.font = hot ? "600 22px Barlow, sans-serif" : "500 17px Barlow, sans-serif";
  g.textAlign = "left";
  g.textBaseline = "middle";
  const pad = 10;
  const w = Math.min(360, g.measureText(text).width + pad * 2);
  g.fillStyle = hot ? "rgba(6, 10, 18, 0.82)" : "rgba(6, 10, 18, 0.55)";
  g.fillRect(0, 14, w, 36);
  if (hot) {
    g.strokeStyle = "rgba(224, 122, 61, 0.9)";
    g.lineWidth = 2;
    g.strokeRect(1, 15, w - 2, 34);
  }
  g.fillStyle = hot ? "#ffe8d0" : "rgba(220, 228, 238, 0.92)";
  g.fillText(text, pad, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makePadDot(color: number, radius: number): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 10, 8),
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    }),
  );
  mesh.renderOrder = 6;
  return mesh;
}

function makeSelectRing(): THREE.Mesh {
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(DOT_R * 1.55, DOT_R * 2.05, 28),
    new THREE.MeshBasicMaterial({
      color: 0xe8c4a0,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  ring.renderOrder = 5;
  ring.visible = false;
  return ring;
}

function makeCraftMarker(): THREE.Group {
  const g = new THREE.Group();
  const core = new THREE.Mesh(
    new THREE.OctahedronGeometry(CRAFT_CORE, 0),
    new THREE.MeshBasicMaterial({ color: 0xe8f4ff, depthWrite: false }),
  );
  const halo = new THREE.Mesh(
    new THREE.OctahedronGeometry(CRAFT_HALO, 0),
    new THREE.MeshBasicMaterial({
      color: 0x7eb8ff,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  core.renderOrder = 7;
  halo.renderOrder = 6;
  g.add(halo, core);
  return g;
}

type Pin = {
  site: LaunchSite;
  dot: THREE.Mesh;
  ring: THREE.Mesh;
  hit: THREE.Mesh;
  label: THREE.Sprite;
  tex: THREE.CanvasTexture;
  normal: THREE.Vector3;
};

export class WorldMap {
  readonly root = new THREE.Group();
  private readonly pins: Pin[] = [];
  private readonly craftMark: THREE.Group;
  private open = false;
  private selectedId = "";

  constructor() {
    this.root.name = "world-map";
    this.root.visible = false;
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    for (const site of LAUNCH_SITES) {
      const dot = makePadDot(0xc8dce8, DOT_R * 0.85);
      const ring = makeSelectRing();
      const hit = new THREE.Mesh(new THREE.SphereGeometry(HIT_R, 10, 8), hitMat);
      const tex = labelTexture(shortName(site.name), false);
      const label = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: true, depthWrite: false }),
      );
      label.scale.set(gfx.tier === "mobile" ? 520_000 : 320_000, gfx.tier === "mobile" ? 90_000 : 56_000, 1);
      label.renderOrder = 8;
      this.root.add(ring, dot, hit, label);
      this.pins.push({ site, dot, ring, hit, label, tex, normal: new THREE.Vector3() });
    }
    this.craftMark = makeCraftMarker();
    this.root.add(this.craftMark);
  }

  isOpen(): boolean {
    return this.open;
  }

  setOpen(v: boolean): void {
    this.open = v;
    this.root.visible = v;
  }

  toggle(): boolean {
    this.setOpen(!this.open);
    return this.open;
  }

  update(focus: V3, craftPos: V3 | null, selectedId: string, camera?: THREE.Camera): void {
    if (!this.open) return;
    const p = { x: 0, y: 0, z: 0 };
    const camUp = labelUp;
    const camRight = labelRight;
    if (camera) {
      camUp.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
      camRight.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
    } else {
      camUp.set(0, 1, 0);
      camRight.set(1, 0, 0);
    }

    for (const pin of this.pins) {
      surfacePoint(p, (pin.site.latDeg * Math.PI) / 180, (pin.site.lonDeg * Math.PI) / 180, PAD_LIFT);
      pin.normal.set(p.x, p.y, p.z).normalize();
      const x = p.x - focus.x;
      const y = p.y - focus.y;
      const z = p.z - focus.z;
      pin.dot.position.set(x, y, z);
      pin.hit.position.set(x, y, z);
      pin.ring.position.set(x, y, z);
      pin.label.position.set(x, y, z);
      pin.label.position.addScaledVector(pin.normal, 32_000);
      pin.label.position.addScaledVector(camUp, 22_000);
      pin.label.position.addScaledVector(camRight, 8_000);

      const hot = pin.site.id === selectedId;
      pin.ring.visible = hot;
      if (hot) {
        ringNormal.copy(pin.normal);
        pin.ring.quaternion.setFromUnitVectors(ringZ, ringNormal);
      }
      (pin.dot.material as THREE.MeshBasicMaterial).color.set(hot ? 0xffe8c8 : 0xa8bdd8);
      (pin.dot.material as THREE.MeshBasicMaterial).opacity = hot ? 1 : 0.88;
      const sm = pin.label.material as THREE.SpriteMaterial;
      sm.opacity = hot ? 1 : 0.82;
    }

    if (selectedId !== this.selectedId) {
      this.selectedId = selectedId;
      for (const pin of this.pins) {
        const hot = pin.site.id === selectedId;
        pin.tex.dispose();
        pin.tex = labelTexture(shortName(pin.site.name), hot);
        (pin.label.material as THREE.SpriteMaterial).map = pin.tex;
        (pin.label.material as THREE.SpriteMaterial).needsUpdate = true;
      }
    }

    if (craftPos) {
      this.craftMark.visible = true;
      this.craftMark.position.set(craftPos.x - focus.x, craftPos.y - focus.y, craftPos.z - focus.z);
      const pulse = 1 + Math.sin(performance.now() * 0.004) * 0.12;
      this.craftMark.scale.setScalar(pulse);
    } else {
      this.craftMark.visible = false;
    }
  }

  pick(raycaster: THREE.Raycaster): LaunchSite | null {
    if (!this.open) return null;
    const hits = raycaster.intersectObjects(this.pins.map((p) => p.hit));
    if (!hits.length) return null;
    const found = this.pins.find((p) => p.hit === hits[0].object);
    return found?.site ?? null;
  }
}

function shortName(name: string): string {
  return name.replace(/\(.*\)/, "").trim();
}

const labelUp = new THREE.Vector3();
const labelRight = new THREE.Vector3();
const ringZ = new THREE.Vector3(0, 0, 1);
const ringNormal = new THREE.Vector3();

export const WORLD_MAP_DISTANCE = EARTH_R * 2.35;