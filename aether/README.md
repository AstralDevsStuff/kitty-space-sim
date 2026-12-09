# Kitty Space Simulator

True-scale Earth flight in the browser. You throttle, you steer, you stage — guidance and SAS are optional. The `aether` folder name is unchanged; everything the player sees says **Kitty Space Simulator**.

## Play

```bash
cd aether
npm install
npm run dev
```

Open http://localhost:5180

Default guidance is **Manual**. Press **G** for ascent autopilot or other modes. **T** toggles SAS (off by default).

| Input | Action |
| --- | --- |
| Shift / Ctrl | Throttle up / down |
| Z / X | Full throttle / cutoff |
| Vertical slider (HUD) | Throttle (SFS-style) |
| W S | Pitch |
| A D | Yaw |
| Q E | Roll |
| Space / **STAGE** | Stage |
| F | Jettison fairing |
| G | Cycle guidance |
| T | SAS |
| **Map** button or **M** | 2D orbit map |
| **Close map**, **M**, or **Esc** | Leave the map (Esc then pauses) |
| **L** or **Path** | Optional 3D trajectory (off by default) |
| [ ] or ± Warp | Time warp |
| Esc | Pause |
| H / Music | Help and a music file you own |

On phones: **Steer** stick, throttle slider on the left, **STAGE** on the right, **Map / Warp / SAS** in the top-left. No D-pad.

**Android APK (real install):** `npm run android:apk` — see `ANDROID.md`. Sideload `KittySpace-debug.apk`. Not a home-screen bookmark.

**PWA (iPhone / iPad, no Mac):** App Store IPAs cannot be built from Windows. After `npm run build`, host `dist/` over **HTTPS**, open in Safari → **Share** → **Add to Home Screen**.

**Realism:** mission clock drives day/night at the pad; re-entry heating uses dynamic pressure × speed; hangar missions (**Pad dress rehearsal**, **Kármán hop**, **Orbit attempt**) — dress rehearsal shows convoy and suited figure at the pad.

## Launch sites

Pick a pad in the hangar: Kennedy LC-39A (default for most rockets), Starbase, Vandenberg SLC-4, Baikonur, Mahia (Electron). Sites use real latitude and longitude; low altitude uses local terrain and `public/textures/earth.jpg` on the globe and map.

## Music

Engine and pad sounds are synthesized (Web Audio). **Cosmic Ocean** (Prism / Spaceflight Simulator) is not included and will not be ripped from YouTube. If you own a copy, use **Music** and pick that file.

## Unreal

**Play here** (`npm run dev`) — flight, Earth map, KSC, Starbase, all pads.

**`../kitty-space-unreal`** — Unreal 5.5 showcase: **`LC39A`** default map, pad + all seven imported GLBs (run `Scripts/assemble_rockets.py` after bootstrap for full stacks). **Play** in-editor = walk the pad, not orbit. See `kitty-space-unreal/README.md` for re-import commands.

## Vehicles

Models stay on their original textures. Saturn V (CC BY-ND) and Ares V (Sketchfab Standard) are lit only — materials are not edited. See in-game credits per vehicle.