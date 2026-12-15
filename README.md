# QR 3D Menu Demo

A diner scans a QR code on the table with the normal phone camera. A web page opens (no app) showing a 3D model of the dish. They can rotate and zoom it, and one tap places it on the table in AR. This is a small demo for a restaurant-tech proposal.

**Live demo:** https://adrianleon51.github.io/qr-3d-menu-demo/
Try: [avocado, table 3](https://adrianleon51.github.io/qr-3d-menu-demo/?dish=avocado&table=3) · [pizza, table 1](https://adrianleon51.github.io/qr-3d-menu-demo/?dish=pizza&table=1) · [burger, table 6](https://adrianleon51.github.io/qr-3d-menu-demo/?dish=burger&table=6)
Printable QR cards: https://adrianleon51.github.io/qr-3d-menu-demo/print.html

## How it works

- Plain static HTML, CSS and JS. No framework and no build step. Hosted on GitHub Pages.
- 3D and AR use Google's [`<model-viewer>`](https://modelviewer.dev/) 4.4.0, self-hosted in `vendor/` (no CDN).
- URL parameters: `?dish=<id>&table=<n>`. The `dish` id must exist in `dishes.json` (otherwise the default dish is shown) and `table` must be 1 to 99.
- A poster image shows first. The 3D viewer script loads after the poster has painted.
- No analytics, no cookies, no local storage.

## Files

| Path | What |
|---|---|
| `index.html`, `js/app.js` | The page |
| `css/tokens.css`, `css/components.css`, `css/brand.css`, `css/app.css`, `css/scan.css` | Styling (see "Design system" below) |
| `dishes.json` | The menu: id, name, description, `glb`, optional `usdz`, `alt`, `poster` |
| `models/`, `posters/` | 3D models and preview images |
| `vendor/` | Pinned `model-viewer` and its licence |
| `qr/`, `print.html` | Generated QR codes (SVG and PNG) and the printable sheet |
| `scan.html`, `js/scan.js`, `js/pose.js`, `css/scan.css` | Experimental camera view (QR-anchored dish) |
| `tools/` | Dev scripts (Node 20+): QR generator, poster renderer, page tests, camera-view tests, local server |
| `CREDITS.md` | Model sources and licences |

## Run locally

```sh
npm install        # dev tools only; nothing in node_modules is shipped
npm run serve      # http://127.0.0.1:8080/
npm test           # headless Chromium checks (needs: npx playwright install chromium)
```

## Design system

The look follows Material Design 3 (minimal and editorial: warm paper surfaces, an espresso accent, a serif for dish names, hairline dividers, small corner radii; light and dark follow the system setting).

- `css/tokens.css` is **generated** (color roles for light and dark, type scale, shape, motion, state layers). Do not edit it by hand.
- `css/components.css` is a trimmed copy of the base components (buttons, list, divider, type classes, focus and state layers).
- `css/brand.css` holds this project's choices on top (serif typeface, button corner radius). `css/app.css` is the main page layout; `css/scan.css` the camera view.
- Re-theme the colors with one command (it uses a local Claude Code skill, `ui-ux-design`, and installs one Apache-2.0 package into `~/.cache`): `node ~/.claude/skills/ui-ux-design/scripts/make-theme.mjs --seed "#7a6a5d" --variant neutral --out css/tokens.css`, then run `npm run test:ui`, which checks computed contrast for every text element, 48 px hit areas, keyboard focus rings, 200% text size and reduced motion on every page in light and dark.
- Posters are transparent so they work on both themes: `npm run posters` after changing a model or the theme framing.

## Swap a model

1. Put a GLB in `models/` (keep it at or below 3 MB; see below) and check its licence. Add it to `CREDITS.md`.
2. Point the dish's `glb` in `dishes.json` at the new file.
3. Re-render the poster: `npm run posters`.

Optimise a model (resize textures, convert to JPEG) with [gltf-transform](https://gltf-transform.dev/):

```sh
npx gltf-transform resize in.glb tmp.glb --width 1024 --height 1024
npx gltf-transform jpeg tmp.glb out.glb --formats "*" --quality 85
```

Why JPEG textures and no mesh compression: Android Scene Viewer may not read WebP textures or Meshopt-compressed meshes. If you use Draco or Meshopt, test AR on a real Android phone.

## Add a dish

Add an entry to `dishes.json`:

```json
{ "id": "ramen", "name": "Tonkotsu Ramen", "description": "…", "glb": "models/ramen.glb",
  "usdz": null, "poster": "posters/ramen.webp", "alt": "3D model of a bowl of ramen" }
```

The poster file must be named `posters/<id>.webp` (the page preloads it by that name). Then run `npm run posters` and `npm run qr`, and commit.

## Regenerate the QR codes

```sh
npm run qr                                   # uses the live URL above, tables 1 to 6
node tools/make-qr.mjs https://example.com/menu/ 12   # another base URL, 12 tables
```

This writes `qr/<dish>-table-<n>.svg|png` and `print.html`, then decodes every file again (jsQR) and compares it with the expected URL. It exits with an error if any code does not match. Print `print.html` from the browser (Ctrl/Cmd+P).

## Test on a phone

1. Open `print.html` on a computer (or any QR image) and scan a code with the **normal camera app**.
2. The page should open within a few seconds on 4G. Drag to rotate and pinch to zoom.
3. Tap **View on your table**, point at the floor or table, and place the dish.
   - Android: Chrome with Google Play Services for AR (ARCore). It opens Scene Viewer or WebXR.
   - iPhone/iPad: Safari. It opens AR Quick Look.
4. Also try: airplane-mode fallback message, rotate the phone, and "Reduce Motion" in system settings (auto-rotate should stop).

### Debug AR on a phone

Add `&debug=1` to any URL to show a log panel under the viewer (browser AR support, `ar-status` events, viewer warnings). Add `&ar=webxr`, `&ar=scene-viewer` or `&ar=quick-look` to force a single AR mode and see which one works on that device.

## Camera view (experimental)

For phones where the AR button cannot work (no ARCore, no AR Quick Look), `scan.html` offers a fallback that needs no AR support. It opens the camera inside the page, finds the QR code on the table, and draws the dish on top of it with three.js.

- Open it from the "Camera view (experimental)" link in the footer, or directly: `scan.html?dish=pizza&table=2`. `index.html#scan` forwards there too.
- Tap **Start camera** and point it at a table QR code. The dish stands on the QR and follows it. If the QR is a table QR from this project, it also switches to that QR's dish and table.
- How it works: `BarcodeDetector` (Chrome on Android) or the self-hosted jsQR fallback finds the four QR corners, `js/pose.js` turns them into a camera pose (planar homography), and `js/scan.js` draws the model with that pose. Everything runs on the phone. The camera image is not recorded or uploaded.
- Add `&debug=1` for a log panel (detector used, fps, corners, pose). `&detector=jsqr` forces the jsQR fallback.

**Limits (this is marker-based AR, not surface tracking):**
- The dish only exists while the QR is in view. There is no floor or table tracking, and moving the phone away from the QR makes the dish disappear after about 0.7 s.
- The camera's field of view is guessed (focal length = 0.9 x the longer image side). In tests, a wrong guess of 20 to 25 percent gives about 6 degrees of tilt error and about 18 percent error in distance. Scale on screen is correct relative to the QR (the dish is about 1.3 QR widths wide); it is not real-world size.
- 1 px of corner noise gives up to about 3 degrees of tilt jitter. The page smooths this, but expect a slight wobble, more with a small or blurry QR.
- Needs camera permission and HTTPS. Some in-app browsers (Instagram, Facebook, some QR scanner apps) block the camera, so open the link in Chrome or Safari.
- The jsQR fallback is slower (about 8 detections per second, on a downscaled image) and less reliable than `BarcodeDetector` on small codes.
- No occlusion or light estimation: the dish always looks "pasted on".
- Not verified by me on a real phone. Verified: the pose math (`npm run test:pose`) and a headless Chromium run with a fake camera feed of a tilted QR (`npm run fakecam` then `npm run test:scan`), including the rendered footprint matching the detected QR corners.

## Known limits

- **AR needs a supported phone.** Android needs ARCore (most phones since about 2018 with Google Play Services for AR). iOS needs AR Quick Look (iOS 12+ on Safari; other iOS browsers vary). In-app browsers (Instagram, Facebook, some QR scanner apps) often block AR. Desktop browsers show the 3D view and a hint instead of the AR button.
- **iOS USDZ:** `ios-src` is not set, so model-viewer converts the GLB to USDZ in the browser when the diner taps the AR button. This works for simple models like these, but advanced glTF materials may look different in Quick Look. If a dish looks wrong, export a USDZ (for example from Blender) and set `"usdz": "models/<id>.usdz"` in `dishes.json`.
- **Models are stylised.** The free CC0 food models available are hand-painted or low-poly, not photoreal. A real deployment would use photogrammetry scans of the restaurant's own dishes.
- **Size in AR:** `ar-scale="fixed"` keeps real-world size, but the sample models have no true scale. Set the real size when you scale a model for a real menu.
- GitHub Pages caches files for about 10 minutes, so a model swap can take a few minutes to show.
