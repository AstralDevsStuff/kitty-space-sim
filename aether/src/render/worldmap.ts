import * as THREE from "three";
import { EARTH_R, V3, surfacePoint } from "../sim/math";
import { LAUNCH_SITES, LaunchSite } from "../sim/sites";

function labelTexture(text: string, hot: boolean): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 48;
  const g = c.getContext("2d")!;
  g.clearRect(0, 0, 256, 48);
  g.font = "600 18px Barlow, sans-serif";
  g.textAlign = "left";
  g.textBaseline = "middle";
  const w = Math.min(240, g.measureText(text).width + 16);
  g.fillStyle = hot ? "rgba(8,12,20,0.72)" : "rgba(8,12,20,0.48)";
  g.fillRect(0, 8, w, 32);
  g.fillStyle = hot ? "#ffe4c4" : "rgba(230,228,220,0.88)";
  g.fillText(text, 8, 24);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeDot(color: number, radius: number, additive = false): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: additive ? 0.55 : 1,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 10, 8), mat);
  mesh.renderOrder = 6;
  return mesh;
}

type Pin = {
  site: LaunchSite;
  visual: THREE.Mesh;
  glow: THREE.Mesh;
  hit: THREE.Mesh;
  label: THREE.Sprite;
  tex: THREE.CanvasTexture;
};

export class WorldMap {
  readonly root = new THREE.Group();
  private readonly pins: Pin[] = [];
  private readonly craftMark: THREE.Mesh;
  private readonly craftGlow: THREE.Mesh;
  private open = false;
  private selectedId = "";

  constructor() {
    this.root.name = "world-map";
    this.root.visible = false;
    const hitMat = new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide });
    for (const site of LAUNCH_SITES) {
      const visual = makeDot(0xf0c49a, 9_500);
      const glow = makeDot(0xffd2a0, 22_000, true);
      const hit = new THREE.Mesh(new THREE.SphereGeometry(110_000, 8, 6), hitMat);
      const tex = labelTexture(shortName(site.name), false);
      const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
      label.scale.set(180_000, 34_000, 1);
      label.renderOrder = 8;
      this.root.add(glow, visual, hit, label);
      this.pins.push({ site, visual, glow, hit, label, tex });
    }
    this.craftMark = makeDot(0xffffff, 11_000);
    this.craftGlow = makeDot(0x9ec8ff, 28_000, true);
    this.root.add(this.craftGlow, this.craftMark);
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
    for (const pin of this.pins) {
      surfacePoint(p, (pin.site.latDeg * Math.PI) / 180, (pin.site.lonDeg * Math.PI) / 180, 18_000);
      const x = p.x - focus.x;
      const y = p.y - focus.y;
      const z = p.z - focus.z;
      pin.visual.position.set(x, y, z);
      pin.glow.position.set(x, y, z);
      pin.hit.position.set(x, y, z);
      pin.label.position.set(x, y, z);
      if (camera) {
        labelUp.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
        pin.label.position.addScaledVector(labelUp, 48_000);
      } else {
        pin.label.position.y += 48_000;
      }
      const hot = pin.site.id === selectedId;
      (pin.visual.material as THREE.MeshBasicMaterial).color.set(hot ? 0xffe0b0 : 0xd4c4a8);
      (pin.glow.material as THREE.MeshBasicMaterial).color.set(hot ? 0xffc278 : 0x8ab4d8);
      (pin.glow.material as THREE.MeshBasicMaterial).opacity = hot ? 0.7 : 0.28;
      pin.visual.scale.setScalar(hot ? 1.35 : 1);
      pin.label.visible = hot;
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
      this.craftGlow.visible = true;
      this.craftMark.position.set(craftPos.x - focus.x, craftPos.y - focus.y, craftPos.z - focus.z);
      this.craftGlow.position.copy(this.craftMark.position);
    } else {
      this.craftMark.visible = false;
      this.craftGlow.visible = false;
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

export const WORLD_MAP_DISTANCE = EARTH_R * 2.35;
