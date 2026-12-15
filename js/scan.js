// Experimental camera view: live camera + QR detection + the dish drawn on top of the QR code.
// Marker-based AR with an approximate planar pose (see js/pose.js). Everything runs on the device.
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/three/loaders/GLTFLoader.js';
import { poseFromCorners, threeMatrix } from './pose.js';

const APP_VERSION = 'scan-4';
const FOCAL_FACTOR = 0.9;   // guessed focal length = 0.9 x the longer video side (about a 58 degree field of view)
const LOST_MS = 700;        // hide the dish this long after the QR was last seen
const MODEL_WIDTH = 1.3;    // dish width in QR-code sides
const MODEL_MAX_HEIGHT = 1.2;
const SMOOTH_TAU = 0.06;    // seconds; lower = snappier, higher = steadier

const params = new URLSearchParams(location.search);
const $ = id => document.getElementById(id);
const video = $('cam'), canvas = $('gl');

// ---------- small helpers ----------
const debugBox = $('debug');
const debugLines = new Map();
function dbg(key, value) {
  if (!params.has('debug')) return;
  debugBox.hidden = false;
  debugLines.set(key, value);
  debugBox.textContent = [...debugLines].map(([k, v]) => k + ': ' + v).join('\n');
}
function parseTable(raw) {
  if (!/^\d{1,2}$/.test(raw || '')) return null;
  const n = parseInt(raw, 10);
  return n >= 1 && n <= 99 ? n : null;
}
function say(text) { $('status').textContent = text; $('status').hidden = false; }
function startMessage(text) { const m = $('start-msg'); m.textContent = text; m.hidden = false; }
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src; s.onload = resolve; s.onerror = () => reject(new Error('could not load ' + src));
    document.head.appendChild(s);
  });
}
window.addEventListener('error', e => dbg('window error', e.message));
window.addEventListener('unhandledrejection', e => dbg('unhandled rejection', (e.reason && e.reason.message) || e.reason));
dbg('version', APP_VERSION);
dbg('UA', navigator.userAgent);

// ---------- dish data ----------
let dishes = [], current = null, table = parseTable(params.get('table'));

function setLabel() {
  const l = $('label');
  // Show nothing until the dish is known (dishes.json still loading), so there is no half-filled label.
  l.textContent = current ? current.name + (table ? ' \u00b7 Table ' + table : '') : '';
  l.hidden = !current;
  const q = new URLSearchParams();
  if (current) q.set('dish', current.id);
  else if (params.get('dish')) q.set('dish', params.get('dish'));
  if (table) q.set('table', String(table));
  if (params.has('debug')) q.set('debug', '1');
  $('back').href = 'index.html' + (q.toString() ? '?' + q : '');
}

// ---------- three.js scene ----------
let renderer, scene, camera, anchor, content, holder = null, loadingDish = false;
const ONE = new THREE.Vector3(1, 1, 1);
const tgtPos = new THREE.Vector3(), curPos = new THREE.Vector3();
const tgtQuat = new THREE.Quaternion(), curQuat = new THREE.Quaternion();
const tmpScale = new THREE.Vector3(), tmpMat = new THREE.Matrix4();
let hasPose = false, snap = true, appear = 0, lastSeen = -1e9, lastCorners = null;
let W = innerWidth, H = innerHeight, camInfo = null;

function blobShadowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), grad = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0,0,0,0.5)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function initThree() {
  renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(60, W / H, 0.05, 200);
  anchor = new THREE.Group();
  anchor.matrixAutoUpdate = false; anchor.visible = false;
  scene.add(anchor);
  content = new THREE.Group();
  anchor.add(content);
  anchor.add(new THREE.HemisphereLight(0xffffff, 0x8a8f85, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(0.8, 2, 1.2); // above the table, slightly to the front-right, in QR space
  anchor.add(sun);
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 1.9),
    new THREE.MeshBasicMaterial({ map: blobShadowTexture(), transparent: true, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.002; shadow.renderOrder = -1;
  content.add(shadow);
}

function updateCamera() {
  W = innerWidth; H = innerHeight;
  renderer.setSize(W, H, false);
  const vw = video.videoWidth, vh = video.videoHeight;
  if (!vw || !vh) return;
  const s = Math.max(W / vw, H / vh); // video uses object-fit: cover
  const f = FOCAL_FACTOR * Math.max(vw, vh) * s;
  camInfo = { vw, vh, s, f, cx: W / 2, cy: H / 2 };
  camera.fov = 2 * Math.atan(H / 2 / f) * 180 / Math.PI;
  camera.aspect = W / H;
  camera.updateProjectionMatrix();
  dbg('video', vw + 'x' + vh + ', screen ' + W + 'x' + H + ', f=' + f.toFixed(0) + 'px, fov=' + camera.fov.toFixed(1) + 'deg');
}

function disposeHolder() {
  if (!holder) return;
  holder.traverse(o => {
    if (o.geometry) o.geometry.dispose();
    const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    mats.forEach(m => { Object.values(m).forEach(v => v && v.isTexture && v.dispose()); m.dispose(); });
  });
  content.remove(holder); holder = null;
}

async function loadDish(d) {
  loadingDish = true;
  try {
    const gltf = await new GLTFLoader().loadAsync(d.glb);
    const obj = gltf.scene;
    let box = new THREE.Box3().setFromObject(obj), size = box.getSize(new THREE.Vector3());
    let k = MODEL_WIDTH / Math.max(size.x, size.z, 1e-6);
    if (size.y * k > MODEL_MAX_HEIGHT) k = MODEL_MAX_HEIGHT / size.y;
    obj.scale.setScalar(k);
    box = new THREE.Box3().setFromObject(obj);
    obj.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
    disposeHolder();
    holder = new THREE.Group(); holder.add(obj); content.add(holder);
    current = d; setLabel();
    dbg('dish', d.id + ' (' + size.x.toFixed(2) + 'x' + size.y.toFixed(2) + 'x' + size.z.toFixed(2) + ' native, scale ' + k.toFixed(3) + ')');
  } finally { loadingDish = false; }
}

// ---------- QR detection ----------
async function makeDetector() {
  const forceJs = (params.get('detector') || '').toLowerCase() === 'jsqr';
  if (!forceJs && 'BarcodeDetector' in window) {
    try {
      const formats = await window.BarcodeDetector.getSupportedFormats();
      if (formats.includes('qr_code')) {
        const d = new window.BarcodeDetector({ formats: ['qr_code'] });
        return {
          kind: 'BarcodeDetector', interval: 66,
          async detect(v) {
            const r = await d.detect(v);
            return r.length ? { text: r[0].rawValue, corners: r[0].cornerPoints.map(p => [p.x, p.y]) } : null;
          }
        };
      }
    } catch (e) { dbg('BarcodeDetector', 'unusable: ' + e.message); }
  }
  await loadScript('vendor/jsQR.js');
  const cv = document.createElement('canvas'), ctx = cv.getContext('2d', { willReadFrequently: true });
  return {
    kind: 'jsQR', interval: 120,
    async detect(v) {
      const k = Math.min(1, 640 / v.videoWidth);
      cv.width = Math.round(v.videoWidth * k); cv.height = Math.round(v.videoHeight * k);
      ctx.drawImage(v, 0, 0, cv.width, cv.height);
      const img = ctx.getImageData(0, 0, cv.width, cv.height);
      const q = window.jsQR(img.data, cv.width, cv.height, { inversionAttempts: 'dontInvert' });
      if (!q) return null;
      const L = q.location;
      return { text: q.data, corners: [L.topLeftCorner, L.topRightCorner, L.bottomRightCorner, L.bottomLeftCorner].map(p => [p.x / k, p.y / k]) };
    }
  };
}

function quadArea(c) {
  let a = 0;
  for (let i = 0; i < 4; i++) { const p = c[i], q = c[(i + 1) % 4]; a += p[0] * q[1] - q[0] * p[1]; }
  return Math.abs(a) / 2;
}

let wasSeen = false, detections = 0;
function onDetection(res, now) {
  if (!res || !camInfo) return;
  const { vw, vh, s, f, cx, cy } = camInfo;
  const corners = res.corners.map(([x, y]) => [(x - vw / 2) * s + cx, (y - vh / 2) * s + cy]);
  if (quadArea(corners) < 600) return; // too small or degenerate to be a stable marker
  const pose = poseFromCorners(corners, { f, cx, cy });
  if (!pose) return;
  tmpMat.fromArray(threeMatrix(pose)).decompose(tgtPos, tgtQuat, tmpScale);
  if (!hasPose || now - lastSeen > 1500) snap = true;
  hasPose = true; lastSeen = now; detections++; lastCorners = corners;
  dbg('last QR', JSON.stringify(res.text).slice(0, 80) + ' corners ' + corners.map(c => c.map(Math.round).join(',')).join(' | '));
  dbg('pose', 'pos(QR sides) ' + tgtPos.toArray().map(v => v.toFixed(2)).join(', '));
  // A table QR carries ?dish=<id>&table=<n>: follow it.
  try {
    const u = new URL(res.text), id = u.searchParams.get('dish'), t = parseTable(u.searchParams.get('table'));
    const d = id && dishes.find(x => x.id === id);
    if (t && t !== table) { table = t; setLabel(); }
    if (d && current && d.id !== current.id && !loadingDish) loadDish(d).catch(e => dbg('load error', e.message));
  } catch (e) { /* not a URL: still usable as a marker */ }
}

// ---------- camera ----------
let stream = null, wantCamera = false;
async function openCamera() {
  stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false
  });
  video.srcObject = stream;
  await video.play();
  if (!video.videoWidth) await new Promise(r => video.addEventListener('loadedmetadata', r, { once: true }));
}
function closeCamera() {
  if (stream) stream.getTracks().forEach(t => t.stop());
  stream = null; video.srcObject = null;
}
document.addEventListener('visibilitychange', async () => {
  if (!wantCamera) return;
  if (document.hidden) closeCamera();
  else { try { await openCamera(); updateCamera(); } catch (e) { say('Camera stopped. Reload the page to start it again.'); } }
});
window.addEventListener('pagehide', closeCamera);

function cameraErrorText(e) {
  switch (e && e.name) {
    case 'NotAllowedError': case 'SecurityError': return 'Camera permission was denied. Allow camera access for this site in your browser settings, or go back to the 3D view.';
    case 'NotFoundError': case 'OverconstrainedError': return 'No camera was found on this device.';
    case 'TimeoutError': return 'The camera is taking too long to start. Check that no other app is using it, then try again.';
    case 'NotReadableError': case 'AbortError': return 'The camera is in use by another app. Close it and try again.';
    default: return 'The camera could not be started (' + ((e && e.name) || 'unknown error') + ').';
  }
}

// ---------- main loop ----------
let detector = null, busy = false, lastDetect = 0, lastFrame = performance.now(), frames = 0, fpsT = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - lastFrame) / 1000, 0.1); lastFrame = now;
  if (detector && !busy && video.readyState >= 2 && now - lastDetect >= detector.interval) {
    busy = true; lastDetect = now;
    const t0 = performance.now();
    detector.detect(video).then(r => { dbg('detect ms', (performance.now() - t0).toFixed(0)); onDetection(r, performance.now()); }).catch(e => dbg('detect error', e.message)).finally(() => { busy = false; });
  }
  const seen = hasPose && now - lastSeen < LOST_MS;
  if (seen !== wasSeen) { wasSeen = seen; say(seen ? 'Dish placed on the QR code. Move the phone slowly.' : 'QR code lost. Point the camera back at it.'); }
  if (hasPose && holder) {
    const k = 1 - Math.exp(-dt / SMOOTH_TAU);
    if (snap) { curPos.copy(tgtPos); curQuat.copy(tgtQuat); snap = false; }
    else { curPos.lerp(tgtPos, k); curQuat.slerp(tgtQuat, k); }
    anchor.matrix.compose(curPos, curQuat, ONE);
    anchor.matrixWorldNeedsUpdate = true;
  }
  appear += ((seen ? 1 : 0) - appear) * (1 - Math.exp(-dt / 0.08));
  content.scale.setScalar(Math.max(appear, 1e-4));
  anchor.visible = hasPose && !!holder && appear > 0.02;
  renderer.render(scene, camera);
  frames++;
  if (now - fpsT > 1000) { dbg('fps', frames + ' (detector: ' + (detector ? detector.kind : 'none') + ', detections: ' + detections + ')'); frames = 0; fpsT = now; }
}

// ---------- start ----------
async function begin() {
  const btn = $('start-btn');
  btn.disabled = true;
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw Object.assign(new Error('no getUserMedia'), { name: 'NotSupported' });
    wantCamera = true;
    startMessage('Starting the camera\u2026 If your browser asks, choose Allow.');
    const timeout = new Promise((_, reject) => setTimeout(() => reject(Object.assign(new Error('camera start timed out'), { name: 'TimeoutError' })), 12000));
    await Promise.race([openCamera(), timeout]);
  } catch (e) {
    wantCamera = false; btn.disabled = false; closeCamera();
    startMessage(e.name === 'NotSupported' ? 'This browser cannot open the camera from a web page. Try Chrome or Safari, or go back to the 3D view.' : cameraErrorText(e));
    dbg('camera error', e.name + ': ' + e.message);
    return;
  }
  $('start').hidden = true; $('start-msg').hidden = true;
  say('Point the camera at the QR code on your table.');
  updateCamera();
  addEventListener('resize', updateCamera);
  video.addEventListener('resize', updateCamera);
  try { detector = await makeDetector(); dbg('detector', detector.kind); }
  catch (e) { say('QR detection could not be loaded. Go back and try again.'); dbg('detector error', e.message); }
  requestAnimationFrame(frame);
}

async function init() {
  setLabel();
  let data;
  try {
    const r = await fetch('dishes.json');
    if (!r.ok) throw new Error('dishes.json ' + r.status);
    data = await r.json();
  } catch (e) { startMessage('The menu could not be loaded. Please try again.'); $('start-btn').disabled = true; return; }
  dishes = data.dishes;
  const d = dishes.find(x => x.id === params.get('dish')) || dishes.find(x => x.id === data.default) || dishes[0];
  current = d; setLabel(); document.title = d.name + ' | Camera view (experimental)';

  let gl = false;
  try { const c = document.createElement('canvas'); gl = !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { /* none */ }
  if (!gl) { startMessage('Your browser cannot draw 3D graphics (WebGL is unavailable), so the camera view cannot work. Use the 3D view instead.'); $('start-btn').disabled = true; return; }

  initThree();
  loadDish(d).catch(e => { startMessage('The 3D model could not be loaded.'); dbg('load error', e.message); });
  $('start-btn').addEventListener('click', begin);
  $('start-btn').disabled = false; // enabled only once the page is ready, so an early tap is never lost
  // Read-only snapshot used by tools/test-scan.mjs.
  window.__scanState = () => {
    const proj = p => { const v = new THREE.Vector3(p[0], p[1], p[2]).applyMatrix4(anchor.matrixWorld).project(camera); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H]; };
    const base = [[-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5, 0, 0.5], [-0.5, 0, 0.5]];
    return { version: APP_VERSION, detector: detector && detector.kind, detections, hasPose, seen: wasSeen, appear, dish: current && current.id, table, visible: anchor.visible, corners: lastCorners, footprint: hasPose ? base.map(proj) : null };
  };
}
init();
