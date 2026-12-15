# Credits and licences

All models were checked against the licence stated by their source on 2026-12-15.
Both licences allow commercial use and redistribution. Attribution is not required for CC0, but is given anyway.

## 3D models

| Dish | File | Author | Source | Licence | Changes |
|---|---|---|---|---|---|
| Fresh Avocado | `models/avocado.glb` | Microsoft (Khronos glTF Sample Assets) | https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/Avocado | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | Textures resized from 2048 to 1024 px and converted from PNG to JPEG with gltf-transform; 8.1 MB to 0.2 MB |
| Pepperoni Pizza | `models/pizza.glb` | Quaternius | https://poly.pizza/m/XmmG0uImLL | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | None |
| House Cheeseburger | `models/burger.glb` | Quaternius | https://poly.pizza/m/TUnzvFg9ik | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | None |

Models considered and rejected: Khronos "MandarinOrange" and "IridescentDishWithOlives" (CC-BY 4.0, need glTF extensions that AR viewers do not support); "BarramundiFish" (CC0, 12 MB, kept as a possible extra dish).

## Software

- [`<model-viewer>`](https://modelviewer.dev/) 4.4.0 by Google, Apache-2.0 (the package metadata says Apache-2.0 and the file header says BSD-3-Clause; the licence text is in `vendor/MODEL-VIEWER-LICENSE.txt`). Self-hosted as `vendor/model-viewer.min.js`, taken from the npm package `@google/model-viewer@4.4.0` (`dist/model-viewer.min.js`, SHA-256 `18b2e711035aa4705ee281530a55dc2338ff05eed3d70ae16d54105282a75ed5`). The only change is that the trailing `//# sourceMappingURL=` comment was removed, because the `.map` file is not shipped (modified file SHA-256 `47f2e0c4f82db8ca7350462a608a091ceb15147af7e014bbc41b7dd55482dc72`).
- [three.js](https://threejs.org/) 0.183.2, MIT (licence in `vendor/three/LICENSE`). Used only by the experimental camera view (`scan.html`). Self-hosted, unmodified files from the npm package `three@0.183.2`: `vendor/three/three.module.min.js` (SHA-256 `0a61c95f14e0fa015b3083475c73424f360e5f6f5b74c282b50fdbc2f4c228fc`), `vendor/three/three.core.min.js` (`0a9c2f0672c7b8d993ba7639e71919db181ca50c9dff99c78476d3e19057ca9c`), and from `examples/jsm`: `loaders/GLTFLoader.js` (`e4e692923224a10bbc00be04365d6356b5e8c48b2bbd1f22a7fe929591646fb8`), `utils/BufferGeometryUtils.js` (`fda7e946b8e0b5ab39b779206589e7a1079a22eb24efb89d7223e03fdfb1f751`), `utils/SkeletonUtils.js` (`0761b1e003917b215d25dd81439d854b36034b5a57ce84c2cfe3b02428d7b253`).
- [jsQR](https://github.com/cozmo/jsQR) 1.4.0, Apache-2.0 (licence in `vendor/JSQR-LICENSE.txt`). Fallback QR detector for the camera view when the browser has no `BarcodeDetector`. Unmodified `vendor/jsQR.js` from the npm package `jsqr@1.4.0` (SHA-256 `bc40c8a15196236b2314db0856f72ca0b49980cd5413b8c852a7349f5fee0859`). Also used by the dev-only QR generator to verify its output.
- Dev-only tools, not shipped with the site: gltf-transform (MIT), qrcode (MIT), Playwright (Apache-2.0), Lighthouse (Apache-2.0), sharp (Apache-2.0).
