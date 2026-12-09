import fs from "node:fs";
import path from "node:path";

const file = path.resolve("public/models/ares-v.glb");
const buf = fs.readFileSync(file);
const jsonLen = buf.readUInt32LE(12);
const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
const binStart = 20 + jsonLen + 8;
const bv = json.bufferViews[json.images[0].bufferView];
const off = binStart + (bv.byteOffset ?? 0);
const png = buf.subarray(off, off + bv.byteLength);
const out = path.resolve("scripts/ares-atlas.png");
fs.writeFileSync(out, png);
console.log("wrote", out, png.length);
