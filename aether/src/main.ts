import * as THREE from "three";
import { Sound } from "./audio";
import { VEHICLES, VehicleSpec, vehicleCreditLine, vehicleCreditNote } from "./sim/catalog";
import {
  Craft,
  altitudeOf,
  burningStages,
  freshCraft,
  jettisonFairing,
  manualStage,
  radialRate,
  stepCraft,
  wetMass,
} from "./sim/craft";
import { GUIDE_CYCLE, GuideMode, guide, guideLabel } from "./sim/guide";
import {
  EARTH_R,
  KARMAN,
  MU,
  Q,
  V3,
  copy3,
  formatAlt,
  formatSpeed,
  len3,
  localFrame,
  mad3,
  qFromBasis,
  qIntegrate,
  qRot,
  qid,
  scale3,
  set3,
  sub3,
  surfacePoint,
  v3,
} from "./sim/math";
import { elements, predictPath, sampleEllipse } from "./sim/orbit";
import { PARTS, TEMPLATES, compileParts, partById, stackHeight } from "./sim/parts";
import { OrbitMap } from "./render/map2d";
import { WORLD_MAP_DISTANCE, WorldMap } from "./render/worldmap";
import { ExhaustParticles } from "./render/particles";
import { RocketView, createRocket } from "./render/rockets";
import {
  Scenery,
  buildScenery,
  currentLaunchLatLon,
  loadEarthTexture,
  makeEnvironment,
  applyMapView,
  relocateLaunchSite,
  syncPadDress,
  updateScenery,
  missionSeconds,
} from "./render/scenery";
import { LaunchSite, LAUNCH_SITES, defaultSiteForVehicle, siteLatRad, siteLonRad } from "./sim/sites";
import { MISSIONS, MissionId, missionById } from "./sim/missions";
import { device, effectivePixelRatio, gfx, initDevice } from "./device";

initDevice();

const canvas = document.querySelector<HTMLCanvasElement>("#view")!;
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: gfx.tier === "desktop",
  logarithmicDepthBuffer: true,
  powerPreference: gfx.powerPreference,
});
renderer.setPixelRatio(effectivePixelRatio());
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.22;
renderer.setClearColor(0xa8d0f2, 1);
renderer.shadowMap.enabled = gfx.shadows;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xb4d4ee, 700, 8800);
const camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.25, 3e7);
camera.position.set(40, 16, 40);

const env = makeEnvironment(renderer);
scene.environment = env;
scene.environmentIntensity = 1.22;
let scenery: Scenery;

const pathLine = new THREE.Line(
  new THREE.BufferGeometry(),
  new THREE.LineBasicMaterial({ color: 0xffb27a, transparent: true, opacity: 0.85 }),
);
pathLine.frustumCulled = false;
pathLine.geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(240 * 3), 3));
pathLine.visible = false;
scene.add(pathLine);

const flame = new THREE.PointLight(0xff8a3c, 0, 90, 2);
scene.add(flame);

const sound = new Sound();
const keys = new Set<string>();
const nav = document.querySelector<HTMLCanvasElement>("#navball")!;
const navCtx = nav.getContext("2d")!;

type Mode = "title" | "hangar" | "builder" | "flight" | "end";
let mode: Mode = "title";
let guideMode: GuideMode = "manual";
let sasOn = false;
let launchSite: LaunchSite = LAUNCH_SITES[0];
let spec: VehicleSpec = VEHICLES[0];
let partIds: string[] = [...TEMPLATES[1].parts];
let rocket: RocketView | null = null;
let craft: Craft | null = null;
let token = 0;
let launched = false;
let playerThrottle = 0;
let zoom = 1;
let yaw = 0.7;
let pitchCam = 0.16;
let camOrbitYaw = 0;
let camOrbitPitch = 0;
let showPath3d = false;
let missionId: MissionId = "dress";
let heatWarned = false;
let reentryShell: THREE.Mesh | null = null;
let dragging = false;
let dragX = 0;
let dragY = 0;
let mapMode = false;
let particles: ExhaustParticles | null = null;
let orbitMap: OrbitMap;
let worldMap: WorldMap;
let touchPitch = 0;
let touchYaw = 0;
let touchRoll = 0;
let stickDrag = false;
let stickCx = 0;
let stickCy = 0;
const focusVec = new THREE.Vector3();
const stagingVec = new THREE.Vector3();
let warp = 1;
let paused = false;
let karmanHit = false;
let maxQ = 0;
let maxQCalled = false;
let finished = false;
let clock = performance.now();
let docHidden = document.visibilityState === "hidden";
document.addEventListener("visibilitychange", () => {
  docHidden = document.visibilityState === "hidden";
  if (!docHidden) clock = performance.now();
});
let pathTimer = 0;
const camDesired = new THREE.Vector3();
const camLook = new THREE.Vector3();
const camOrbitScratch = new THREE.Vector3();
const camOrbitQuat = new THREE.Quaternion();
const camOrbitAxis = new THREE.Vector3();
const nose = v3();
const up = v3();
const east = v3();
const north = v3();
const focusHold = v3();
type Debris = { obj: THREE.Object3D; pos: V3; vel: V3; q: Q; spin: V3; life: number };
const debris: Debris[] = [];
const qTmp: Q = { x: 0, y: 0, z: 0, w: 1 };

function $(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el;
}

function toast(text: string): void {
  const el = $("toast");
  el.textContent = text;
  el.classList.add("show");
  window.setTimeout(() => el.classList.remove("show"), 2400);
}

function clampStick(v: number): number {
  return Math.max(-1, Math.min(1, v));
}

function show(id: string): void {
  $(id).classList.remove("hidden");
}
function hide(id: string): void {
  $(id).classList.add("hidden");
}

function focusOf(): V3 {
  if (craft) return craft.pos;
  const { lat, lon } = currentLaunchLatLon();
  return surfacePoint(focusHold, lat, lon, 3);
}

function craftAtSite(): void {
  if (!craft) return;
  const lat = siteLatRad(launchSite);
  const lon = siteLonRad(launchSite);
  const pos = surfacePoint(v3(), lat, lon, 3);
  localFrame(pos, up, east, north);
  const q = qFromBasis(qid(), east, up, north);
  craft.pos = pos;
  craft.vel = v3();
  craft.q = q;
  craft.ang = v3();
  craft.throttle = 0;
  craft.time = 0;
  craft.heat = 0;
}

function rotateCamOffset(off: THREE.Vector3, yawA: number, pitchA: number, upV: V3, eastV: V3): void {
  if (Math.abs(yawA) > 1e-5) {
    camOrbitAxis.set(upV.x, upV.y, upV.z);
    camOrbitQuat.setFromAxisAngle(camOrbitAxis, yawA);
    off.applyQuaternion(camOrbitQuat);
  }
  if (Math.abs(pitchA) > 1e-5) {
    camOrbitAxis.set(eastV.x, eastV.y, eastV.z);
    camOrbitQuat.setFromAxisAngle(camOrbitAxis, pitchA);
    off.applyQuaternion(camOrbitQuat);
  }
}

function attachReentryShell(view: RocketView): void {
  if (reentryShell) {
    view.root.remove(reentryShell);
    reentryShell.geometry.dispose();
    (reentryShell.material as THREE.Material).dispose();
  }
  reentryShell = new THREE.Mesh(
    new THREE.SphereGeometry(1, 22, 16),
    new THREE.MeshBasicMaterial({
      color: 0xff5522,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  reentryShell.renderOrder = 8;
  view.root.add(reentryShell);
}

function updateReentryVisual(c: Craft): void {
  if (!reentryShell || !rocket) return;
  const t = Math.max(0, Math.min(1, (c.heat - 0.25) / 2.8));
  const mat = reentryShell.material as THREE.MeshBasicMaterial;
  mat.opacity = t * 0.88;
  mat.color.setRGB(1, 0.35 + t * 0.25, 0.08 + t * 0.12);
  const h = rocket.height || 40;
  reentryShell.scale.setScalar(h * 0.52 * (0.85 + t * 0.45));
  reentryShell.position.y = h * 0.38;
  let emissive = 0;
  rocket.root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (!(m instanceof THREE.MeshStandardMaterial)) continue;
      if (t <= 0.02) {
        m.emissiveIntensity = 0;
        continue;
      }
      m.emissive.setRGB(1, 0.28, 0.06);
      m.emissiveIntensity = t * 1.35;
      emissive = t;
    }
  });
  if (emissive <= 0.02) {
    rocket.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (m instanceof THREE.MeshStandardMaterial) m.emissiveIntensity = 0;
      }
    });
  }
}

async function selectVehicle(next: VehicleSpec, parts?: string[]): Promise<void> {
  spec = next;
  const mine = ++token;
  $("vehicle-name").textContent = next.name;
  writeDetail(next);
  markActive(next.id);
  toast(`Bringing up ${next.name}`);
  try {
    const view = await createRocket(next, env, parts);
    if (mine !== token) {
      dropView(view);
      return;
    }
    swapRocket(view);
    craft = freshCraft({
      name: next.name,
      area: next.area,
      cd: next.cd,
      stability: next.stability,
      stages: next.stages,
      fairingMass: next.fairingMass,
      lat: siteLatRad(launchSite),
      lon: siteLonRad(launchSite),
    });
    particles?.setEmitters(view.nozzles);
    toast("");
  } catch (err) {
    console.error(err);
    toast("That model did not load.");
  }
}

function swapRocket(view: RocketView): void {
  if (rocket) dropView(rocket);
  rocket = view;
  scene.add(view.root);
  attachReentryShell(view);
}

function dropView(view: RocketView): void {
  scene.remove(view.root);
  view.root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) m.dispose();
  });
}

function writeDetail(v: VehicleSpec): void {
  const mass = v.stages.reduce((s, st) => s + st.dry + st.fuel, 0) + v.fairingMass;
  const thrust = v.stages.filter((s) => !s.booster && s.thrustSL > 0).concat(v.stages.filter((s) => s.booster))[0];
  const padThrust = v.stages.reduce((s, st) => s + (st === v.stages.find((x) => !x.booster && x.fuel > 1) || st.booster ? st.thrustSL : 0), 0);
  const twr = padThrust / (mass * 9.80665);
  $("vehicle-detail").innerHTML = `
    <p>${v.summary}</p>
    <p><b>${v.height.toFixed(0)} m</b> tall · <b>${(mass / 1000).toFixed(0)} t</b> on the pad · TWR <b>${twr.toFixed(2)}</b></p>
    <p class="fine">${v.stages.map((s) => s.name).join(" → ")}</p>
  `;
  void thrust;
}

function markActive(id: string): void {
  document.querySelectorAll<HTMLButtonElement>(".card-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.id === id);
  });
}

function buildTitleCredits(): void {
  $("title-credits").innerHTML = VEHICLES.map((v) => {
    const note = vehicleCreditNote(v);
    const extra = note ? `<br /><span class="fine">${note}</span>` : "";
    return `<li><strong>${vehicleCreditLine(v)}</strong>${extra}</li>`;
  }).join("");
}

function buildHangar(): void {
  const list = $("vehicle-list");
  list.innerHTML = "";
  for (const v of VEHICLES) {
    const b = document.createElement("button");
    b.className = "card-btn";
    b.dataset.id = v.id;
    b.innerHTML = `${v.name}<small>${v.tagline}</small>`;
    b.onclick = () => {
      launchSite = defaultSiteForVehicle(v.id);
      writeSitePanel();
      relocateLaunchSite(scenery, launchSite);
      void selectVehicle(v);
    };
    list.appendChild(b);
  }
  buildSitePicker();
  buildMissionPicker();
}

function buildMissionPicker(): void {
  const list = $("mission-list");
  list.innerHTML = "";
  for (const m of MISSIONS) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "part-btn";
    b.dataset.id = m.id;
    b.textContent = m.name;
    if (m.id === missionId) b.classList.add("active");
    b.onclick = () => {
      missionId = m.id;
      document.querySelectorAll<HTMLButtonElement>("#mission-list button").forEach((x) => {
        x.classList.toggle("active", x.dataset.id === missionId);
      });
      $("mission-blurb").textContent = missionById(missionId).blurb;
      syncPadDress(scenery, missionById(missionId).dressRehearsal && mode !== "flight");
    };
    list.appendChild(b);
  }
  $("mission-blurb").textContent = missionById(missionId).blurb;
}

function writeSitePanel(): void {
  $("site-name").textContent = launchSite.name;
  $("site-blurb").textContent = launchSite.blurb;
  const mapSel = document.getElementById("map-selected");
  if (mapSel) mapSel.textContent = launchSite.name;
  document.querySelectorAll<HTMLButtonElement>("#site-list button").forEach((b) => {
    b.classList.toggle("active", b.dataset.id === launchSite.id);
  });
}

function buildSitePicker(): void {
  const list = $("site-list");
  list.innerHTML = "";
  for (const s of LAUNCH_SITES) {
    const b = document.createElement("button");
    b.dataset.id = s.id;
    b.textContent = s.name.replace(/\(.*\)/, "").trim();
    b.onclick = () => {
      launchSite = s;
      writeSitePanel();
      relocateLaunchSite(scenery, launchSite);
      craftAtSite();
    };
    list.appendChild(b);
  }
  writeSitePanel();
}

function renderStack(): void {
  const panel = $("stack-panel");
  const topFirst = [...partIds].reverse();
  const mass = compileParts("Custom", partIds);
  const wet = mass.stages.reduce((s, st) => s + st.dry + st.fuel, 0);
  panel.innerHTML = `<p class="fine">${stackHeight(partIds).toFixed(1)} m · ${(wet / 1000).toFixed(1)} t</p>`;
  const templates = document.createElement("div");
  for (const t of TEMPLATES) {
    const b = document.createElement("button");
    b.className = "part-btn";
    b.textContent = t.name;
    b.onclick = () => {
      partIds = [...t.parts];
      renderStack();
      void selectVehicle(compileParts(t.name, partIds), partIds);
    };
    templates.appendChild(b);
  }
  panel.appendChild(templates);
  topFirst.forEach((id, displayIndex) => {
    const part = partById(id);
    const real = partIds.length - 1 - displayIndex;
    const row = document.createElement("button");
    row.className = "stack-row";
    row.innerHTML = `${part.name}<small>${part.blurb}</small>`;
    row.onclick = () => {
      partIds.splice(real, 1);
      renderStack();
      void selectVehicle(compileParts("Custom", partIds), partIds);
    };
    panel.appendChild(row);
  });
  const note = document.createElement("p");
  note.className = "fine";
  note.textContent = "Click a part to stack it on top. Click a stacked part to remove it. Bottom of the list is the engine end.";
  panel.appendChild(note);
}

function buildParts(): void {
  const list = $("part-list");
  list.innerHTML = "";
  const groups: { title: string; ids: string[] }[] = [
    { title: "Command", ids: ["capsule", "probe", "nose", "fairing"] },
    { title: "Tanks", ids: ["tank-s", "tank-m", "tank-l", "tank-wide"] },
    { title: "Engines", ids: ["merlin", "triple", "vacuum", "heavy", "hydro"] },
    { title: "Structure", ids: ["decoupler", "fins", "rcs", "srb"] },
  ];
  for (const g of groups) {
    const h = document.createElement("p");
    h.className = "eyebrow";
    h.textContent = g.title;
    list.appendChild(h);
    for (const id of g.ids) {
      const p = partById(id);
      const b = document.createElement("button");
      b.className = "part-btn";
      b.innerHTML = `${p.name}<small>${p.blurb}</small>`;
      b.onclick = () => {
        partIds.push(p.id);
        renderStack();
        void selectVehicle(compileParts("Custom", partIds), partIds);
      };
      list.appendChild(b);
    }
  }
}

function detachStage(index: number): void {
  if (!rocket || !craft) return;
  const group = rocket.stages[index];
  if (!group || !group.parent) return;
  const offset = v3();
  qRot(offset, craft.q, { x: group.position.x, y: group.position.y, z: group.position.z });
  const pos = v3(craft.pos.x + offset.x, craft.pos.y + offset.y, craft.pos.z + offset.z);
  const vel = v3();
  qRot(nose, craft.q, { x: 0, y: 1, z: 0 });
  copy3(vel, craft.vel);
  mad3(vel, vel, nose, -14);
  group.parent.remove(group);
  scene.add(group);
  debris.push({
    obj: group,
    pos,
    vel,
    q: { x: craft.q.x, y: craft.q.y, z: craft.q.z, w: craft.q.w },
    spin: { x: (Math.random() - 0.5) * 0.4, y: (Math.random() - 0.5) * 0.6, z: (Math.random() - 0.5) * 0.4 },
    life: 0,
  });
  sound.stageClunk();
  stagingVec.set(0, 8, 0);
  rocket?.root.localToWorld(stagingVec);
  particles?.burstStaging(stagingVec);
  toast(`${craft.stages[index].name} away`);
}

function detachObject(obj: THREE.Object3D, push: number): void {
  if (!craft || !obj.parent) return;
  const pos = v3(craft.pos.x, craft.pos.y + obj.position.y, craft.pos.z);
  const vel = v3(craft.vel.x + push, craft.vel.y, craft.vel.z + 6);
  obj.parent.remove(obj);
  scene.add(obj);
  debris.push({
    obj,
    pos,
    vel,
    q: { x: craft.q.x, y: craft.q.y, z: craft.q.z, w: craft.q.w },
    spin: { x: 0.2, y: 0.8, z: 0.1 },
    life: 0,
  });
}

function stepDebris(dt: number, focus: V3): void {
  for (let i = debris.length - 1; i >= 0; i--) {
    const d = debris[i];
    d.life += dt;
    const r = len3(d.pos) || 1;
    const g = -MU / (r * r * r);
    mad3(d.vel, d.vel, d.pos, g * dt);
    mad3(d.pos, d.pos, d.vel, dt);
    qIntegrate(qTmp, d.q, d.spin, dt);
    d.q.x = qTmp.x;
    d.q.y = qTmp.y;
    d.q.z = qTmp.z;
    d.q.w = qTmp.w;
    d.obj.position.set(d.pos.x - focus.x, d.pos.y - focus.y, d.pos.z - focus.z);
    d.obj.quaternion.set(d.q.x, d.q.y, d.q.z, d.q.w);
    if (d.life > 120 || r < EARTH_R) {
      scene.remove(d.obj);
      debris.splice(i, 1);
    }
  }
}

function drawNavball(c: Craft): void {
  if (device.showTouchUi) return;
  navCtx.clearRect(0, 0, 180, 180);
  navCtx.save();
  navCtx.beginPath();
  navCtx.arc(90, 90, 86, 0, Math.PI * 2);
  navCtx.clip();
  localFrame(c.pos, up, east, north);
  qRot(nose, c.q, { x: 0, y: 1, z: 0 });
  const right = v3();
  const belly = v3();
  qRot(right, c.q, { x: 1, y: 0, z: 0 });
  qRot(belly, c.q, { x: 0, y: 0, z: 1 });
  const pitch = Math.asin(Math.max(-1, Math.min(1, nose.x * up.x + nose.y * up.y + nose.z * up.z)));
  const roll = Math.atan2(right.x * up.x + right.y * up.y + right.z * up.z, belly.x * up.x + belly.y * up.y + belly.z * up.z);
  navCtx.translate(90, 90);
  navCtx.rotate(-roll);
  const hy = (pitch / (Math.PI / 2)) * 86;
  navCtx.fillStyle = "#8d5b34";
  navCtx.fillRect(-140, hy, 280, 280);
  navCtx.fillStyle = "#1a4e84";
  navCtx.fillRect(-140, hy - 280, 280, 280);
  navCtx.strokeStyle = "#f4f0e8";
  navCtx.lineWidth = 2;
  navCtx.beginPath();
  navCtx.moveTo(-120, hy);
  navCtx.lineTo(120, hy);
  navCtx.stroke();
  navCtx.restore();
  navCtx.strokeStyle = "#f7f3ea";
  navCtx.strokeRect(84, 84, 12, 12);
  const speed = len3(c.vel);
  if (speed > 8) {
    const dir = scale3(v3(), c.vel, 1 / speed);
    const body = v3();
    qRot(body, { x: -c.q.x, y: -c.q.y, z: -c.q.z, w: c.q.w }, dir);
    if (body.y > 0) {
      navCtx.fillStyle = "#f0c14a";
      navCtx.beginPath();
      navCtx.arc(90 + body.x * 70, 90 + body.z * 70, 4, 0, Math.PI * 2);
      navCtx.fill();
    }
  }
}

function updatePath(c: Craft, focus: V3): void {
  const alt = altitudeOf(c);
  const pts = alt > 90_000 ? sampleEllipse(c.pos, c.vel) ?? predictPath(c.pos, c.vel, 400, 3) : predictPath(c.pos, c.vel, 200, 2);
  const attr = pathLine.geometry.getAttribute("position") as THREE.BufferAttribute;
  const n = Math.min(pts.length, attr.count);
  for (let i = 0; i < n; i++) {
    attr.setXYZ(i, pts[i].x - focus.x, pts[i].y - focus.y, pts[i].z - focus.z);
  }
  pathLine.geometry.setDrawRange(0, n);
  attr.needsUpdate = true;
  pathLine.visible = showPath3d && mode === "flight" && launched;
}

function updateHud(c: Craft, phase: string): void {
  const alt = altitudeOf(c);
  const el = elements(c.pos, c.vel);
  $("phase").textContent = warp > 1 ? `${phase}  ×${warp}` : phase;
  $("alt").textContent = formatAlt(alt);
  $("spd").textContent = formatSpeed(len3(c.vel));
  const heatEl = $("heat");
  heatEl.textContent = c.heat < 0.05 ? "nominal" : c.heat.toFixed(2);
  heatEl.classList.toggle("hot", c.heat > 1.2);
  heatEl.classList.toggle("critical", c.heat > 6);
  $("apo").textContent = formatAlt(el.apoAlt);
  $("peri").textContent = el.periAlt < 0 ? "—" : formatAlt(el.periAlt);
  $("qdyn").textContent = `${(c.qDyn / 1000).toFixed(1)} kPa`;
  $("twr").textContent = c.twr.toFixed(2);
  const tpct = Math.round(c.throttle * 100);
  const fill = $("throttle-fill-v");
  fill.style.height = `${tpct}%`;
  $("throttle-label").textContent = `Throttle ${tpct}%`;
  $("guide-label").textContent = guideLabel(guideMode);
  const sasEl = $("sas-label");
  sasEl.textContent = sasOn ? "SAS on" : "SAS off";
  sasEl.classList.toggle("on", sasOn);
  $("warp-label").textContent = `×${warp}`;
  const fuels = $("fuels");
  fuels.innerHTML = "";
  for (const s of c.stages) {
    if (s.dropped || s.fuel <= 1) continue;
    const row = document.createElement("div");
    row.className = "fuel";
    const pct = Math.max(0, Math.min(100, (s.fuelLeft / s.fuel) * 100));
    row.innerHTML = `<b>${s.name}</b><i style="width:${pct}%"></i>`;
    fuels.appendChild(row);
  }
  drawNavball(c);
  if (c.qDyn > maxQ) maxQ = c.qDyn;
  if (!maxQCalled && maxQ > 8000 && c.qDyn < maxQ * 0.9 && alt > 5000) {
    maxQCalled = true;
    $("callout").textContent = "Max Q";
  }
}

function finish(title: string, copy: string): void {
  if (finished) return;
  finished = true;
  mode = "end";
  $("end-title").textContent = title;
  $("end-copy").textContent = copy;
  show("end");
  hide("hud");
}

function frame(now: number): void {
  requestAnimationFrame(frame);
  if (docHidden) return;
  const dt = Math.min(0.05, (now - clock) / 1000);
  clock = now;
  const kb = device.showKeyboardUi;
  const holdPitch =
    (kb && keys.has("s") ? 1 : 0) - (kb && keys.has("w") ? 1 : 0) + touchPitch;
  const holdYaw =
    (kb && keys.has("d") ? 1 : 0) - (kb && keys.has("a") ? 1 : 0) + touchYaw;
  const holdRoll =
    (kb && keys.has("e") ? 1 : 0) - (kb && keys.has("q") ? 1 : 0) + touchRoll;
  if (kb && keys.has("shift")) playerThrottle = Math.min(1, playerThrottle + dt * 0.45);
  if (kb && keys.has("control")) playerThrottle = Math.max(0, playerThrottle - dt * 0.45);

  if (mode === "flight" && craft && !paused && !finished) {
    if (craft.throttle > 0.05 && altitudeOf(craft) > 8) launched = true;
    {
      const manual = {
        pitch: clampStick(holdPitch),
        yaw: clampStick(holdYaw),
        roll: clampStick(holdRoll),
        throttle: playerThrottle,
        sas: sasOn,
      };
      const g = guide(craft, guideMode, manual);
      if (guideMode === "ascent") craft.throttle = g.throttle;
      else craft.throttle = playerThrottle;
      const burnCap = craft.throttle > 0.15 && altitudeOf(craft) < 130_000 ? 4 : 1000;
      const usedWarp = Math.min(warp, burnCap);
      const dropped = stepCraft(craft, dt * usedWarp, g.stick);
      for (const index of dropped) detachStage(index);
      const alt = altitudeOf(craft);
      if (!karmanHit && alt >= KARMAN) {
        karmanHit = true;
        if (jettisonFairing(craft)) {
          for (const fairing of rocket?.fairings ?? []) detachObject(fairing, 10);
        }
        show("banner");
        sound.karman();
        window.setTimeout(() => hide("banner"), 4200);
        $("callout").textContent = "Kármán line";
      }
      updateHud(craft, g.phase);
      updateReentryVisual(craft);
      if (craft.heat > 2.8 && !heatWarned) {
        heatWarned = true;
        toast("Entry heating — watch the heat meter");
        $("callout").textContent = "Re-entry heating";
      }
      if (craft.heat > 8) {
        finish("Thermal limit", "The stack exceeded survivable entry heating. Ablator cannot save a bad re-entry angle.");
      }
      const el = elements(craft.pos, craft.vel);
      if (alt < -30 && craft.time > 6 && radialRate(craft) < -30) {
        finish("Impact", "The stack met the ground faster than the landing gear it does not have.");
      } else if (!el.hyperbolic && el.periAlt > 160_000 && el.e < 0.12 && alt > 130_000) {
        if ($("callout").textContent !== "Orbit") {
          $("callout").textContent = "Orbit";
          toast(`Orbit — apo ${formatAlt(el.apoAlt)}, peri ${formatAlt(el.periAlt)}`);
        }
      }
      pathTimer += dt;
      const pathInterval = gfx.tier === "mobile" ? 0.55 : 0.3;
      if (pathTimer > pathInterval) {
        pathTimer = 0;
        updatePath(craft, craft.pos);
      }
    }
  }

  const focus = focusOf();
  const alt = craft ? altitudeOf(craft) : 3;
  if (rocket && craft) {
    rocket.root.quaternion.set(craft.q.x, craft.q.y, craft.q.z, craft.q.w);
    rocket.root.position.set(0, 0, 0);
    const hot = burningStages(craft);
    const hotIndex = new Set(hot.map((s) => craft!.stages.indexOf(s)));
    let lit = 0;
    const throttleMap = new Map<number, number>();
    for (const em of rocket.nozzles) {
      const throttle = hotIndex.has(em.stage) ? craft.throttle : 0;
      throttleMap.set(em.stage, Math.max(throttleMap.get(em.stage) ?? 0, throttle));
      lit = Math.max(lit, throttle);
    }
    focusVec.set(focus.x, focus.y, focus.z);
    const onPad = altitudeOf(craft) < 120;
    particles?.setPadSteam(onPad && craft.throttle > 0.02 && craft.throttle < 0.45 ? craft.throttle : 0);
    particles?.update(rocket.root, throttleMap, alt, onPad, dt, focusVec);
    flame.intensity = lit * 85;
    flame.position.set(0, -(rocket.height * 0.08 + 2), 0);
  }

  stepDebris(dt, focus);
  updateScenery(scenery, focus, alt, dt, warp);
  const fog = scene.fog as THREE.Fog;
  const dayLen = 7200;
  const phase = ((missionSeconds % dayLen) + dayLen) % dayLen / dayLen;
  const sunElev = Math.sin(phase * Math.PI * 2 - Math.PI * 0.42) * 0.78 + 0.06;
  const night = THREE.MathUtils.smoothstep(0.22, -0.14, sunElev);
  if (alt > 22_000) {
    fog.near = 80_000;
    fog.far = 4_000_000;
    fog.color.set(0x0a1018);
  } else {
    fog.near = 2200;
    fog.far = 14000;
    fog.color.setRGB(
      THREE.MathUtils.lerp(0.42, 0.66, 1 - night),
      THREE.MathUtils.lerp(0.54, 0.78, 1 - night),
      THREE.MathUtils.lerp(0.68, 0.9, 1 - night),
    );
  }

  const mapOpen = orbitMap?.isOpen() ?? false;
  applyMapView(scenery, mapOpen);
  if (mapOpen) {
    scenery.earth.visible = true;
    scenery.clouds.visible = true;
    scenery.atmo.visible = true;
    scenery.karman.visible = true;
    scenery.pad.visible = false;
    scenery.patch.visible = false;
    scenery.site.visible = false;
    (scenery.sky.material as THREE.ShaderMaterial).uniforms.uAlt.value = 340_000;
    fog.near = 28_000_000;
    fog.far = 90_000_000;
    fog.color.set(0x010308);
    renderer.setClearColor(0x010308, 1);
    scenery.sun.intensity = Math.max(scenery.sun.intensity, 7.8);
  } else {
    renderer.setClearColor(0xa8d0f2, 1);
  }
  worldMap?.update(focus, craft?.pos ?? null, launchSite.id, camera);
  const chase = mode === "flight" && launched && !mapOpen;
  localFrame(focus, up, east, north);
  if (mapOpen) {
    const dist = Math.max(EARTH_R * 1.4, WORLD_MAP_DISTANCE * zoom);
    camDesired.set(up.x * dist, up.y * dist, up.z * dist);
    rotateCamOffset(camDesired, camOrbitYaw, camOrbitPitch, up, east);
    camDesired.x -= focus.x;
    camDesired.y -= focus.y;
    camDesired.z -= focus.z;
    camLook.set(-focus.x, -focus.y, -focus.z);
  } else if (!chase) {
    if ((mode === "title" || mode === "hangar" || mode === "builder") && !dragging) yaw += dt * 0.07;
    const dist = Math.max(55, (rocket?.height ?? 40) * (rocket ? 1.85 : 1.55) * zoom);
    const cp = Math.cos(pitchCam);
    const sp = Math.sin(pitchCam);
    const sy = Math.sin(yaw);
    const cy = Math.cos(yaw);
    camDesired.set(
      (east.x * sy * cp + up.x * sp + north.x * cy * cp) * dist,
      (east.y * sy * cp + up.y * sp + north.y * cy * cp) * dist,
      (east.z * sy * cp + up.z * sp + north.z * cy * cp) * dist,
    );
    const lookH = (rocket?.height ?? 24) * 0.2;
    camLook.set(up.x * lookH, up.y * lookH, up.z * lookH);
  } else if (craft && rocket) {
    const right = v3();
    qRot(nose, craft.q, { x: 0, y: 1, z: 0 });
    qRot(right, craft.q, { x: 1, y: 0, z: 0 });
    const pull = ((rocket.height || 40) * 1.55 + 36 + Math.pow(Math.max(alt, 1), 0.62) * 1.15) * zoom;
    const along = nose.x * up.x + nose.y * up.y + nose.z * up.z;
    let backX = nose.x - up.x * along;
    let backY = nose.y - up.y * along;
    let backZ = nose.z - up.z * along;
    const bl = Math.hypot(backX, backY, backZ);
    if (bl < 0.15) {
      backX = east.x;
      backY = east.y;
      backZ = east.z;
    } else {
      backX /= bl;
      backY /= bl;
      backZ /= bl;
    }
    const mid = rocket.height * 0.44;
    const side = 0.42;
    const lift = 0.22;
    camDesired.set(
      (-backX * pull + right.x * pull * side + up.x * pull * lift),
      (-backY * pull + right.y * pull * side + up.y * pull * lift + mid * 0.35),
      (-backZ * pull + right.z * pull * side + up.z * pull * lift),
    );
    camLook.set(nose.x * mid, nose.y * mid, nose.z * mid);
  }
  if (!mapOpen) {
    camOrbitScratch.copy(camDesired);
    rotateCamOffset(camOrbitScratch, camOrbitYaw, camOrbitPitch, up, east);
    camDesired.copy(camOrbitScratch);
  }
  const blend = 1 - Math.exp(-dt * 3.4);
  camera.position.lerp(camDesired, blend);
  const focusLen = len3(focus) || 1;
  if (mapOpen) camera.up.set(north.x, north.y, north.z);
  else camera.up.set(focus.x / focusLen, focus.y / focusLen, focus.z / focusLen);
  camera.lookAt(camLook);
  scenery.sky.position.copy(camera.position);
  sound.update(craft?.throttle ?? 0, alt, mode === "flight" && !paused, alt < 120, craft?.qDyn ?? 0);
  orbitMap?.draw(craft, launched);

  renderer.render(scene, camera);
}

function toggleWorldMap(): void {
  const open = !(orbitMap?.isOpen() ?? false);
  orbitMap?.setOpen(open);
  worldMap?.setOpen(open);
  if (open) {
    zoom = 1;
    toast("Earth — drag to spin the world, tap a pad");
  }
}

function goHangar(): void {
  mode = "hangar";
  launched = false;
  paused = false;
  finished = false;
  heatWarned = false;
  camOrbitYaw = 0;
  camOrbitPitch = 0;
  syncPadDress(scenery, missionById(missionId).dressRehearsal);
  mapMode = false;
  orbitMap?.setOpen(false);
  worldMap?.setOpen(false);
  hide("title");
  hide("builder");
  hide("hud");
  hide("pause");
  hide("end");
  hide("banner");
  show("hangar");
  if (!rocket) void selectVehicle(spec);
}

function goFlight(): void {
  if (!craft || !rocket) {
    toast("Wait for the vehicle.");
    return;
  }
  mode = "flight";
  launched = false;
  finished = false;
  paused = false;
  karmanHit = false;
  maxQ = 0;
  maxQCalled = false;
  warp = 1;
  guideMode = "manual";
  sasOn = false;
  playerThrottle = 0;
  mapMode = false;
  orbitMap?.setOpen(false);
  worldMap?.setOpen(false);
  craftAtSite();
  craft.throttle = 0;
  heatWarned = false;
  syncPadDress(scenery, false);
  pathLine.visible = false;
  particles?.setEmitters(rocket.nozzles);
  hide("hangar");
  hide("builder");
  hide("title");
  hide("end");
  show("hud");
  $("callout").textContent = "";
}

window.addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  keys.add(k);
  if (k === "h") {
    $("help").classList.toggle("hidden");
    return;
  }
  if (e.key === "Escape") {
    if (orbitMap?.isOpen()) {
      orbitMap.setOpen(false);
      worldMap?.setOpen(false);
      e.preventDefault();
      return;
    }
    if (mode === "flight" && !finished) {
      setPaused(!paused);
    }
    return;
  }
  if (k === "g" && mode === "flight" && craft) {
    const i = GUIDE_CYCLE.indexOf(guideMode);
    guideMode = GUIDE_CYCLE[(i + 1) % GUIDE_CYCLE.length];
    playerThrottle = craft.throttle;
    toast(guideLabel(guideMode));
  }
  if (k === "m" && (mode === "flight" || mode === "hangar")) {
    toggleWorldMap();
  }
  if (k === "l") {
    showPath3d = !showPath3d;
    pathLine.visible = showPath3d && mode === "flight" && launched;
    toast(showPath3d ? "3D trajectory on (L)" : "3D trajectory off");
  }
  if (k === "t" && mode === "flight") {
    sasOn = !sasOn;
    toast(sasOn ? "SAS on" : "SAS off");
  }
  if (k === "]") warp = Math.min(1000, warp * 5);
  if (k === "[") warp = Math.max(1, warp / 5);
  if (k === "z") playerThrottle = 1;
  if (k === "x") playerThrottle = 0;
  if (k === " " && mode === "flight" && craft) {
    e.preventDefault();
    const index = manualStage(craft);
    if (index != null) detachStage(index);
  }
  if (k === "f" && craft && rocket) {
    if (jettisonFairing(craft)) for (const fairing of rocket.fairings) detachObject(fairing, 12);
  }
});
window.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));

let dragDist = 0;
canvas.addEventListener("pointerdown", (e) => {
  if (e.target !== canvas) return;
  dragging = true;
  dragDist = 0;
  dragX = e.clientX;
  dragY = e.clientY;
  canvas.setPointerCapture(e.pointerId);
});
window.addEventListener("pointerup", (e) => {
  if (dragging && dragDist < 10 && worldMap?.isOpen()) {
    const ndc = new THREE.Vector2((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, camera);
    const site = worldMap.pick(ray);
    if (site) {
      launchSite = site;
      writeSitePanel();
      relocateLaunchSite(scenery, launchSite);
      craftAtSite();
      toast(site.name);
      if (mode === "hangar") toggleWorldMap();
    }
  }
  dragging = false;
});
window.addEventListener("pointermove", (e) => {
  if (!dragging) return;
  const dx = e.clientX - dragX;
  const dy = e.clientY - dragY;
  dragDist += Math.hypot(dx, dy);
  camOrbitYaw -= dx * 0.005;
  camOrbitPitch = Math.max(-1.05, Math.min(1.05, camOrbitPitch + dy * 0.004));
  const chase = mode === "flight" && launched && !(orbitMap?.isOpen() ?? false);
  if (!chase) {
    yaw -= dx * 0.005;
    pitchCam = Math.max(-0.15, Math.min(1.15, pitchCam + dy * 0.004));
  }
  dragX = e.clientX;
  dragY = e.clientY;
});
canvas.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    zoom = Math.max(0.2, Math.min(30, zoom * Math.exp(e.deltaY * 0.001)));
  },
  { passive: false },
);
window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(effectivePixelRatio());
  renderer.setSize(window.innerWidth, window.innerHeight);
});

$("enter").onclick = () => {
  sound.resume();
  goHangar();
};
$("credits-open").onclick = () => {
  hide("title");
  show("credits");
};
$("credits-close").onclick = () => {
  hide("credits");
  show("title");
};
$("launch").onclick = () => {
  sound.resume();
  goFlight();
};
$("to-builder").onclick = () => {
  mode = "builder";
  hide("hangar");
  show("builder");
  renderStack();
  void selectVehicle(compileParts("Custom", partIds), partIds);
};
$("builder-back").onclick = () => goHangar();
$("builder-fly").onclick = () => {
  sound.resume();
  goFlight();
};
function setPaused(v: boolean): void {
  if (mode !== "flight" || finished) return;
  paused = v;
  if (paused) show("pause");
  else hide("pause");
}

$("resume").onclick = () => setPaused(false);
$("abort").onclick = () => {
  for (const d of debris) scene.remove(d.obj);
  debris.length = 0;
  goHangar();
  void selectVehicle(spec, spec.kind === "procedural" ? partIds : undefined);
};
$("end-hangar").onclick = () => {
  for (const d of debris) scene.remove(d.obj);
  debris.length = 0;
  goHangar();
  void selectVehicle(spec, spec.kind === "procedural" ? partIds : undefined);
};
$("music-btn").onclick = () => {
  sound.resume();
  $("help").classList.toggle("hidden");
};
$("music-file").onchange = () => {
  const file = $("music-file") as HTMLInputElement;
  const picked = file.files?.[0];
  if (picked) void sound.useFile(picked).then(() => toast(`Playing ${picked.name}`));
};

function fireStage(): void {
  if (mode !== "flight" || !craft) return;
  const index = manualStage(craft);
  if (index != null) detachStage(index);
}

function wireTouchUi(): void {
  const stick = $("stick");
  const knob = stick.querySelector("i") as HTMLElement;
  const setStick = (px: number, py: number): void => {
    const r = 38;
    touchPitch = Math.max(-1, Math.min(1, -py / r));
    touchYaw = Math.max(-1, Math.min(1, px / r));
    knob.style.transform = `translate(${px}px, ${py}px)`;
  };
  stick.addEventListener("pointerdown", (e) => {
    stickDrag = true;
    stick.setPointerCapture(e.pointerId);
    const b = stick.getBoundingClientRect();
    stickCx = b.left + b.width / 2;
    stickCy = b.top + b.height / 2;
  });
  stick.addEventListener("pointermove", (e) => {
    if (!stickDrag) return;
    let px = e.clientX - stickCx;
    let py = e.clientY - stickCy;
    const len = Math.hypot(px, py);
    if (len > 42) {
      px = (px / len) * 42;
      py = (py / len) * 42;
    }
    setStick(px, py);
  });
  const endStick = (): void => {
    stickDrag = false;
    touchPitch = 0;
    touchYaw = 0;
    setStick(0, 0);
  };
  stick.addEventListener("pointerup", endStick);
  stick.addEventListener("pointercancel", endStick);

  document.querySelectorAll<HTMLButtonElement>(".dpad-btn").forEach((btn) => {
    const axis = btn.dataset.stick as "pitch" | "yaw" | "roll";
    const dir = Number(btn.dataset.dir);
    const down = (): void => {
      if (axis === "pitch") touchPitch = dir;
      if (axis === "yaw") touchYaw = dir;
      if (axis === "roll") touchRoll = dir;
    };
    const up = (): void => {
      if (axis === "pitch") touchPitch = 0;
      if (axis === "yaw") touchYaw = 0;
      if (axis === "roll") touchRoll = 0;
    };
    btn.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      down();
    });
    btn.addEventListener("pointerup", up);
    btn.addEventListener("pointerleave", up);
  });

  document.querySelectorAll<HTMLButtonElement>("[data-act]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const act = btn.dataset.act;
      if (act === "map") toggleWorldMap();
      if (act === "warp-up") warp = Math.min(1000, warp * 5);
      if (act === "warp-down") warp = Math.max(1, warp / 5);
      if (act === "sas") {
        sasOn = !sasOn;
        toast(sasOn ? "SAS on" : "SAS off");
      }
      if (act === "path") {
        showPath3d = !showPath3d;
        pathLine.visible = showPath3d && mode === "flight" && launched;
        toast(showPath3d ? "3D path on" : "3D path off");
      }
    });
  });
  $("stage-btn").onclick = () => fireStage();

  const tv = $("throttle-v");
  const setThrottleFromY = (clientY: number): void => {
    const r = tv.getBoundingClientRect();
    const t = 1 - (clientY - r.top) / r.height;
    playerThrottle = Math.max(0, Math.min(1, t));
  };
  tv.addEventListener("pointerdown", (e) => {
    tv.setPointerCapture(e.pointerId);
    setThrottleFromY(e.clientY);
  });
  tv.addEventListener("pointermove", (e) => {
    if (!tv.hasPointerCapture(e.pointerId)) return;
    setThrottleFromY(e.clientY);
  });

  $("map-open").onclick = () => toggleWorldMap();
  $("map-close").onclick = () => {
    orbitMap.setOpen(false);
    worldMap.setOpen(false);
  };
  const worldBtn = document.getElementById("world-btn");
  worldBtn?.addEventListener("click", () => toggleWorldMap());
  const stagePc = document.getElementById("stage-pc");
  stagePc?.addEventListener("click", () => fireStage());
  $("pause-chip").onclick = () => {
    if (orbitMap?.isOpen()) {
      orbitMap.setOpen(false);
      worldMap.setOpen(false);
      return;
    }
    setPaused(!paused);
  };
}

async function boot(): Promise<void> {
  const earthMap = await loadEarthTexture(gfx.earthAnisotropy);
  scenery = buildScenery(earthMap, gfx);
  scene.add(scenery.sky, scenery.earth, scenery.clouds, scenery.atmo, scenery.karman, scenery.patch, scenery.site, scenery.pad);
  scene.add(scenery.sun, scenery.sun.target, scenery.fill, scenery.bounce);
  particles = new ExhaustParticles(scene, gfx.particleMax, gfx.particleRate);
  orbitMap = new OrbitMap(
    document.querySelector<HTMLCanvasElement>("#orbit-map")!,
    document.getElementById("map-wrap") ?? undefined,
  );
  worldMap = new WorldMap();
  scene.add(worldMap.root);
  launchSite = defaultSiteForVehicle(spec.id);
  buildTitleCredits();
  buildHangar();
  buildParts();
  wireTouchUi();
  writeDetail(spec);
  void selectVehicle(spec);
  syncPadDress(scenery, missionById(missionId).dressRehearsal);
  if ("serviceWorker" in navigator && import.meta.env.PROD) {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }
  requestAnimationFrame(frame);
}

void boot();
