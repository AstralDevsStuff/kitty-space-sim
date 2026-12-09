import * as THREE from "three";

export type NozzleEmitter = {
  parent: THREE.Object3D;
  local: THREE.Vector3;
  stage: number;
  color: [number, number, number];
  radius: number;
  plume?: THREE.Mesh;
};

const DEFAULT_MAX = 4096;

type Slot = {
  life: number;
  maxLife: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  size: number;
  kind: number;
  rgb: [number, number, number];
};

const particleVert = /* glsl */ `
  attribute float aSize;
  varying vec3 vColor;
  varying float vKind;
  #include <common>
  #include <logdepthbuf_pars_vertex>
  void main() {
    vColor = color;
    vKind = aSize < 0.0 ? 1.0 : 0.0;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float s = abs(aSize);
    gl_PointSize = clamp(s * (280.0 / max(1.0, -mv.z)), 2.0, 96.0);
    #include <logdepthbuf_vertex>
  }
`;

const particleFrag = /* glsl */ `
  varying vec3 vColor;
  varying float vKind;
  #include <logdepthbuf_pars_fragment>
  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float d = length(p);
    if (d > 1.0) discard;
    float core = exp(-d * d * 4.2);
    float halo = smoothstep(1.0, 0.15, d);
    float a = mix(halo * 0.55, core, 1.0 - vKind) * 0.95;
    if (a < 0.03) discard;
    gl_FragColor = vec4(vColor * (0.65 + core * 0.9), a);
    #include <logdepthbuf_fragment>
  }
`;

export class ExhaustParticles {
  readonly root = new THREE.Group();
  private readonly geom: THREE.BufferGeometry;
  private readonly mesh: THREE.Points;
  private readonly slots: Slot[] = [];
  private readonly posAttr: THREE.BufferAttribute;
  private readonly colAttr: THREE.BufferAttribute;
  private readonly sizeAttr: THREE.BufferAttribute;
  private emitters: NozzleEmitter[] = [];
  private stagingBursts: { pos: THREE.Vector3; life: number }[] = [];
  private padSteam = 0;
  private cursor = 0;
  private acc = 0;
  private rate = 1;
  private readonly max: number;
  private readonly worldPos = new THREE.Vector3();
  private readonly worldDir = new THREE.Vector3();
  private readonly tmp = new THREE.Vector3();
  private readonly rootWorld = new THREE.Vector3();

  constructor(scene: THREE.Scene, maxParticles = DEFAULT_MAX, spawnRate = 1) {
    this.max = Math.max(64, maxParticles);
    this.rate = Math.max(0.15, Math.min(1, spawnRate));
    for (let i = 0; i < this.max; i++) {
      this.slots.push({
        life: 0,
        maxLife: 1,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        size: 1,
        kind: 0,
        rgb: [1, 1, 1],
      });
    }
    this.geom = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(new Float32Array(this.max * 3), 3);
    this.colAttr = new THREE.BufferAttribute(new Float32Array(this.max * 3), 3);
    this.sizeAttr = new THREE.BufferAttribute(new Float32Array(this.max), 1);
    this.geom.setAttribute("position", this.posAttr);
    this.geom.setAttribute("color", this.colAttr);
    this.geom.setAttribute("aSize", this.sizeAttr);
    const mat = new THREE.ShaderMaterial({
      vertexShader: particleVert,
      fragmentShader: particleFrag,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexColors: true,
    });
    this.mesh = new THREE.Points(this.geom, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.root.add(this.mesh);
    scene.add(this.root);
  }

  setEmitters(list: NozzleEmitter[]): void {
    this.emitters = list;
  }

  burstStaging(world: THREE.Vector3): void {
    this.stagingBursts.push({ pos: world.clone(), life: 0.28 });
  }

  setPadSteam(amount: number): void {
    this.padSteam = amount;
  }

  private spawn(
    kind: number,
    world: THREE.Vector3,
    dir: THREE.Vector3,
    spread: number,
    speed: number,
    life: number,
    size: number,
    rgb: [number, number, number],
  ): void {
    for (let n = 0; n < this.max; n++) {
      const i = (this.cursor + n) % this.max;
      const s = this.slots[i];
      if (s.life > 0) continue;
      this.cursor = (i + 1) % this.max;
      s.life = life;
      s.maxLife = life;
      s.kind = kind;
      s.size = size;
      s.rgb = rgb;
      s.pos.copy(world);
      s.vel.copy(dir).multiplyScalar(speed);
      s.vel.x += (Math.random() - 0.5) * spread;
      s.vel.y += (Math.random() - 0.5) * spread;
      s.vel.z += (Math.random() - 0.5) * spread;
      return;
    }
  }

  update(
    rocketRoot: THREE.Object3D,
    throttleByStage: Map<number, number>,
    altM: number,
    onPad: boolean,
    dt: number,
    focus: THREE.Vector3,
  ): void {
    const air = Math.exp(-Math.max(0, altM) / 8500);
    rocketRoot.getWorldPosition(this.rootWorld);
    this.acc += dt;

    for (const em of this.emitters) {
      const th = throttleByStage.get(em.stage) ?? 0;
      if (em.plume) {
        const mat = em.plume.material as THREE.ShaderMaterial;
        mat.uniforms.uThrottle.value = th;
        mat.uniforms.uTime.value = this.acc;
        em.plume.visible = th > 0.02;
      }
      if (th < 0.03) continue;
      this.tmp.copy(em.local);
      em.parent.localToWorld(this.tmp);
      this.worldDir.set(0, -1, 0);
      rocketRoot.localToWorld(this.worldDir);
      this.worldDir.sub(this.rootWorld).normalize();

      const r = Math.min(1.6, em.radius);
      const nCore = Math.max(1, Math.floor((1 + th * 3) * this.rate));
      for (let n = 0; n < nCore; n++) {
        this.spawn(0, this.tmp, this.worldDir, r * 2.2, 55 + th * 90, 0.18 + Math.random() * 0.1, r * 2.4, [1, 0.92, 0.75]);
        this.spawn(1, this.tmp, this.worldDir, r * 6, 40 + th * 70, 0.4 + Math.random() * 0.2, r * 3.2, em.color);
      }
      if (this.rate > 0.55 && altM < 50_000 && air > 0.08) {
        this.worldPos.copy(this.tmp).addScaledVector(this.worldDir, 8 + th * 10);
        this.spawn(2, this.worldPos, this.worldDir, 14, 18 + th * 22, 1.4 + Math.random(), 5 + r * 2, [0.62, 0.64, 0.68]);
      }
    }

    if (onPad && this.padSteam > 0.04) {
      this.tmp.set(0, 0.4, 0);
      rocketRoot.localToWorld(this.tmp);
      const up = this.worldDir.copy(this.rootWorld).normalize();
      for (let n = 0; n < 3; n++) {
        this.spawn(3, this.tmp, up, 9, 6 + this.padSteam * 10, 1.6, 7, [0.82, 0.85, 0.9]);
      }
    }

    for (const b of this.stagingBursts) {
      b.life -= dt;
      for (let n = 0; n < 10; n++) {
        this.worldDir.set(Math.random() - 0.5, Math.random() * 0.6, Math.random() - 0.5).normalize();
        this.spawn(4, b.pos, this.worldDir, 8, 12, 0.35, 2.2, [1, 0.72, 0.32]);
      }
    }
    this.stagingBursts = this.stagingBursts.filter((b) => b.life > 0);

    for (let i = 0; i < this.max; i++) {
      const s = this.slots[i];
      if (s.life <= 0) {
        this.posAttr.setXYZ(i, 0, -1e6, 0);
        this.sizeAttr.setX(i, 0);
        continue;
      }
      s.life -= dt;
      if (s.kind === 2 || s.kind === 3) {
        s.vel.multiplyScalar(0.985);
      } else {
        s.vel.multiplyScalar(0.96);
      }
      s.pos.addScaledVector(s.vel, dt);
      const t = Math.max(0, s.life / s.maxLife);
      this.posAttr.setXYZ(i, s.pos.x - focus.x, s.pos.y - focus.y, s.pos.z - focus.z);
      const size = s.size * (0.45 + t * 0.9) * (s.kind === 2 || s.kind === 3 ? 1.6 : 1);
      this.sizeAttr.setX(i, s.kind === 2 || s.kind === 3 ? -size : size);
      const fade = s.kind >= 2 ? t * 0.5 : t;
      this.colAttr.setXYZ(i, s.rgb[0] * fade, s.rgb[1] * fade, s.rgb[2] * fade);
    }
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
    this.sizeAttr.needsUpdate = true;
  }

  dispose(): void {
    this.geom.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.root.removeFromParent();
  }
}
