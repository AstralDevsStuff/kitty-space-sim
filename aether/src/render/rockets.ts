import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { gfx } from "../device";
import { VehicleSpec } from "../sim/catalog";
import { PartDef, partById } from "../sim/parts";
import { NozzleEmitter } from "./particles";
import { makePlume, resizeTexture } from "./scenery";

export type RocketView = {
  root: THREE.Group;
  stages: THREE.Group[];
  nozzles: NozzleEmitter[];
  fairings: THREE.Object3D[];
  height: number;
};

const loader = new GLTFLoader();
const texCache = new Map<string, THREE.CanvasTexture>();
const sharedGltfMaps = new WeakMap<THREE.Texture, THREE.Texture>();

function disposeGltfScene(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
  });
}

function loadGltf(url: string, timeoutMs: number): Promise<GLTF> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error(`Load timed out (${Math.round(timeoutMs / 1000)}s)`));
    }, timeoutMs);
    loader.load(
      url,
      (gltf) => {
        if (settled) {
          disposeGltfScene(gltf.scene);
          return;
        }
        settled = true;
        window.clearTimeout(timer);
        resolve(gltf);
      },
      undefined,
      (err) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        reject(err instanceof Error ? err : new Error(String(err)));
      },
    );
  });
}

async function loadGltfRetry(url: string, timeoutMs: number): Promise<GLTF> {
  let last: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await loadGltf(url, timeoutMs);
    } catch (err) {
      last = err;
    }
  }
  throw last instanceof Error ? last : new Error(String(last));
}

export async function createRocket(spec: VehicleSpec, env: THREE.Texture | null, partIds?: string[]): Promise<RocketView> {
  if (spec.kind === "procedural") {
    return buildProcedural(spec, partIds ?? ["fins", "merlin", "tank-m", "nose"], env);
  }
  if (!spec.file) throw new Error(`No model for ${spec.name}`);
  const url = `/models/${spec.file}`;
  let gltf: GLTF;
  try {
    gltf = await loadGltfRetry(url, gfx.glbLoadTimeoutMs);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`${spec.name} (${spec.file}): ${msg}`);
  }
  const modelHeight = spec.height;
  stripUtility(gltf.scene);
  fitToHeight(gltf.scene, modelHeight);
  const stages = bakeStages(gltf.scene, spec, env, modelHeight);
  const root = new THREE.Group();
  root.name = spec.name;
  const height = modelHeight;
  for (const stage of stages) root.add(stage);
  const nozzles = attachNozzles(stages, spec);
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = gfx.shadows;
      mesh.receiveShadow = gfx.shadows;
    }
  });
  return { root, stages, nozzles, fairings: [], height };
}

/** Stand-in stack so hangar selection still works if a GLB 404s / OOMs / times out. */
export function createFallbackRocket(spec: VehicleSpec, env: THREE.Texture | null): RocketView {
  const stages = spec.stages.map((s) => {
    const g = new THREE.Group();
    g.name = s.name;
    return g;
  });
  const paints = [0xc8cdd2, 0xd8d4cc, 0xb8bec4, 0xe8e4dc];
  let y = 0;
  const height = Math.max(8, spec.height);
  spec.stages.forEach((st, i) => {
    const h = Math.max(4, height * Math.max(0.08, st.y1 - st.y0));
    const r = Math.max(0.55, Math.sqrt(spec.area / Math.PI) * (st.booster ? 0.55 : 0.85));
    const mat = new THREE.MeshStandardMaterial({
      color: paints[i % paints.length],
      roughness: 0.48,
      metalness: 0.22,
      envMap: env,
      envMapIntensity: 0.55,
    });
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.98, h, 18), mat);
    tank.position.y = y + h / 2;
    stages[i].add(tank);
    if (st.thrustVac > 1000) {
      const bell = new THREE.Mesh(
        new THREE.ConeGeometry(r * 0.42, Math.min(4.2, h * 0.22), 12),
        new THREE.MeshStandardMaterial({ color: 0x1a1c1f, roughness: 0.4, metalness: 0.6 }),
      );
      bell.position.y = y - 0.4;
      bell.rotation.x = Math.PI;
      stages[i].add(bell);
    }
    y += h;
  });
  const root = new THREE.Group();
  root.name = `${spec.name} (stand-in)`;
  for (const s of stages) root.add(s);
  const nozzles = attachNozzles(stages, spec);
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = gfx.shadows;
      mesh.receiveShadow = gfx.shadows;
    }
  });
  return { root, stages, nozzles, fairings: [], height: Math.max(y, height) };
}

function buildProcedural(spec: VehicleSpec, ids: string[], env: THREE.Texture | null): RocketView {
  const parts = ids.map(partById);
  const column = parts.filter((p) => p.role !== "radial");
  const radials = parts.filter((p) => p.role === "radial");
  const stages = spec.stages.map((s) => {
    const g = new THREE.Group();
    g.name = s.name;
    return g;
  });
  const fairings: THREE.Object3D[] = [];
  let y = 0;
  let stageIdx = radials.length ? 1 : 0;
  const coreR = Math.max(1, ...column.map((p) => p.radius));
  for (const part of column) {
    const mesh = makePart(part, env);
    mesh.position.y = y;
    const group = stages[Math.min(stageIdx, stages.length - 1)];
    group.add(mesh);
    if (part.role === "fairing") {
      mesh.name = "fairing";
      fairings.push(mesh);
    }
    y += part.height;
    if (part.role === "decoupler") stageIdx++;
  }
  radials.forEach((part, i) => {
    const mesh = makePart(part, env);
    const side = i % 2 === 0 ? 1 : -1;
    mesh.position.set(side * (coreR + part.radius + 0.35), 0, 0);
    stages[0].add(mesh);
  });
  const root = new THREE.Group();
  for (const s of stages) root.add(s);
  const nozzles = attachNozzles(stages, spec);
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = gfx.shadows;
      mesh.receiveShadow = gfx.shadows;
    }
  });
  return { root, stages, nozzles, fairings, height: Math.max(y, 8) };
}

function stripUtility(root: THREE.Object3D): void {
  const kill: THREE.Object3D[] = [];
  root.traverse((o) => {
    const any = o as THREE.Light & THREE.Camera;
    if (any.isLight || any.isCamera) kill.push(o);
  });
  for (const o of kill) o.parent?.remove(o);
}

function fitToHeight(root: THREE.Object3D, target: number): void {
  root.position.set(0, 0, 0);
  root.rotation.set(0, 0, 0);
  root.scale.set(1, 1, 1);
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const axis = [size.x, size.y, size.z].indexOf(Math.max(size.x, size.y, size.z));
  if (axis === 0) root.rotateZ(Math.PI / 2);
  else if (axis === 2) root.rotateX(-Math.PI / 2);
  root.updateMatrixWorld(true);
  box.setFromObject(root);
  box.getSize(size);
  const s = target / Math.max(0.001, size.y);
  root.scale.multiplyScalar(s);
  root.updateMatrixWorld(true);
  box.setFromObject(root);
  const center = box.getCenter(new THREE.Vector3());
  root.position.x -= center.x;
  root.position.z -= center.z;
  root.position.y -= box.min.y;
  root.updateMatrixWorld(true);
}

function bakeStages(root: THREE.Object3D, spec: VehicleSpec, env: THREE.Texture | null, height: number): THREE.Group[] {
  const stages = spec.stages.map((s) => {
    const g = new THREE.Group();
    g.name = s.name;
    return g;
  });
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const geom = mesh.geometry.clone();
    geom.applyMatrix4(mesh.matrixWorld);
    if (gfx.liteGltf) {
      for (const name of Object.keys(geom.attributes)) {
        if (name !== "position" && name !== "normal" && name !== "uv" && name !== "color") {
          geom.deleteAttribute(name);
        }
      }
    }
    const material = enhance(mesh.material, env, spec.protectMaterials);
    const engine = /engine|nozzle|raptor|bell/i.test(lineage(mesh));
    geom.computeBoundingBox();
    const box = geom.boundingBox;
    if (!box) return;
    const size = box.getSize(new THREE.Vector3());
    const huge = size.y > height * 0.42 || Math.max(size.x, size.z) > height * 0.22;
    if (huge) splitIntoStages(geom, material, mesh.name || "", spec, height, stages);
    else {
      const mid = box.getCenter(new THREE.Vector3());
      const index = stageOf(mid.x, mid.y, mid.z, spec, height);
      const baked = new THREE.Mesh(geom, cloneMat(material));
      baked.name = mesh.name || "";
      baked.userData.engine = engine;
      bindVertexColors(baked);
      stages[index].add(baked);
    }
  });
  return stages;
}

function splitIntoStages(
  geom: THREE.BufferGeometry,
  material: THREE.Material | THREE.Material[],
  name: string,
  spec: VehicleSpec,
  height: number,
  stages: THREE.Group[],
): void {
  const pos = geom.getAttribute("position");
  const index = geom.getIndex();
  const triCount = index ? index.count / 3 : pos.count / 3;
  const buckets: number[][] = stages.map(() => []);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let t = 0; t < triCount; t++) {
    const i0 = index ? index.getX(t * 3) : t * 3;
    const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
    a.fromBufferAttribute(pos, i0);
    b.fromBufferAttribute(pos, i1);
    c.fromBufferAttribute(pos, i2);
    const stage = stageOf((a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3, (a.z + b.z + c.z) / 3, spec, height);
    buckets[stage].push(i0, i1, i2);
  }
  buckets.forEach((ids, stage) => {
    if (!ids.length) return;
    const g = new THREE.BufferGeometry();
    for (const attrName of Object.keys(geom.attributes)) {
      if (gfx.liteGltf && attrName !== "position" && attrName !== "normal" && attrName !== "uv" && attrName !== "color") {
        continue;
      }
      const copied = copyAttr(geom.getAttribute(attrName), ids);
      if (copied) g.setAttribute(attrName, copied);
    }
    if (!g.getAttribute("normal")) g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, cloneMat(material));
    mesh.name = name;
    mesh.userData.engine = /engine|nozzle|raptor|bell/i.test(`${name} ${lineage(mesh)}`);
    bindVertexColors(mesh);
    stages[stage].add(mesh);
  });
}

function copyAttr(
  src: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | null | undefined,
  ids: number[],
): THREE.BufferAttribute | null {
  if (!src) return null;
  const item = src.itemSize;
  const arr = new Float32Array(ids.length * item);
  for (let i = 0; i < ids.length; i++) {
    for (let k = 0; k < item; k++) arr[i * item + k] = src.getComponent(ids[i], k);
  }
  const attr = new THREE.BufferAttribute(arr, item);
  // getComponent already returns de-normalized floats (UV, COLOR_0 0–1).
  attr.normalized = false;
  return attr;
}

function cloneMat(material: THREE.Material | THREE.Material[]): THREE.Material | THREE.Material[] {
  return Array.isArray(material) ? material.map((m) => m.clone()) : material.clone();
}

function bindVertexColors(mesh: THREE.Mesh): void {
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  const color = mesh.geometry.getAttribute("color");
  const has = !!color && color.count > 0;
  for (const mat of mats) {
    if ("vertexColors" in mat) (mat as THREE.MeshStandardMaterial).vertexColors = has;
  }
}

function lineage(o: THREE.Object3D): string {
  const names: string[] = [];
  let p: THREE.Object3D | null = o;
  while (p) {
    if (p.name) names.push(p.name);
    p = p.parent;
  }
  return names.join(" ");
}

function stageOf(x: number, y: number, z: number, spec: VehicleSpec, height: number): number {
  const f = Math.min(0.999, Math.max(0, y / Math.max(height, 0.001)));
  if (spec.kind === "falcon-heavy") {
    if (f > 0.64) return Math.min(2, spec.stages.length - 1);
    if (Math.abs(x) > 2.8) return 0;
    return Math.min(1, spec.stages.length - 1);
  }
  if (spec.kind === "sls") {
    if (Math.max(Math.abs(x), Math.abs(z)) > 5 && f < 0.72) return 0;
    if (f < (spec.stages[1]?.y1 ?? 0.75)) return Math.min(1, spec.stages.length - 1);
    return spec.stages.length - 1;
  }
  for (let i = 0; i < spec.stages.length; i++) {
    if (f <= spec.stages[i].y1 || i === spec.stages.length - 1) return i;
  }
  return spec.stages.length - 1;
}

function enhance(
  source: THREE.Material | THREE.Material[],
  env: THREE.Texture | null,
  protect: boolean,
): THREE.Material | THREE.Material[] {
  if (Array.isArray(source)) return source.map((m) => enhanceOne(m, env, protect));
  return enhanceOne(source, env, protect);
}

function prepareMap(tex: THREE.Texture | null): THREE.Texture | null {
  if (!tex) return null;
  if (gfx.liteGltf) {
    const cached = sharedGltfMaps.get(tex);
    if (cached) return cached;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(tex.anisotropy || 1, gfx.earthAnisotropy);
    const sized = resizeTexture(tex, gfx.maxTextureSize);
    sized.anisotropy = gfx.earthAnisotropy;
    sharedGltfMaps.set(tex, sized);
    sharedGltfMaps.set(sized, sized);
    return sized;
  }
  const copy = tex.clone();
  copy.colorSpace = THREE.SRGBColorSpace;
  copy.flipY = tex.flipY;
  copy.wrapS = tex.wrapS;
  copy.wrapT = tex.wrapT;
  copy.channel = tex.channel;
  copy.anisotropy = Math.min(Math.max(tex.anisotropy, 8), gfx.earthAnisotropy);
  copy.needsUpdate = true;
  return copy;
}

function enhanceOne(source: THREE.Material, env: THREE.Texture | null, protect: boolean): THREE.Material {
  if (gfx.liteGltf && source instanceof THREE.MeshPhysicalMaterial) {
    return enhanceOne(
      new THREE.MeshStandardMaterial({
        map: source.map,
        color: source.color,
        vertexColors: source.vertexColors,
        normalMap: source.normalMap,
        roughness: source.roughness,
        metalness: source.metalness,
        transparent: source.transparent,
        opacity: source.opacity,
        side: THREE.DoubleSide,
      }),
      env,
      true,
    );
  }
  // Sketchfab unlit (Ares V): MeshBasicMaterial + atlas. Keep the original map;
  // convert to Standard so ACES/sun actually light it. Missing COLOR_0 after a
  // stage split used to leave vertexColors on and the rocket rendered black.
  if (source instanceof THREE.MeshBasicMaterial) {
    const map = prepareMap(source.map);
    const m = new THREE.MeshStandardMaterial({
      map,
      color: source.color.clone(),
      vertexColors: source.vertexColors,
      transparent: source.transparent,
      opacity: source.opacity,
      alphaMap: source.alphaMap,
      roughness: 0.62,
      metalness: 0,
      envMap: env,
      envMapIntensity: protect ? 0.35 : 0.7,
      side: THREE.DoubleSide,
    });
    m.toneMapped = true;
    return m;
  }
  if (source instanceof THREE.MeshStandardMaterial) {
    if (protect || gfx.liteGltf) {
      const m = gfx.liteGltf ? source : source.clone();
      if (!gfx.liteGltf) {
        m.map = prepareMap(m.map);
        m.envMap = env;
        m.envMapIntensity = 0.55;
        m.side = THREE.DoubleSide;
        return m;
      }
      m.map = prepareMap(m.map);
      m.envMap = env;
      m.envMapIntensity = 0.45;
      m.side = THREE.DoubleSide;
      m.metalness = Math.min(m.metalness, 0.45);
      m.roughness = Math.max(m.roughness, 0.35);
      return m;
    }
    const rough = source.roughnessMap ? source.roughness : source.roughness >= 0.98 ? 0.48 : source.roughness;
    const metal = source.metalnessMap
      ? source.metalness
      : source.metalness > 0.92 && source.map
        ? 0.22
        : source.metalness;
    return new THREE.MeshPhysicalMaterial({
      map: prepareMap(source.map),
      color: source.color.clone(),
      vertexColors: source.vertexColors,
      normalMap: source.normalMap,
      normalScale: source.normalScale.clone(),
      roughnessMap: source.roughnessMap,
      metalnessMap: source.metalnessMap,
      aoMap: source.aoMap,
      emissive: source.emissive.clone(),
      emissiveMap: source.emissiveMap,
      emissiveIntensity: Math.max(source.emissiveIntensity, source.emissiveMap ? 1 : 0),
      metalness: metal,
      roughness: rough,
      transparent: source.transparent,
      opacity: source.opacity,
      alphaMap: source.alphaMap,
      side: THREE.DoubleSide,
      envMap: env,
      envMapIntensity: 0.95,
      clearcoat: metal > 0.55 ? 0.12 : 0.02,
      clearcoatRoughness: 0.55,
    });
  }
  const m = source.clone();
  if ("side" in m) (m as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
  if ("map" in m) (m as THREE.MeshStandardMaterial).map = prepareMap((m as THREE.MeshStandardMaterial).map);
  return m;
}

function attachNozzles(stages: THREE.Group[], spec: VehicleSpec): NozzleEmitter[] {
  const nozzles: NozzleEmitter[] = [];
  stages.forEach((group, stage) => {
    const specStage = spec.stages[stage];
    if (!specStage || specStage.thrustVac < 1000) return;
    const engines: THREE.Object3D[] = [];
    group.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && (o.userData.engine || /engine|nozzle|raptor|bell/i.test(o.name))) engines.push(o);
    });
    if (engines.length && engines.length < (gfx.liteGltf ? 12 : 40)) {
      for (const engine of engines) {
        const box = new THREE.Box3().setFromObject(engine);
        const c = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        const radius = Math.max(0.18, Math.min(0.85, Math.min(size.x, size.z) * 0.28));
        const plume = makePlume(specStage.plume, radius * 0.9, Math.min(9, 3.2 + radius * 6));
        plume.position.set(c.x, box.min.y + 0.04, c.z);
        group.add(plume);
        nozzles.push({
          parent: group,
          local: new THREE.Vector3(c.x, box.min.y + 0.05, c.z),
          stage,
          color: specStage.plume,
          radius,
          plume,
        });
      }
      return;
    }
    const box = new THREE.Box3().setFromObject(group);
    if (box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const radius = Math.max(0.35, Math.min(1.4, Math.min(size.x, size.z) * 0.22));
    const count = specStage.booster ? 3 : Math.min(9, Math.max(1, Math.round(specStage.thrustSL / 2_500_000)));
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const ring = count > 4 ? 0.55 : 0;
      const offsetX = Math.cos(angle) * radius * ring * 1.6;
      const offsetZ = Math.sin(angle) * radius * ring * 1.6;
      const pr = Math.min(1.1, radius * (count > 1 ? 0.42 : 0.7));
      const plume = makePlume(specStage.plume, pr, Math.min(11, 4 + pr * 5));
      plume.position.set(c.x + offsetX, box.min.y, c.z + offsetZ);
      group.add(plume);
      nozzles.push({
        parent: group,
        local: new THREE.Vector3(c.x + offsetX, box.min.y, c.z + offsetZ),
        stage,
        color: specStage.plume,
        radius: pr,
        plume,
      });
    }
  });
  return nozzles;
}

function buildBooster(height: number, radius: number): THREE.Group {
  const g = new THREE.Group();
  const map = panelTexture("#d5d8dc", "#8e949b");
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, height, 48, 12, false),
    new THREE.MeshPhysicalMaterial({
      color: 0xd7dadc,
      map,
      metalness: 0.86,
      roughness: 0.32,
      clearcoat: 0.18,
      clearcoatRoughness: 0.4,
    }),
  );
  body.position.y = height / 2;
  body.castShadow = true;
  g.add(body);
  const ring = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 1.02, radius * 1.02, 0.8, 40),
    new THREE.MeshStandardMaterial({ color: 0x1c1e22, roughness: 0.45, metalness: 0.4 }),
  );
  ring.position.y = height - 0.5;
  g.add(ring);
  const nozzleMat = new THREE.MeshStandardMaterial({ color: 0x1a1c1f, metalness: 0.7, roughness: 0.38 });
  const nozzles = new THREE.InstancedMesh(new THREE.ConeGeometry(0.55, 1.3, 12), nozzleMat, 33);
  const dummy = new THREE.Object3D();
  let n = 0;
  const rings = [0, 1.15, 2.3, 3.4];
  const counts = [1, 8, 12, 12];
  for (let r = 0; r < rings.length && n < 33; r++) {
    for (let i = 0; i < counts[r] && n < 33; i++) {
      const a = (i / counts[r]) * Math.PI * 2 + r;
      dummy.position.set(Math.cos(a) * rings[r], 0.2, Math.sin(a) * rings[r]);
      dummy.rotation.set(Math.PI, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      nozzles.setMatrixAt(n++, dummy.matrix);
    }
  }
  nozzles.count = n;
  g.add(nozzles);
  for (let i = 0; i < 4; i++) {
    const fin = new THREE.Mesh(
      new THREE.BoxGeometry(radius * 0.9, 2.2, 0.18),
      new THREE.MeshStandardMaterial({ color: 0xb9bec4, metalness: 0.7, roughness: 0.35 }),
    );
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    fin.position.set(Math.cos(a) * radius * 1.15, height * 0.16, Math.sin(a) * radius * 1.15);
    fin.lookAt(0, fin.position.y, 0);
    g.add(fin);
  }
  return g;
}

function panelTexture(base: string, line: string): THREE.CanvasTexture {
  const key = `${base}|${line}`;
  const cached = texCache.get(key);
  if (cached) return cached;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 512;
  const g = c.getContext("2d");
  if (!g) throw new Error("No 2D context");
  g.fillStyle = base;
  g.fillRect(0, 0, 256, 512);
  g.strokeStyle = line;
  g.globalAlpha = 0.45;
  g.lineWidth = 2;
  for (let y = 8; y < 512; y += 32) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(256, y);
    g.stroke();
  }
  for (let x = 16; x < 256; x += 32) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, 512);
    g.stroke();
  }
  g.globalAlpha = 0.7;
  g.fillStyle = line;
  for (let y = 16; y < 512; y += 64) {
    for (let x = 8; x < 256; x += 64) g.fillRect(x, y, 3, 3);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  texCache.set(key, tex);
  return tex;
}

function makePart(part: PartDef, env: THREE.Texture | null): THREE.Group {
  const g = new THREE.Group();
  const paint = new THREE.MeshPhysicalMaterial({
    color: part.paint,
    map: part.role === "stack" || part.role === "fairing" || part.role === "radial" ? panelTexture(part.paint, part.accent) : null,
    roughness: part.id.includes("engine") || part.id === "heavy" || part.id === "hydro" || part.id === "vacuum" || part.id === "merlin" || part.id === "triple" ? 0.35 : 0.55,
    metalness: part.paint === "#2b3036" || part.paint === "#262b31" ? 0.65 : 0.08,
    clearcoat: 0.08,
    envMap: env,
    envMapIntensity: 1,
  });
  const dark = new THREE.MeshStandardMaterial({ color: part.accent, roughness: 0.4, metalness: 0.55, envMap: env });
  if (part.id === "capsule") {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(part.radius, part.height * 0.72, 32), paint);
    cone.position.y = part.height * 0.55;
    const heat = new THREE.Mesh(
      new THREE.SphereGeometry(part.radius * 0.92, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0xc4a574, roughness: 0.45, metalness: 0.35, envMap: env }),
    );
    heat.position.y = part.height * 0.22;
    g.add(cone, heat);
  } else if (part.id === "nose" || part.role === "fairing") {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(part.radius, part.height, 28), paint);
    cone.position.y = part.height / 2;
    g.add(cone);
  } else if (part.thrustVac > 0 && part.fuel <= 0) {
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      pts.push(new THREE.Vector2(part.radius * (1 - t * 0.62), t * part.height));
    }
    const bell = new THREE.Mesh(new THREE.LatheGeometry(pts, 24), dark);
    g.add(bell);
    if (part.id === "triple") {
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2;
        const extra = bell.clone();
        extra.position.set(Math.cos(a) * 0.7, 0, Math.sin(a) * 0.7);
        extra.scale.setScalar(0.62);
        g.add(extra);
      }
    }
  } else if (part.id === "fins") {
    for (let k = 0; k < 4; k++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(part.radius, part.height, 0.12), dark);
      const a = (k / 4) * Math.PI * 2;
      fin.position.set(Math.cos(a) * 1.3, part.height / 2, Math.sin(a) * 1.3);
      g.add(fin);
    }
  } else if (part.role === "decoupler") {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(part.radius, part.radius, part.height, 28), paint);
    ring.position.y = part.height / 2;
    g.add(ring);
  } else {
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(part.radius, part.radius, part.height, 32, 1, false), paint);
    tank.position.y = part.height / 2;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(part.radius, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), paint);
    cap.position.y = part.height;
    g.add(tank, cap);
  }
  g.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = gfx.shadows;
      mesh.receiveShadow = gfx.shadows;
    }
  });
  return g;
}
