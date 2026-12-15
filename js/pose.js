// Planar pose from the four corners of a square marker (a QR code).
// No dependencies, so it runs in the browser and in Node tests.
//
// Conventions
//  - Image / screen pixels: x right, y down.
//  - Marker plane: the QR is a square of side 1 centred on the origin. Marker x runs right and
//    marker y runs down, as seen when the QR is upright. Corners are ordered TL, TR, BR, BL.
//  - Camera (OpenCV style): x right, y down, z forward.
//  - Model (three.js style): x right, y up, z toward the viewer. The model stands on the QR with
//    its up axis along the QR normal (toward the camera) and its front facing the bottom edge.
//  - three.js camera: x right, y up, looking down -z (so camera frames differ by diag(1,-1,-1)).

const MARKER = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];

// Solve A x = b by Gaussian elimination with partial pivoting (A is n x n, in place).
function solveLinear(A, b) {
  const n = b.length;
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    if (Math.abs(A[p][i]) < 1e-12) return null;
    [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]];
    for (let r = i + 1; r < n; r++) {
      const f = A[r][i] / A[i][i];
      for (let c = i; c < n; c++) A[r][c] -= f * A[i][c];
      b[r] -= f * b[i];
    }
  }
  const x = new Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i];
    for (let c = i + 1; c < n; c++) s -= A[i][c] * x[c];
    x[i] = s / A[i][i];
  }
  return x;
}

// Homography H (3x3, row-major, h33 = 1) such that dst ~ H * src, from four point pairs.
export function homography(src, dst) {
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i], [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  const h = solveLinear(A, b);
  return h && [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = a => Math.hypot(a[0], a[1], a[2]);
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

// corners: [[x,y] x4] in pixels, ordered TL, TR, BR, BL. cam: { f, cx, cy } (pinhole, square pixels).
// Returns { x, y, z, t } where x, y, z are the marker axes as vectors in the OpenCV camera frame and
// t is the marker centre, in units of the marker side. Returns null if the corners are degenerate.
export function poseFromCorners(corners, cam) {
  const H = homography(MARKER, corners);
  if (!H) return null;
  const { f, cx, cy } = cam;
  // B = K^-1 H
  const col = j => [(H[j] - cx * H[6 + j]) / f, (H[3 + j] - cy * H[6 + j]) / f, H[6 + j]];
  let b1 = col(0), b2 = col(1), b3 = col(2);
  const lambda = 2 / (norm(b1) + norm(b2));
  b1 = scale(b1, lambda); b2 = scale(b2, lambda); b3 = scale(b3, lambda);
  if (b3[2] < 0) { b1 = scale(b1, -1); b2 = scale(b2, -1); b3 = scale(b3, -1); } // marker must be in front
  // Gram-Schmidt: nearest orthonormal frame.
  const x = scale(b1, 1 / norm(b1));
  let y = sub(b2, scale(x, dot(b2, x)));
  y = scale(y, 1 / norm(y));
  const z = cross(x, y);
  if (![...x, ...y, ...z, ...b3].every(Number.isFinite)) return null;
  return { x, y, z, t: b3 };
}

// Column-major 4x4 (for THREE.Matrix4.fromArray) that maps model-local coordinates to the three.js
// camera frame. Model axes in the OpenCV camera frame are columns (marker x, -marker z, marker y).
export function threeMatrix(pose) {
  const F = v => [v[0], -v[1], -v[2]];
  const a = F(pose.x), b = F(scale(pose.z, -1)), c = F(pose.y), t = F(pose.t);
  return [a[0], a[1], a[2], 0, b[0], b[1], b[2], 0, c[0], c[1], c[2], 0, t[0], t[1], t[2], 1];
}

// Test helper: project a point given in the OpenCV camera frame.
export function project(p, cam) {
  return [cam.cx + cam.f * p[0] / p[2], cam.cy + cam.f * p[1] / p[2]];
}

// Smoothing helpers (exponential), kept here so they are testable.
export function lerp(a, b, k) { return a + (b - a) * k; }
