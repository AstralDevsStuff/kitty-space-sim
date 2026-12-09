import fs from "node:fs";
import path from "node:path";

const file = process.argv[2] ?? path.resolve("public/models/ares-v.glb");
const buf = fs.readFileSync(file);
const jsonLen = buf.readUInt32LE(12);
const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
const bin = buf.subarray(20 + jsonLen + 8);

console.log("file", file, "size", buf.length);
console.log("meshes", json.meshes?.length, "materials", json.materials?.length);
console.log("textures", json.textures?.length, "images", json.images?.length);
console.log("extensionsUsed", json.extensionsUsed);
console.log("extensionsRequired", json.extensionsRequired);
console.log("buffers", json.buffers);
console.log("---IMAGES---");
for (const [i, im] of (json.images ?? []).entries()) console.log(i, im);
console.log("---TEXTURES---");
for (const [i, t] of (json.textures ?? []).entries()) console.log(i, t);
console.log("---MATERIALS---");
for (const [i, m] of (json.materials ?? []).entries()) {
  const pbr = m.pbrMetallicRoughness ?? {};
  console.log(
    i,
    m.name,
    "unlit",
    Boolean(m.extensions?.KHR_materials_unlit),
    "alpha",
    m.alphaMode,
    "double",
    m.doubleSided,
    "pbr",
    JSON.stringify(pbr).slice(0, 400),
    "ext",
    Object.keys(m.extensions ?? {}),
  );
}
const attrsSeen = new Set();
const colorAccessors = [];
const uvAccessors = [];
console.log("---PRIMITIVES---");
for (const [mi, mesh] of (json.meshes ?? []).entries()) {
  for (const [pi, prim] of (mesh.primitives ?? []).entries()) {
    const attrs = prim.attributes ?? {};
    for (const k of Object.keys(attrs)) attrsSeen.add(k);
    console.log(
      `mesh${mi} prim${pi} name=${JSON.stringify(mesh.name)} attrs=${Object.keys(attrs).join(",")} mat=${prim.material} mode=${prim.mode}`,
    );
    if (attrs.COLOR_0 != null) colorAccessors.push(attrs.COLOR_0);
    if (attrs.TEXCOORD_0 != null) uvAccessors.push(attrs.TEXCOORD_0);
  }
}
console.log("attr types seen", [...attrsSeen].sort());
console.log("---COLOR_0 accessors---");
for (const idx of [...new Set(colorAccessors)]) console.log(idx, json.accessors[idx]);
console.log("---TEXCOORD_0 accessors sample---");
for (const idx of [...new Set(uvAccessors)].slice(0, 8)) console.log(idx, json.accessors[idx]);

if (json.images?.[0]?.bufferView != null) {
  const bv = json.bufferViews[json.images[0].bufferView];
  const off = bv.byteOffset ?? 0;
  const head = bin.subarray(off, off + 8);
  console.log("image0 mime", json.images[0].mimeType, "len", bv.byteLength, "head", head);
}

function readAccessorStats(accIndex) {
  const acc = json.accessors[accIndex];
  const bv = json.bufferViews[acc.bufferView];
  const componentBytes = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }[acc.componentType];
  const ncomp = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[acc.type];
  const off = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const count = acc.count;
  const stride = bv.byteStride || componentBytes * ncomp;
  let minv = Array(ncomp).fill(Infinity);
  let maxv = Array(ncomp).fill(-Infinity);
  for (let i = 0; i < Math.min(count, 50000); i++) {
    for (let k = 0; k < ncomp; k++) {
      const p = off + i * stride + k * componentBytes;
      let v;
      if (acc.componentType === 5126) v = buf.length && bin.readFloatLE(p);
      else if (acc.componentType === 5121) v = acc.normalized ? bin[p] / 255 : bin[p];
      else if (acc.componentType === 5123) v = acc.normalized ? bin.readUInt16LE(p) / 65535 : bin.readUInt16LE(p);
      else v = 0;
      minv[k] = Math.min(minv[k], v);
      maxv[k] = Math.max(maxv[k], v);
    }
  }
  return { type: acc.type, componentType: acc.componentType, normalized: acc.normalized, count, min: acc.min, max: acc.max, sampledMin: minv, sampledMax: maxv };
}

if (colorAccessors.length) {
  console.log("COLOR_0 stats", readAccessorStats(colorAccessors[0]));
}
if (uvAccessors.length) {
  console.log("UV stats", readAccessorStats(uvAccessors[0]));
}
