import json
import struct
import sys
from pathlib import Path

path = Path(sys.argv[1] if len(sys.argv) > 1 else r"C:\Users\astra\Software\aether\public\models\ares-v.glb")
print("file", path, "size", path.stat().st_size)
with path.open("rb") as f:
    magic, version, length = struct.unpack("<4sII", f.read(12))
    json_len, json_type = struct.unpack("<I4s", f.read(8))
    gltf = json.loads(f.read(json_len))
    rest = f.read()

print("magic", magic, "version", version, "length", length, "json_len", json_len)
print("keys", list(gltf.keys()))
print("meshes", len(gltf.get("meshes", [])))
print("materials", len(gltf.get("materials", [])))
print("textures", len(gltf.get("textures", [])))
print("images", len(gltf.get("images", [])))
print("samplers", gltf.get("samplers"))
print("extensionsUsed", gltf.get("extensionsUsed"))
print("extensionsRequired", gltf.get("extensionsRequired"))
print("buffers", gltf.get("buffers"))
print("---IMAGES---")
for i, im in enumerate(gltf.get("images", [])):
    print(i, im)
print("---TEXTURES---")
for i, t in enumerate(gltf.get("textures", [])):
    print(i, t)
print("---MATERIALS---")
for i, m in enumerate(gltf.get("materials", [])):
    pbr = m.get("pbrMetallicRoughness", {})
    print(
        i,
        m.get("name"),
        "unlit",
        "KHR_materials_unlit" in (m.get("extensions") or {}),
        "alpha",
        m.get("alphaMode"),
        "double",
        m.get("doubleSided"),
        "pbr",
        json.dumps(pbr)[:400],
        "ext",
        list((m.get("extensions") or {}).keys()),
    )
print("---PRIMITIVES---")
attrs_seen = set()
color_accessors = []
uv_accessors = []
for mi, mesh in enumerate(gltf.get("meshes", [])):
    for pi, prim in enumerate(mesh.get("primitives", [])):
        attrs = prim.get("attributes", {})
        attrs_seen.update(attrs.keys())
        print(
            f"mesh{mi} prim{pi} name={mesh.get('name')!r} attrs={list(attrs.keys())} mat={prim.get('material')} mode={prim.get('mode')}"
        )
        if "COLOR_0" in attrs:
            color_accessors.append(attrs["COLOR_0"])
        if "TEXCOORD_0" in attrs:
            uv_accessors.append(attrs["TEXCOORD_0"])
print("attr types seen", sorted(attrs_seen))
print("---COLOR_0 accessors---")
for idx in sorted(set(color_accessors)):
    print(idx, gltf["accessors"][idx])
print("---TEXCOORD_0 accessors sample---")
for idx in sorted(set(uv_accessors))[:8]:
    print(idx, gltf["accessors"][idx])

# mime of first image
images = gltf.get("images", [])
if images:
    im = images[0]
    if "bufferView" in im:
        bv = gltf["bufferViews"][im["bufferView"]]
        off = bv.get("byteOffset", 0)
        ln = bv["byteLength"]
        blob = rest[off : off + min(16, ln)]
        print("image0 mime", im.get("mimeType"), "len", ln, "head", blob[:8])
