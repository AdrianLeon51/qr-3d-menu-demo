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
- Dev-only tools, not shipped with the site: gltf-transform (MIT), qrcode (MIT), jsQR (Apache-2.0), Playwright (Apache-2.0), Lighthouse (Apache-2.0), sharp (Apache-2.0).
