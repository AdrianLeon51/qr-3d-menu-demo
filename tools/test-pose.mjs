// Unit tests for js/pose.js. Usage: node tools/test-pose.mjs
import { poseFromCorners, threeMatrix, project } from '../js/pose.js';

let fails = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); if (!ok) fails++; };

const cam = { f: 1000, cx: 540, cy: 960 };
const rotX = a => [[1, 0, 0], [0, Math.cos(a), -Math.sin(a)], [0, Math.sin(a), Math.cos(a)]];
const rotY = a => [[Math.cos(a), 0, Math.sin(a)], [0, 1, 0], [-Math.sin(a), 0, Math.cos(a)]];
const rotZ = a => [[Math.cos(a), -Math.sin(a), 0], [Math.sin(a), Math.cos(a), 0], [0, 0, 1]];
const mul = (A, B) => A.map(r => [0, 1, 2].map(j => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
const apply = (R, v) => R.map(r => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
const deg = r => r * 180 / Math.PI;
const MARKER = [[-0.5, -0.5, 0], [0.5, -0.5, 0], [0.5, 0.5, 0], [-0.5, 0.5, 0]];

function truth(R, t) {
  const corners = MARKER.map(m => { const c = apply(R, m); return project([c[0] + t[0], c[1] + t[1], c[2] + t[2]], cam); });
  return { corners, x: [R[0][0], R[1][0], R[2][0]], y: [R[0][1], R[1][1], R[2][1]], z: [R[0][2], R[1][2], R[2][2]], t };
}
const angleBetween = (a, b) => deg(Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2])))));

const cases = [
  ['front-on, centred', mul(rotX(0), rotZ(0)), [0, 0, 4]],
  ['tilted 40 deg, rotated 25 deg', mul(rotX(0.7), rotZ(0.44)), [0.1, -0.2, 4]],
  ['tilted 60 deg, off-centre, far', mul(rotY(-0.5), rotX(1.05)), [-0.6, 0.4, 7]],
  ['rotated 180 deg in plane (upside-down QR)', rotZ(Math.PI), [0, 0, 3]],
];

for (const [name, R, t] of cases) {
  const g = truth(R, t);
  const p = poseFromCorners(g.corners, cam);
  const ea = Math.max(angleBetween(p.x, g.x), angleBetween(p.y, g.y), angleBetween(p.z, g.z));
  const et = Math.hypot(p.t[0] - t[0], p.t[1] - t[1], p.t[2] - t[2]) / Math.hypot(...t);
  check(`exact corners: ${name}`, ea < 1e-3 && et < 1e-6, `axis error ${ea.toExponential(1)} deg, position error ${et.toExponential(1)}`);

  // The three.js convention: a point on the model's base projects to the matching image corner.
  const M = threeMatrix(p);
  const local = [[-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5, 0, 0.5], [-0.5, 0, 0.5]]; // model x, y(up)=0, z
  const px = local.map(([x, y, z]) => {
    const X = M[0] * x + M[4] * y + M[8] * z + M[12], Y = M[1] * x + M[5] * y + M[9] * z + M[13], Z = M[2] * x + M[6] * y + M[10] * z + M[14];
    return [cam.cx + cam.f * X / -Z, cam.cy - cam.f * Y / -Z];
  });
  const e = Math.max(...px.map((q, i) => Math.hypot(q[0] - g.corners[i][0], q[1] - g.corners[i][1])));
  check(`three.js matrix maps model base to the QR corners: ${name}`, e < 1e-6, `max pixel error ${e.toExponential(1)}`);

  // Model up (+y) must point toward the camera: in the three camera frame, toward +z.
  check(`model up points toward the camera: ${name}`, M[6] > 0, `up.z = ${M[6].toFixed(3)}`);
}

// Noise: +-1 px of corner jitter on a typical tilted view should keep the error small.
{
  const g = truth(mul(rotX(0.7), rotZ(0.44)), [0.1, -0.2, 4]);
  let worstA = 0, worstT = 0; let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 * 2 - 1; };
  for (let i = 0; i < 200; i++) {
    const noisy = g.corners.map(([u, v]) => [u + rnd(), v + rnd()]);
    const p = poseFromCorners(noisy, cam);
    worstA = Math.max(worstA, angleBetween(p.z, g.z));
    worstT = Math.max(worstT, Math.hypot(p.t[0] - g.t[0], p.t[1] - g.t[1], p.t[2] - g.t[2]) / Math.hypot(...g.t));
  }
  // QR is about 250 px wide here, so 1 px is about 0.4 percent of its size.
  check('1 px corner noise: tilt error under 4 deg, position error under 5 percent', worstA < 4 && worstT < 0.05, `worst tilt ${worstA.toFixed(2)} deg, worst position ${(worstT * 100).toFixed(2)} percent`);
}

// Wrong focal length guess: how wrong does the pose get? (informational, documents the limit)
{
  const g = truth(mul(rotX(0.7), rotZ(0.44)), [0.1, -0.2, 4]);
  for (const k of [0.8, 1.25]) {
    const p = poseFromCorners(g.corners, { ...cam, f: cam.f * k });
    console.log(`INFO  focal length guess x${k}: tilt error ${angleBetween(p.z, g.z).toFixed(1)} deg, distance error ${((p.t[2] / g.t[2] - 1) * 100).toFixed(0)} percent`);
  }
}

check('degenerate corners return null', poseFromCorners([[0, 0], [0, 0], [0, 0], [0, 0]], cam) === null);
console.log(fails ? `\n${fails} check(s) failed` : '\nall checks passed');
process.exit(fails ? 1 : 0);
