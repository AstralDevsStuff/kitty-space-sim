import * as THREE from "three";
import type { GfxSettings } from "../device";
import { gfx as activeGfx } from "../device";
import { PadStyle, siteLatRad, siteLonRad, LaunchSite, DEFAULT_SITE } from "../sim/sites";
import { EARTH_R, KARMAN, V3, latLonOf, len3, surfacePoint } from "../sim/math";
import { buildPadConvoy, buildPadLights, setPadLightsIntensity } from "./padExtras";
import { buildLaunchComplex, updateMechanisms } from "./complex";

function sunOverThePad(lat: number, lon: number): THREE.Vector3 {
  const p = surfacePoint({ x: 0, y: 0, z: 0 }, lat, lon, 0);
  const up = new THREE.Vector3(p.x, p.y, p.z).normalize();
  const east = new THREE.Vector3().crossVectors(up, new THREE.Vector3(0, 1, 0)).normalize();
  const elev = 0.62;
  return new THREE.Vector3()
    .addScaledVector(up, Math.sin(elev))
    .addScaledVector(east, Math.cos(elev))
    .normalize();
}

let launchLat = siteLatRad(DEFAULT_SITE);
let launchLon = siteLonRad(DEFAULT_SITE);
const sunDir = sunOverThePad(launchLat, launchLon);
/** Mission clock (seconds); drives day/night. Seeded so the pad starts in daylight. */
export let missionSeconds = 3300;

export function sunDirection(): THREE.Vector3 {
  return sunDir;
}

export function tickMissionTime(dt: number, warp: number): void {
  missionSeconds += dt * (22 + warp * 36);
}

function recomputeSun(up: THREE.Vector3, east: THREE.Vector3): number {
  const dayLen = 7200;
  const phase = ((missionSeconds % dayLen) + dayLen) % dayLen / dayLen;
  const elev = Math.sin(phase * Math.PI * 2 - Math.PI * 0.42) * 0.78 + 0.06;
  const az = 0.48;
  const north = scratch.crossVectors(east, up).normalize();
  const horiz = Math.sqrt(Math.max(0, 1 - elev * elev));
  sunDir.copy(up).multiplyScalar(elev).addScaledVector(east, Math.cos(az) * horiz).addScaledVector(north, Math.sin(az) * horiz);
  if (sunDir.lengthSq() < 1e-6) sunDir.copy(up);
  else sunDir.normalize();
  return sunDir.dot(up);
}

function syncSunUniforms(scenery: Scenery): void {
  const sunVal = sunDir;
  const skyMat = scenery.sky.material as THREE.ShaderMaterial;
  skyMat.uniforms.uSun.value.copy(sunVal);
  (scenery.clouds.material as THREE.ShaderMaterial).uniforms.uSun.value.copy(sunVal);
  (scenery.atmo.material as THREE.ShaderMaterial).uniforms.uSun.value.copy(sunVal);
  (scenery.karman.material as THREE.ShaderMaterial).uniforms.uSun.value.copy(sunVal);
  const earthMat = scenery.earth.material as THREE.ShaderMaterial;
  earthMat.uniforms.uSun.value.copy(sunVal);
  const patchMat = scenery.patch.material as THREE.ShaderMaterial;
  patchMat.uniforms.uSun.value.copy(sunVal);
}

function hash2(ix: number, iy: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function noise2(x: number, y: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const xf = x - x0;
  const yf = y - y0;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(x0, y0);
  const b = hash2(x0 + 1, y0);
  const c = hash2(x0, y0 + 1);
  const d = hash2(x0 + 1, y0 + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x: number, y: number): number {
  let v = 0;
  let a = 0.5;
  let f = 1;
  for (let i = 0; i < 6; i++) {
    v += a * noise2(x * f, y * f);
    f *= 2.02;
    a *= 0.5;
  }
  return v;
}

/** Equirectangular Earth. Public-domain NASA imagery can replace this file later. */
export function makeEarthTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No 2D context");
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const lat = (0.5 - y / h) * Math.PI;
    for (let x = 0; x < w; x++) {
      const lon = (x / w - 0.5) * Math.PI * 2;
      const nx = lon * 1.15;
      const ny = lat * 1.35;
      const cont = fbm(nx + 4.2, ny - 1.7);
      const warp = fbm(nx * 2.4 + 9.0, ny * 2.4);
      const elev = cont * 0.65 + warp * 0.35;
      const ice = Math.abs(lat) > 1.15 || (Math.abs(lat) > 0.95 && elev > 0.48);
      const land = elev > 0.545 && Math.abs(lat) < 1.35;
      let r: number;
      let g: number;
      let b: number;
      if (ice) {
        r = 214;
        g = 224;
        b = 230;
      } else if (land) {
        const dry = fbm(nx * 3.0 + 2.0, ny * 3.0);
        const mount = Math.max(0, elev - 0.62);
        r = 74 + dry * 90 + mount * 140;
        g = 92 + (1 - dry) * 50 + mount * 80;
        b = 48 + mount * 70;
        if (dry > 0.62 && Math.abs(lat) < 0.7) {
          r = 168;
          g = 142;
          b = 96;
        }
      } else {
        const depth = Math.max(0, 0.545 - elev);
        r = 14 + (1 - depth) * 30;
        g = 52 + (1 - depth) * 70;
        b = 92 + (1 - depth) * 50;
      }
      const i = (y * w + x) * 4;
      img.data[i] = r;
      img.data[i + 1] = g;
      img.data[i + 2] = b;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

const EARTH_TEXTURE_URL = "/textures/earth.jpg";

function configureEarthTexture(tex: THREE.Texture, anisotropy = 16): THREE.Texture {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

/** Downscale GPU uploads so iPhone does not jetsam 4K Earth / GLB atlases. */
export function resizeTexture(tex: THREE.Texture, maxDim: number): THREE.Texture {
  const img = tex.image as { width?: number; height?: number; complete?: boolean } | undefined;
  const w = img?.width ?? 0;
  const h = img?.height ?? 0;
  if (!w || !h || Math.max(w, h) <= maxDim) return tex;
  const scale = maxDim / Math.max(w, h);
  const cw = Math.max(1, Math.round(w * scale));
  const ch = Math.max(1, Math.round(h * scale));
  const c = document.createElement("canvas");
  c.width = cw;
  c.height = ch;
  const ctx = c.getContext("2d");
  if (!ctx) return tex;
  try {
    ctx.drawImage(img as CanvasImageSource, 0, 0, cw, ch);
  } catch {
    return tex;
  }
  const out = new THREE.CanvasTexture(c);
  out.colorSpace = tex.colorSpace;
  out.wrapS = tex.wrapS;
  out.wrapT = tex.wrapT;
  out.flipY = tex.flipY;
  out.anisotropy = tex.anisotropy;
  out.needsUpdate = true;
  tex.dispose();
  return out;
}

/** Prefer `public/textures/earth.jpg`; procedural map only if the file cannot be loaded. */
export async function loadEarthTexture(anisotropy = activeGfx.earthAnisotropy): Promise<THREE.Texture> {
  const loader = new THREE.TextureLoader();
  try {
    let tex = configureEarthTexture(await loader.loadAsync(EARTH_TEXTURE_URL), anisotropy);
    tex = resizeTexture(tex, activeGfx.earthMaxDim);
    tex.anisotropy = anisotropy;
    return tex;
  } catch {
    const t = makeEarthTexture();
    t.anisotropy = Math.min(anisotropy, 1);
    return t;
  }
}

export function makeEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const w = activeGfx.envMapSize;
  const h = Math.max(64, Math.round(w / 2));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  if (!g) throw new Error("No 2D context");
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, "#6eb0ff");
  sky.addColorStop(0.28, "#9ccbff");
  sky.addColorStop(0.46, "#d7ebff");
  sky.addColorStop(0.5, "#fff4e4");
  sky.addColorStop(0.515, "#cbb896");
  sky.addColorStop(0.62, "#5a8a4a");
  sky.addColorStop(0.78, "#2f4a32");
  sky.addColorStop(1, "#1a241c");
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  g.fillStyle = "rgba(255,250,236,1)";
  g.beginPath();
  g.arc(w * 0.77, h * 0.21, Math.max(8, w * 0.05), 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "rgba(255,255,255,0.22)";
  g.beginPath();
  g.ellipse(w * 0.41, h * 0.37, w * 0.33, h * 0.055, 0, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.ellipse(w * 0.68, h * 0.39, w * 0.21, h * 0.043, 0.1, 0, Math.PI * 2);
  g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromEquirectangular(tex).texture;
  pmrem.dispose();
  tex.dispose();
  return env;
}

const groundVert = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vWorld;
  varying vec2 vUv;
  #include <common>
  #include <logdepthbuf_pars_vertex>
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    vUv = uv;
    gl_Position = projectionMatrix * viewMatrix * world;
    #include <logdepthbuf_vertex>
  }
`;

const groundFrag = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uSun;
  uniform float uSpaceGlow;
  uniform float uAmbient;
  varying vec3 vNormal;
  varying vec3 vWorld;
  #include <common>
  #include <logdepthbuf_pars_fragment>
  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  void main() {
    vec3 n = normalize(vNormal);
    float lat = asin(clamp(n.y, -1.0, 1.0));
    float lon = atan(n.z, n.x);
    vec2 uv = vec2(lon / 6.2831853 + 0.5, lat / 3.1415926 + 0.5);
    vec3 day = texture2D(uMap, uv).rgb;
    float ndl = max(dot(n, normalize(uSun)), 0.0);
    float wrap = max(dot(n, normalize(uSun + n * 0.15)), 0.0);
    float ocean = smoothstep(0.04, 0.22, day.b - max(day.r, day.g * 0.9));
    vec3 col = day * (uAmbient + 0.88 * wrap);
    col += vec3(0.05, 0.08, 0.16) * (1.0 - ndl);
    col = mix(col, day * 1.08, 0.1);
    vec3 viewDir = normalize(cameraPosition - vWorld);
    float spec = pow(max(dot(reflect(-normalize(uSun), n), viewDir), 0.0), 90.0);
    col += vec3(0.9, 0.95, 1.0) * spec * ocean * ndl * 0.85;
    float fres = pow(1.0 - max(dot(n, viewDir), 0.0), 3.0);
    col += vec3(0.45, 0.7, 1.0) * fres * (0.18 + uSpaceGlow * 0.22);
    float cities = step(0.993, hash(floor(uv * vec2(900.0, 450.0)))) * (1.0 - ocean);
    col += vec3(1.0, 0.72, 0.38) * cities * (1.0 - smoothstep(0.0, 0.22, ndl)) * (0.85 + uSpaceGlow * 0.35);
    gl_FragColor = vec4(col, 1.0);
    #include <logdepthbuf_fragment>
  }
`;

function groundMaterial(map: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: map },
      uSun: { value: sunDir.clone() },
      uSpaceGlow: { value: 0 },
      uAmbient: { value: 0.22 },
    },
    vertexShader: groundVert,
    fragmentShader: groundFrag,
  });
}

export type Scenery = {
  sky: THREE.Mesh;
  earth: THREE.Mesh;
  clouds: THREE.Mesh;
  atmo: THREE.Mesh;
  karman: THREE.Mesh;
  patch: THREE.Mesh;
  site: THREE.Mesh;
  pad: THREE.Group;
  convoy: THREE.Group;
  padLights: THREE.Group;
  sun: THREE.DirectionalLight;
  fill: THREE.HemisphereLight;
  bounce: THREE.DirectionalLight;
  time: { value: number };
};

export function buildScenery(earthMap: THREE.Texture, gfx: GfxSettings = activeGfx): Scenery {
  const [skyW, skyH] = gfx.skySegments;
  const sky = new THREE.Mesh(new THREE.SphereGeometry(80_000, skyW, skyH), skyMaterial());
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  sky.material.fog = false;

  const [ew, eh] = gfx.earthSegments;
  const earthGeo = new THREE.SphereGeometry(EARTH_R, ew, eh);
  const earth = new THREE.Mesh(earthGeo, groundMaterial(earthMap));
  earth.renderOrder = 0;

  const [cw, ch] = gfx.cloudSegments;
  const clouds = new THREE.Mesh(new THREE.SphereGeometry(EARTH_R + 7_000, cw, ch), cloudMaterial());
  clouds.renderOrder = 1;

  const [aw, ah] = gfx.atmoSegments;
  const atmo = new THREE.Mesh(new THREE.SphereGeometry(EARTH_R * 1.028, aw, ah), atmoMaterial());
  atmo.renderOrder = 2;

  const [kw, kh] = gfx.karmanSegments;
  const karman = new THREE.Mesh(new THREE.SphereGeometry(EARTH_R + KARMAN, kw, kh), karmanMaterial());
  karman.renderOrder = 3;

  const patch = makePatch(earthMap, gfx.patchGrid);
  patch.visible = gfx.patchEnabled;
  patch.userData.patchEnabled = gfx.patchEnabled;
  const site = makeSite(launchLat, launchLon, DEFAULT_SITE.padStyle);
  const th = towerHeight(DEFAULT_SITE.padStyle);
  const pad = makePad(DEFAULT_SITE.padStyle, th);
  const convoy = buildPadConvoy(DEFAULT_SITE.padStyle, false);
  const padLights = gfx.padLights ? buildPadLights() : new THREE.Group();
  pad.add(convoy);
  pad.add(padLights);

  const sun = new THREE.DirectionalLight(0xfff1dc, 7.4);
  sun.position.copy(sunDir).multiplyScalar(400);
  sun.castShadow = gfx.shadows;
  sun.shadow.mapSize.set(gfx.shadowMapSize, gfx.shadowMapSize);
  sun.shadow.camera.near = 4;
  sun.shadow.camera.far = 900;
  sun.shadow.camera.left = -220;
  sun.shadow.camera.right = 220;
  sun.shadow.camera.top = 240;
  sun.shadow.camera.bottom = -120;
  sun.shadow.bias = -0.0002;

  const fill = new THREE.HemisphereLight(0xd7ecff, 0x3a5340, 2.05);
  const bounce = new THREE.DirectionalLight(0xb7d2ff, 1.15);
  bounce.position.copy(sunDir).multiplyScalar(-180);
  bounce.position.y += 90;

  return {
    sky,
    earth,
    clouds,
    atmo,
    karman,
    patch,
    site,
    pad,
    convoy,
    padLights,
    sun,
    fill,
    bounce,
    time: { value: 0 },
  };
}

function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.geometry.dispose();
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats) mat.dispose();
    }
  });
}

export function syncPadDress(scenery: Scenery, dress: boolean): void {
  const style = scenery.site.userData.padStyle as PadStyle;
  scenery.pad.remove(scenery.convoy);
  disposeObject3D(scenery.convoy);
  scenery.convoy = buildPadConvoy(style, dress);
  scenery.pad.add(scenery.convoy);
}

function makePatch(map: THREE.Texture, grid = 80): THREE.Mesh {
  const n = Math.max(2, grid);
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(n * n * 3);
  const nrm = new Float32Array(n * n * 3);
  const uv = new Float32Array(n * n * 2);
  const idx: number[] = [];
  for (let y = 0; y < n - 1; y++) {
    for (let x = 0; x < n - 1; x++) {
      const i = y * n + x;
      idx.push(i, i + 1, i + n, i + 1, i + n + 1, i + n);
    }
  }
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, groundMaterial(map));
  mesh.frustumCulled = false;
  mesh.userData.grid = n;
  return mesh;
}

function padSiteTexture(style: PadStyle): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  const S = activeGfx.litePad ? 256 : 1024;
  const k = S / 1024;
  canvas.width = S;
  canvas.height = S;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("No 2D context");
  if (style === "starbase") {
    g.fillStyle = "#c4a574";
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < (activeGfx.litePad ? 12 : 40); i++) {
      g.fillStyle = `rgba(120, 100, 70, ${0.12 + (i % 3) * 0.05})`;
      g.fillRect(((i * 131) % 900) * k, ((i * 67) % 900) * k, 120 * k, 80 * k);
    }
    g.fillStyle = "#9a968e";
    g.beginPath();
    g.ellipse(512 * k, 520 * k, 180 * k, 140 * k, 0, 0, Math.PI * 2);
    g.fill();
  } else if (style === "vandenberg") {
    g.fillStyle = "#1a4e84";
    g.fillRect(0, 0, S, 400 * k);
    g.fillStyle = "#2d5a45";
    g.fillRect(0, 380 * k, S, 644 * k);
    g.fillStyle = "#8a877f";
    g.fillRect(420 * k, 460 * k, 200 * k, 100 * k);
  } else if (style === "baikonur") {
    g.fillStyle = "#8f9a6a";
    g.fillRect(0, 0, S, S);
    g.fillStyle = "#6a7a52";
    for (let i = 0; i < (activeGfx.litePad ? 16 : 50); i++) {
      g.beginPath();
      g.ellipse((100 + (i * 83) % 820) * k, (120 + (i * 59) % 780) * k, 60 * k, 25 * k, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = "#a39a8e";
    g.fillRect(430 * k, 480 * k, 180 * k, 90 * k);
  } else if (style === "mahia") {
    g.fillStyle = "#0e4a7a";
    g.fillRect(0, 0, S, 520 * k);
    g.fillStyle = "#1f5a3a";
    g.fillRect(0, 500 * k, S, 524 * k);
    g.fillStyle = "#9a968e";
    g.beginPath();
    g.ellipse(512 * k, 540 * k, 90 * k, 70 * k, 0, 0, Math.PI * 2);
    g.fill();
  } else {
    g.fillStyle = "#123e5c";
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < (activeGfx.litePad ? 20 : 80); i++) {
      g.fillStyle = `rgba(8, 40, 64, ${0.15 + (i % 5) * 0.04})`;
      g.beginPath();
      g.ellipse((200 + (i * 97) % 800) * k, (180 + (i * 53) % 700) * k, (80 + (i % 7) * 20) * k, (30 + (i % 4) * 10) * k, i, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = "#1f6a45";
    g.beginPath();
    g.ellipse(512 * k, 470 * k, 340 * k, 260 * k, -0.4, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#c2b48a";
    g.beginPath();
    g.ellipse(560 * k, 430 * k, 220 * k, 120 * k, 0.2, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#8a877f";
    g.fillRect(430 * k, 470 * k, 220 * k, 90 * k);
    g.fillStyle = "#3e3a36";
    g.fillRect(500 * k, 500 * k, 28 * k, 70 * k);
    g.fillStyle = "#d8d4cc";
    g.fillRect(250 * k, 512 * k, 520 * k, 10 * k);
  }
  return canvas;
}

function makeSite(lat: number, lon: number, style: PadStyle): THREE.Mesh {
  const canvas = padSiteTexture(style);
  return buildSiteMesh(lat, lon, canvas, style);
}

function buildSiteMesh(lat: number, lon: number, canvas: HTMLCanvasElement, style: PadStyle): THREE.Mesh {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const n = activeGfx.litePad ? 20 : 48;
  const radius = 42_000;
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(n * n * 3);
  const nrm = new Float32Array(n * n * 3);
  const uv = new Float32Array(n * n * 2);
  const idx: number[] = [];
  const origin = surfacePoint({ x: 0, y: 0, z: 0 }, lat, lon, 0);
  const up = new THREE.Vector3(origin.x, origin.y, origin.z).normalize();
  const east = new THREE.Vector3().crossVectors(up, new THREE.Vector3(0, 1, 0)).normalize();
  const north = new THREE.Vector3().crossVectors(east, up).normalize();
  const p = { x: 0, y: 0, z: 0 };
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const ex = (i / (n - 1) - 0.5) * 2 * radius;
      const ny = (j / (n - 1) - 0.5) * 2 * radius;
      const latP = lat + ny / EARTH_R;
      const lonP = lon + ex / (EARTH_R * Math.cos(lat));
      surfacePoint(p, latP, lonP, 3);
      const k = (j * n + i) * 3;
      pos[k] = p.x - origin.x;
      pos[k + 1] = p.y - origin.y;
      pos[k + 2] = p.z - origin.z;
      const radial = new THREE.Vector3(p.x, p.y, p.z).normalize();
      nrm[k] = radial.x;
      nrm[k + 1] = radial.y;
      nrm[k + 2] = radial.z;
      const u = (j * n + i) * 2;
      uv[u] = i / (n - 1);
      uv[u + 1] = j / (n - 1);
    }
  }
  for (let j = 0; j < n - 1; j++) {
    for (let i = 0; i < n - 1; i++) {
      const a = j * n + i;
      idx.push(a, a + 1, a + n, a + 1, a + n + 1, a + n);
    }
  }
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.92,
    metalness: 0.02,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = activeGfx.shadows;
  mesh.userData.anchor = origin;
  mesh.userData.padStyle = style;
  void north;
  return mesh;
}

function towerHeight(style: PadStyle): number {
  switch (style) {
    case "mahia":
      return 42;
    case "starbase":
      return 38;
    case "vandenberg":
      return 62;
    case "baikonur":
      return 78;
    default:
      return 86;
  }
}

export function relocateLaunchSite(scenery: Scenery, site: LaunchSite): void {
  launchLat = siteLatRad(site);
  launchLon = siteLonRad(site);
  const old = scenery.site;
  const newSite = makeSite(launchLat, launchLon, site.padStyle);
  newSite.position.copy(old.position);
  newSite.quaternion.copy(old.quaternion);
  old.parent?.add(newSite);
  old.parent?.remove(old);
  old.geometry.dispose();
  (old.material as THREE.Material).dispose();
  scenery.site = newSite;

  scenery.pad.parent?.remove(scenery.pad);
  scenery.pad.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.geometry.dispose();
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats) mat.dispose();
    }
  });
  const th = towerHeight(site.padStyle);
  scenery.pad = makePad(site.padStyle, th);
  scenery.pad.add(scenery.convoy);
  scenery.pad.add(scenery.padLights);
  old.parent?.add(scenery.pad);
}

export function currentLaunchLatLon(): { lat: number; lon: number } {
  return { lat: launchLat, lon: launchLon };
}

export function makePad(style: PadStyle, _tower: number): THREE.Group {
  return buildLaunchComplex(style);
}

function skyMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    uniforms: {
      uSun: { value: sunDir.clone() },
      uUp: { value: new THREE.Vector3(0, 1, 0) },
      uAlt: { value: 0 },
      uTime: { value: 0 },
      uNight: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSun;
      uniform vec3 uUp;
      uniform float uAlt;
      uniform float uTime;
      uniform float uNight;
      varying vec3 vDir;
      float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      void main() {
        vec3 dir = normalize(vDir);
        vec3 sun = normalize(uSun);
        vec3 up = normalize(uUp);
        float upDot = dot(dir, up);
        float altT = smoothstep(12000.0, 105000.0, uAlt);
        vec3 zenith = vec3(0.28, 0.56, 0.92);
        vec3 horizon = vec3(0.78, 0.88, 0.97);
        vec3 sky = mix(horizon, zenith, pow(clamp(upDot * 0.92 + 0.08, 0.0, 1.0), 0.65));
        float below = smoothstep(0.04, -0.22, upDot);
        sky = mix(sky, horizon * 0.92, below * (1.0 - altT) * 0.22);
        float mu = max(dot(dir, sun), 0.0);
        float haze = exp(-max(upDot, 0.0) * 3.5) * (1.0 - altT);
        sky += vec3(1.0, 0.72, 0.42) * pow(mu, 8.0) * haze * 0.55;
        sky += vec3(1.0, 0.95, 0.85) * pow(mu, 80.0) * (1.0 - altT) * 0.35;
        sky = mix(sky, vec3(0.01, 0.02, 0.05), altT);
        sky = mix(sky, mix(vec3(0.02, 0.04, 0.1), vec3(0.04, 0.06, 0.12), 0.5), uNight * (1.0 - altT) * 0.85);
        float disc = smoothstep(0.9992, 0.9997, mu);
        vec3 col = sky + vec3(1.0, 0.97, 0.9) * disc * (3.0 - uNight * 2.6);
        vec3 cell = floor(dir * 260.0);
        float h = hash(cell);
        float star = 0.0;
        if (h > 0.985) {
          vec3 f = fract(dir * 260.0) - 0.5;
          float d = length(f);
          star = smoothstep(0.045, 0.0, d) * (h - 0.985) / 0.015;
        }
        vec3 gal = normalize(vec3(-0.4, 0.25, 0.88));
        float band = exp(-pow(dot(dir, gal) * 7.0, 2.0)) * 0.18;
        float starFade = smoothstep(18000.0, 85000.0, uAlt);
        col += vec3(0.85, 0.9, 1.0) * star * starFade * 1.6;
        col += vec3(0.55, 0.62, 0.85) * band * starFade;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

function atmoMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    uniforms: { uSun: { value: sunDir.clone() }, uLimbBoost: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vWorld;
      #include <common>
      #include <logdepthbuf_pars_vertex>
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSun;
      uniform float uLimbBoost;
      varying vec3 vNormal;
      varying vec3 vWorld;
      #include <logdepthbuf_pars_fragment>
      void main() {
        vec3 n = normalize(vNormal);
        vec3 viewDir = normalize(cameraPosition - vWorld);
        float fres = pow(1.0 - abs(dot(n, viewDir)), 2.8);
        float limb = pow(1.0 - abs(dot(n, viewDir)), 4.5);
        float sunDot = max(dot(n, normalize(uSun)), 0.0);
        float sun = pow(sunDot, 1.6);
        vec3 day = mix(vec3(0.14, 0.38, 0.82), vec3(0.55, 0.82, 1.0), sunDot);
        vec3 twi = mix(vec3(0.28, 0.12, 0.06), vec3(1.0, 0.62, 0.32), sun);
        vec3 col = mix(day, twi, smoothstep(0.02, 0.45, sunDot) * 0.65);
        float alpha = (fres * 0.78 + limb * 0.42) * uLimbBoost;
        gl_FragColor = vec4(col, alpha);
        #include <logdepthbuf_fragment>
      }
    `,
  });
}

/** Space-globe view: stronger limb, dim fill, starfield altitude. */
export function applyMapView(scenery: Scenery, active: boolean): void {
  const atmoMat = scenery.atmo.material as THREE.ShaderMaterial;
  atmoMat.uniforms.uLimbBoost.value = active ? 1.85 : 1;
  scenery.atmo.scale.setScalar(active ? 1.06 : 1);
  scenery.fill.intensity = active ? 0.42 : 2.05;
  scenery.bounce.intensity = active ? 0.35 : 1.15;
  const earthMat = scenery.earth.material as THREE.ShaderMaterial;
  earthMat.uniforms.uSpaceGlow.value = active ? 1.35 : 0;
  earthMat.uniforms.uAmbient.value = active ? 0.58 : 0.22;
  if (active) {
    scenery.sun.intensity = Math.max(scenery.sun.intensity, 8.2);
  }
}

function karmanMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    blending: THREE.AdditiveBlending,
    uniforms: { uSun: { value: sunDir.clone() } },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vWorld;
      #include <common>
      #include <logdepthbuf_pars_vertex>
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vWorld;
      #include <logdepthbuf_pars_fragment>
      void main() {
        vec3 n = normalize(vNormal);
        vec3 viewDir = normalize(cameraPosition - vWorld);
        float fres = pow(1.0 - abs(dot(n, viewDir)), 4.0);
        gl_FragColor = vec4(0.55, 0.82, 1.0, fres * 0.22);
        #include <logdepthbuf_fragment>
      }
    `,
  });
}

function cloudMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    uniforms: { uTime: { value: 0 }, uSun: { value: sunDir.clone() } },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vWorld;
      #include <common>
      #include <logdepthbuf_pars_vertex>
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        vNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSun;
      varying vec3 vNormal;
      varying vec3 vWorld;
      #include <logdepthbuf_pars_fragment>
      float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      float noise(vec3 p) {
        vec3 i = floor(p);
        vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash(i), hash(i+vec3(1,0,0)), f.x), mix(hash(i+vec3(0,1,0)), hash(i+vec3(1,1,0)), f.x), f.y),
                   mix(mix(hash(i+vec3(0,0,1)), hash(i+vec3(1,0,1)), f.x), mix(hash(i+vec3(0,1,1)), hash(i+vec3(1,1,1)), f.x), f.y), f.z);
      }
      void main() {
        vec3 n = normalize(vNormal);
        float c = noise(n * 7.5 + vec3(uTime * 0.004, 0.0, 0.0));
        c += 0.5 * noise(n * 16.0 + vec3(0.0, uTime * 0.003, 0.0));
        float a = smoothstep(0.55, 0.82, c);
        float ndl = 0.35 + 0.65 * max(dot(n, normalize(uSun)), 0.0);
        gl_FragColor = vec4(vec3(1.0) * ndl, a * 0.38);
        #include <logdepthbuf_fragment>
      }
    `,
  });
}

const scratch = new THREE.Vector3();
const radial = new THREE.Vector3();
const eastS = new THREE.Vector3();
const northS = new THREE.Vector3();
const poleY = new THREE.Vector3(0, 1, 0);
const basis = new THREE.Matrix4();

export function updateScenery(scenery: Scenery, focus: V3, alt: number, dt: number, warp = 1): void {
  scenery.time.value += dt;
  tickMissionTime(dt, warp);
  const skyMat = scenery.sky.material as THREE.ShaderMaterial;
  skyMat.uniforms.uAlt.value = alt;
  skyMat.uniforms.uTime.value = scenery.time.value;
  const ll = latLonOf(focus);
  const upFocus = skyMat.uniforms.uUp.value.set(focus.x, focus.y, focus.z).normalize();

  eastS.crossVectors(upFocus, poleY);
  if (eastS.lengthSq() < 1e-8) eastS.set(1, 0, 0);
  eastS.normalize();
  const sunElev = recomputeSun(upFocus, eastS);
  syncSunUniforms(scenery);
  const night = THREE.MathUtils.smoothstep(0.22, -0.14, sunElev);
  skyMat.uniforms.uNight.value = night;

  scenery.sun.position.copy(sunDir).multiplyScalar(500);
  scenery.sun.target.position.set(0, 0, 0);
  scenery.sun.target.updateMatrixWorld();
  setPadLightsIntensity(scenery.padLights, night);

  const showGlobe = alt > 28_000;
  scenery.earth.visible = showGlobe;
  scenery.clouds.visible = activeGfx.mapClouds && alt > 22_000;
  scenery.atmo.visible = alt > 28_000;
  scenery.karman.visible = alt > 70_000;
  const patchOn =
    scenery.patch.userData.patchEnabled === true && alt > 2_400 && alt < 160_000;
  scenery.patch.visible = patchOn;
  scenery.site.visible = alt > 1_800 && alt < 70_000;

  scratch.set(-focus.x, -focus.y, -focus.z);
  scenery.earth.position.copy(scratch);
  scenery.clouds.position.copy(scratch);
  scenery.atmo.position.copy(scratch);
  scenery.karman.position.copy(scratch);
  scenery.clouds.rotation.y = scenery.time.value * 0.002;

  const anchor = scenery.site.userData.anchor as V3;
  scenery.site.position.set(anchor.x - focus.x, anchor.y - focus.y, anchor.z - focus.z);
  scenery.pad.position.copy(scenery.site.position);
  const up = scratch.set(anchor.x, anchor.y, anchor.z).normalize();
  eastS.crossVectors(up, poleY);
  if (eastS.lengthSq() < 1e-8) eastS.set(1, 0, 0);
  eastS.normalize();
  northS.crossVectors(eastS, up).normalize();
  basis.makeBasis(eastS, up, northS);
  scenery.pad.quaternion.setFromRotationMatrix(basis);
  scenery.site.quaternion.identity();

  if (scenery.patch.visible && (scenery.patch.userData.grid as number) >= 8) {
    const n = scenery.patch.userData.grid as number;
    const radius = Math.min(1_400_000, Math.max(12_000, Math.sqrt(2 * EARTH_R * Math.max(alt, 30)) * 1.25));
    const pos = scenery.patch.geometry.attributes.position as THREE.BufferAttribute;
    const nrm = scenery.patch.geometry.attributes.normal as THREE.BufferAttribute;
    const uv = scenery.patch.geometry.attributes.uv as THREE.BufferAttribute;
    const p = { x: 0, y: 0, z: 0 };
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const ex = (i / (n - 1) - 0.5) * 2 * radius;
        const ny = (j / (n - 1) - 0.5) * 2 * radius;
        const lat = ll.lat + ny / EARTH_R;
        const lon = ll.lon + ex / (EARTH_R * Math.max(0.15, Math.cos(ll.lat)));
        surfacePoint(p, lat, lon, 0);
        const id = j * n + i;
        pos.setXYZ(id, p.x - focus.x, p.y - focus.y, p.z - focus.z);
        radial.set(p.x, p.y, p.z).normalize();
        nrm.setXYZ(id, radial.x, radial.y, radial.z);
        uv.setXY(id, lon / (Math.PI * 2) + 0.5, lat / Math.PI + 0.5);
      }
    }
    pos.needsUpdate = true;
    nrm.needsUpdate = true;
    uv.needsUpdate = true;
  }

  const air = Math.exp(-Math.max(0, alt) / 8500);
  const dayBoost = THREE.MathUtils.lerp(0.35, 1, 1 - night);
  scenery.sun.intensity = (4.6 + air * 3.6) * dayBoost;
  scenery.sun.color.setRGB(1, THREE.MathUtils.lerp(0.82, 0.95, 1 - night), THREE.MathUtils.lerp(0.75, 0.9, 1 - night));
  scenery.fill.intensity = (0.85 + air * 1.45) * (0.4 + 0.6 * dayBoost);
  scenery.bounce.intensity = (0.35 + air * 0.9) * dayBoost;
  scenery.bounce.position.copy(sunDir).multiplyScalar(-220);
  scenery.bounce.position.y += 110;
  scenery.pad.visible = alt < 90_000;
  updateMechanisms(scenery.pad, scenery.time.value, 0, alt < 120);
}

export function plumeMaterial(color: THREE.Color): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: true,
    uniforms: {
      uTime: { value: 0 },
      uThrottle: { value: 0 },
      uColor: { value: color },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vAlong;
      varying float vRadial;
      #include <common>
      #include <logdepthbuf_pars_vertex>
      void main() {
        vUv = uv;
        vAlong = clamp(-position.y, 0.0, 1.0);
        float radius = max(0.001, 1.0 + position.y);
        vRadial = length(position.xz) / radius;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uThrottle;
      uniform vec3 uColor;
      varying float vAlong;
      varying float vRadial;
      #include <logdepthbuf_pars_fragment>
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i+vec2(1.0,0.0)), f.x), mix(hash(i+vec2(0.0,1.0)), hash(i+vec2(1.0,1.0)), f.x), f.y);
      }
      void main() {
        float n = noise(vec2(vRadial * 6.0, vAlong * 4.0 - uTime * 6.0));
        float body = smoothstep(1.05, 0.15, vRadial + vAlong * 0.55);
        float core = exp(-pow(vRadial * 2.4, 2.0)) * (1.0 - vAlong);
        float diamonds = smoothstep(0.55, 1.0, sin(vAlong * 46.0 - uTime * 28.0) * 0.5 + 0.5);
        diamonds *= exp(-vAlong * 3.0) * (1.0 - vRadial);
        vec3 hot = mix(vec3(0.75, 0.9, 1.0), uColor, smoothstep(0.0, 0.25, vAlong));
        hot = mix(hot, vec3(1.0, 0.95, 0.85), core);
        hot += vec3(1.0, 0.9, 0.7) * diamonds;
        float alpha = body * (0.55 + 0.45 * n) * (1.0 - vAlong * 0.85) * uThrottle;
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(hot * (1.2 + core), alpha);
        #include <logdepthbuf_fragment>
      }
    `,
  });
}

export function makePlume(color: [number, number, number], radius: number, length: number): THREE.Mesh {
  const geo = new THREE.ConeGeometry(1, 1, activeGfx.liteGltf ? 10 : 28, 1, true);
  geo.rotateX(Math.PI);
  geo.translate(0, -0.5, 0);
  const mesh = new THREE.Mesh(geo, plumeMaterial(new THREE.Color(color[0], color[1], color[2])));
  mesh.scale.set(radius, length, radius);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return mesh;
}
