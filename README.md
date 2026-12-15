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
| `index.html`, `css/style.css`, `js/app.js` | The page |
| `dishes.json` | The menu: id, name, description, `glb`, optional `usdz`, `alt`, `poster` |
| `models/`, `posters/` | 3D models and preview images |
| `vendor/` | Pinned `model-viewer` and its licence |
| `qr/`, `print.html` | Generated QR codes (SVG and PNG) and the printable sheet |
| `tools/` | Dev scripts (Node 20+): QR generator, poster renderer, page tests, local server |
| `CREDITS.md` | Model sources and licences |

## Run locally

```sh
npm install        # dev tools only; nothing in node_modules is shipped
npm run serve      # http://127.0.0.1:8080/
npm test           # headless Chromium checks (needs: npx playwright install chromium)
```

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

## Known limits

- **AR needs a supported phone.** Android needs ARCore (most phones since about 2018 with Google Play Services for AR). iOS needs AR Quick Look (iOS 12+ on Safari; other iOS browsers vary). In-app browsers (Instagram, Facebook, some QR scanner apps) often block AR. Desktop browsers show the 3D view and a hint instead of the AR button.
- **iOS USDZ:** `ios-src` is not set, so model-viewer converts the GLB to USDZ in the browser when the diner taps the AR button. This works for simple models like these, but advanced glTF materials may look different in Quick Look. If a dish looks wrong, export a USDZ (for example from Blender) and set `"usdz": "models/<id>.usdz"` in `dishes.json`.
- **Models are stylised.** The free CC0 food models available are hand-painted or low-poly, not photoreal. A real deployment would use photogrammetry scans of the restaurant's own dishes.
- **Size in AR:** `ar-scale="fixed"` keeps real-world size, but the sample models have no true scale. Set the real size when you scale a model for a real menu.
- GitHub Pages caches files for about 10 minutes, so a model swap can take a few minutes to show.
