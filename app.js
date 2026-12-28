import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// =========================================================
// DOM References
// =========================================================
const container = document.getElementById('sceneContainer');
const popupLayer = document.getElementById('popupLayer');
const scoreValueEl = document.getElementById('scoreValue');
const comboValueEl = document.getElementById('comboValue');
const soakedValueEl = document.getElementById('soakedValue');
const megaBannerEl = document.getElementById('megaBanner');
const bucketStripEl = document.getElementById('bucketStrip');
const pauseBtn = document.getElementById('pauseBtn');
const soundBtn = document.getElementById('soundBtn');
const camButtons = Array.from(document.querySelectorAll('[data-cam]'));

const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// =========================================================
// Procedural Web Audio Engine
// =========================================================
class SoundEngine {
  constructor() {
    this.enabled = false;
    this.ctx = null;
  }

  toggle() {
    this.enabled = !this.enabled;
    if (this.enabled) this.ensureContext();
    return this.enabled;
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  playBell() {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    [880, 1320, 1760].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.08 / (i + 1), now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.55);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.56);
    });
  }

  playSplash(isHuge = false) {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx) return;
    const duration = isHuge ? 1.5 : 0.45;
    const bufferSize = Math.floor(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(isHuge ? 520 : 1100, this.ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(isHuge ? 170 : 380, this.ctx.currentTime + duration);
    filter.Q.value = isHuge ? 0.7 : 1.1;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, this.ctx.currentTime);
    gain.gain.linearRampToValueAtTime(isHuge ? 0.28 : 0.12, this.ctx.currentTime + (isHuge ? 0.08 : 0.03));
    gain.gain.exponentialRampToValueAtTime(0.0008, this.ctx.currentTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start();
  }

  playScore(combo = 1) {
    if (!this.enabled) return;
    this.ensureContext();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const base = 440 + Math.min(combo, 8) * 55;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.35, now + 0.14);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.19);
  }
}

const sound = new SoundEngine();

// =========================================================
// Three.js Scene, Camera & Renderer
// =========================================================
const scene = new THREE.Scene();
scene.background = new THREE.Color('#66d6ff');
scene.fog = new THREE.Fog('#9ee8ff', 42, 115);

const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.1, 200);
const cameraPresets = {
  front: { pos: new THREE.Vector3(0, 12.8, 29.5), target: new THREE.Vector3(0, 6.2, 0) },
  aerial: { pos: new THREE.Vector3(18, 27, 25), target: new THREE.Vector3(0, 3.8, 0) },
  close: { pos: new THREE.Vector3(7.5, 11.8, 16.5), target: new THREE.Vector3(0, 7.6, 0) }
};
camera.position.copy(cameraPresets.front.pos);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
container.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.target.copy(cameraPresets.front.target);
controls.minDistance = 9;
controls.maxDistance = 58;
controls.maxPolarAngle = Math.PI * 0.485;
controls.update();

let camTransition = null;
function setCameraPreset(name) {
  const preset = cameraPresets[name];
  if (!preset) return;
  camButtons.forEach((btn) => btn.classList.toggle('active', btn.dataset.cam === name));
  camTransition = {
    startPos: camera.position.clone(),
    endPos: preset.pos.clone(),
    startTarget: controls.target.clone(),
    endTarget: preset.target.clone(),
    t: 0
  };
}

camButtons.forEach((btn) => {
  btn.addEventListener('click', () => setCameraPreset(btn.dataset.cam));
});

// Lighting
const hemiLight = new THREE.HemisphereLight('#e0f7ff', '#38b2ac', 0.9);
hemiLight.position.set(0, 40, 0);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight('#fff8dc', 1.65);
sunLight.position.set(18, 32, 20);
sunLight.castShadow = true;
sunLight.shadow.mapSize.width = 2048;
sunLight.shadow.mapSize.height = 2048;
sunLight.shadow.camera.near = 4;
sunLight.shadow.camera.far = 90;
const d = 24;
sunLight.shadow.camera.left = -d;
sunLight.shadow.camera.right = d;
sunLight.shadow.camera.top = d;
sunLight.shadow.camera.bottom = -d;
sunLight.shadow.bias = -0.0005;
scene.add(sunLight);

const rimLight = new THREE.DirectionalLight('#7dd3fc', 0.55);
rimLight.position.set(-20, 14, -18);
scene.add(rimLight);

// =========================================================
// Game State
// =========================================================
let score = 0;
let combo = 1;
let comboTimer = 0;
let totalSoaked = 0;
let paused = false;
let time = 0;
let hoveredBucketId = null;

function addScore(points, worldPos, isHuge = false, customLabel = null) {
  score += points;
  scoreValueEl.textContent = score.toLocaleString();
  comboValueEl.textContent = `x${combo}`;

  const proj = worldPos.clone().project(camera);
  if (proj.z >= -1 && proj.z <= 1) {
    const x = (proj.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-proj.y * 0.5 + 0.5) * window.innerHeight;
    const el = document.createElement('div');
    el.className = `score-popup${isHuge ? ' is-huge' : ''}`;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.textContent = customLabel || `+${points}`;
    popupLayer.appendChild(el);
    setTimeout(() => el.remove(), 1080);
  }
}

// =========================================================
// Water Park Environment (Pool, Decks, Slides, Palms, Clouds)
// =========================================================
const POOL_Y = 0;

// Outer tropical ground
const groundMat = new THREE.MeshStandardMaterial({ color: '#86efac', roughness: 0.92 });
const ground = new THREE.Mesh(new THREE.CylinderGeometry(75, 75, 0.8, 48), groundMat);
ground.position.y = -1.25;
ground.receiveShadow = true;
scene.add(ground);

// Pool basin floor (deep cyan tiles)
const poolFloorMat = new THREE.MeshStandardMaterial({ color: '#0369a1', roughness: 0.55 });
const poolFloor = new THREE.Mesh(new THREE.BoxGeometry(31, 0.4, 24), poolFloorMat);
poolFloor.position.set(0, -0.85, 1.5);
poolFloor.receiveShadow = true;
scene.add(poolFloor);

// Pool coping border walls
const copingMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.5 });
const borderConfigs = [
  { size: [33.4, 0.9, 1.6], pos: [0, -0.25, -10.8] },
  { size: [33.4, 0.9, 1.6], pos: [0, -0.25, 13.8] },
  { size: [1.6, 0.9, 26.2], pos: [-15.9, -0.25, 1.5] },
  { size: [1.6, 0.9, 26.2], pos: [15.9, -0.25, 1.5] }
];
borderConfigs.forEach(({ size, pos }) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(...size), copingMat);
  m.position.set(...pos);
  m.castShadow = true;
  m.receiveShadow = true;
  scene.add(m);
});

// Animated 3D Wave Pool Surface
const POOL_W = 30.8;
const POOL_D = 23.6;
const POOL_SEG_X = 48;
const POOL_SEG_Z = 40;
const waterGeo = new THREE.PlaneGeometry(POOL_W, POOL_D, POOL_SEG_X, POOL_SEG_Z);
waterGeo.rotateX(-Math.PI / 2);
const waterBaseY = new Float32Array(waterGeo.attributes.position.count);
const waterMat = new THREE.MeshStandardMaterial({
  color: '#06b6d4',
  emissive: '#0284c7',
  emissiveIntensity: 0.14,
  roughness: 0.12,
  metalness: 0.18,
  transparent: true,
  opacity: 0.82
});
const poolWater = new THREE.Mesh(waterGeo, waterMat);
poolWater.position.set(0, POOL_Y, 1.5);
poolWater.receiveShadow = true;
scene.add(poolWater);

const waveImpulses = [];
function addPoolRipple(x, z, strength = 0.55) {
  waveImpulses.push({ x, z, t: 0, strength, maxLife: 2.2 });
  if (waveImpulses.length > 18) waveImpulses.shift();
}

// Palm Trees & Beach Umbrellas
function createPalmTree(x, z, scale = 1, lean = 0.15) {
  const g = new THREE.Group();
  g.position.set(x, 0.15, z);

  const trunkMat = new THREE.MeshStandardMaterial({ color: '#a16207', roughness: 0.88 });
  for (let i = 0; i < 6; i++) {
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.28 - i * 0.025, 0.34 - i * 0.025, 1.3, 8), trunkMat);
    seg.position.set(Math.sin(i * 0.25) * lean * 2.2, 0.65 + i * 1.15, 0);
    seg.rotation.z = -lean * 0.4;
    seg.castShadow = true;
    g.add(seg);
  }

  const crown = new THREE.Group();
  crown.position.set(Math.sin(1.25) * lean * 2.2, 7.2, 0);
  const leafMat = new THREE.MeshStandardMaterial({ color: '#16a34a', roughness: 0.72, side: THREE.DoubleSide });
  for (let i = 0; i < 7; i++) {
    const ang = (i / 7) * Math.PI * 2;
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.65, 3.8, 4), leafMat);
    leaf.scale.set(1, 1, 0.22);
    leaf.rotation.z = Math.PI * 0.38;
    const pivot = new THREE.Group();
    pivot.rotation.y = ang;
    leaf.position.set(1.6, 0.1, 0);
    leaf.castShadow = true;
    pivot.add(leaf);
    crown.add(pivot);
  }
  g.add(crown);
  g.scale.setScalar(scale);
  scene.add(g);
}

createPalmTree(-17.8, -7.5, 1.15, 0.18);
createPalmTree(18.0, -7.0, 1.08, -0.18);
createPalmTree(-18.2, 6.2, 0.92, 0.12);
createPalmTree(18.4, 7.5, 0.98, -0.14);

function createUmbrella(x, z, color) {
  const g = new THREE.Group();
  g.position.set(x, 0.2, z);
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.08, 3.0, 8),
    new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.3, roughness: 0.4 })
  );
  pole.position.y = 1.5;
  pole.castShadow = true;
  g.add(pole);

  const canopy = new THREE.Mesh(
    new THREE.ConeGeometry(2.1, 0.9, 8),
    new THREE.MeshStandardMaterial({ color, roughness: 0.6 })
  );
  canopy.position.y = 3.1;
  canopy.castShadow = true;
  g.add(canopy);
  scene.add(g);
}

createUmbrella(-18.5, -1.0, '#ff595e');
createUmbrella(18.5, 0.5, '#facc15');
createUmbrella(-13.5, -12.8, '#06b6d4');
createUmbrella(13.5, -12.8, '#fb923c');

// Fluffy 3D Clouds
const clouds = [];
const cloudMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, emissive: '#e0f2fe', emissiveIntensity: 0.22 });
for (let i = 0; i < 6; i++) {
  const cg = new THREE.Group();
  const puffs = [
    [0, 0, 0, 1.9],
    [-1.7, -0.3, 0.2, 1.35],
    [1.8, -0.25, -0.1, 1.45],
    [0.6, 0.55, 0.3, 1.25]
  ];
  puffs.forEach(([px, py, pz, r]) => {
    const p = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), cloudMat);
    p.position.set(px, py, pz);
    cg.add(p);
  });
  cg.position.set(-28 + i * 11.5, 22 + (i % 3) * 3.2, -26 - (i % 2) * 8);
  cg.userData = { speed: 0.55 + (i % 3) * 0.22 };
  scene.add(cg);
  clouds.push(cg);
}

// =========================================================
// 3D Splash Tower, Slides, Supply Pipes & Target Rings
// =========================================================
const towerGroup = new THREE.Group();
scene.add(towerGroup);

const pillarMat = new THREE.MeshStandardMaterial({ color: '#0d9488', roughness: 0.38, metalness: 0.28 });
const deckMat = new THREE.MeshStandardMaterial({ color: '#fb923c', roughness: 0.52 });
const railMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35, metalness: 0.2 });
const trussMat = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.35, metalness: 0.35 });
const pipeMat = new THREE.MeshStandardMaterial({ color: '#0369a1', roughness: 0.32, metalness: 0.4 });
const nozzleMat = new THREE.MeshStandardMaterial({ color: '#fbbf24', roughness: 0.28, metalness: 0.5 });

// Main vertical pillars
const pillarPositions = [
  [-7.2, -2.5, 8.6],
  [-3.2, -2.5, 11.2],
  [3.2, -2.5, 11.2],
  [7.2, -2.5, 8.6]
];
pillarPositions.forEach(([x, z, h]) => {
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, h + 1.0, 14), pillarMat);
  pillar.position.set(x, (h - 1.0) / 2, z);
  pillar.castShadow = true;
  pillar.receiveShadow = true;
  towerGroup.add(pillar);
});

// Splash decks (left, right, and center deflector under Huge Bucket)
function addDeck(x, y, z, w, d, withRail = true) {
  const deck = new THREE.Mesh(new THREE.BoxGeometry(w, 0.45, d), deckMat);
  deck.position.set(x, y, z);
  deck.castShadow = true;
  deck.receiveShadow = true;
  towerGroup.add(deck);

  if (withRail) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.14, 0.14), railMat);
    rail.position.set(x, y + 1.05, z + d / 2 - 0.12);
    towerGroup.add(rail);
    for (let rx = -w / 2 + 0.35; rx <= w / 2 - 0.35; rx += 1.2) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.05, 0.12), railMat);
      post.position.set(x + rx, y + 0.52, z + d / 2 - 0.12);
      towerGroup.add(post);
    }
  }
}

addDeck(-5.4, 3.2, -2.5, 4.6, 3.2, true);
addDeck(5.4, 3.2, -2.5, 4.6, 3.2, true);
addDeck(0, 6.2, -1.6, 6.4, 3.6, false);

// Heavy crimson A-frame trusses supporting Huge Bucket #5
function addStrut(p1, p2, radius = 0.24, mat = trussMat) {
  const dir = new THREE.Vector3().subVectors(p2, p1);
  const len = dir.length();
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 12), mat);
  mesh.position.copy(p1).add(p2).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = true;
  towerGroup.add(mesh);
}

addStrut(new THREE.Vector3(-3.2, 6.2, -2.5), new THREE.Vector3(-2.65, 11.9, 0));
addStrut(new THREE.Vector3(3.2, 6.2, -2.5), new THREE.Vector3(2.65, 11.9, 0));
addStrut(new THREE.Vector3(-3.2, 6.2, -0.5), new THREE.Vector3(-2.65, 11.9, 0));
addStrut(new THREE.Vector3(3.2, 6.2, -0.5), new THREE.Vector3(2.65, 11.9, 0));
// Huge bucket horizontal steel axle
addStrut(new THREE.Vector3(-3.1, 11.9, 0), new THREE.Vector3(3.1, 11.9, 0), 0.22, new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.7, roughness: 0.3 }));

// Main water riser pipe behind the center
addStrut(new THREE.Vector3(0, -0.8, -3.3), new THREE.Vector3(0, 15.2, -3.3), 0.26, pipeMat);
addStrut(new THREE.Vector3(0, 15.2, -3.3), new THREE.Vector3(0, 15.2, 0), 0.24, pipeMat);
addStrut(new THREE.Vector3(0, 15.2, 0), new THREE.Vector3(0, 14.3, 0), 0.24, pipeMat);
const hugeNozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.35, 0.45, 14), nozzleMat);
hugeNozzle.position.set(0, 14.25, 0);
towerGroup.add(hugeNozzle);

// Two curved 3D Water Slides
function addSlide(points, color) {
  const curve = new THREE.CatmullRomCurve3(points);
  const tube = new THREE.Mesh(
    new THREE.TubeGeometry(curve, 30, 0.72, 12, false),
    new THREE.MeshStandardMaterial({ color, roughness: 0.25, metalness: 0.12 })
  );
  tube.castShadow = true;
  tube.receiveShadow = true;
  towerGroup.add(tube);
}

addSlide([
  new THREE.Vector3(-7.4, 3.3, -2.1),
  new THREE.Vector3(-10.2, 2.7, 0.5),
  new THREE.Vector3(-11.4, 1.3, 3.2),
  new THREE.Vector3(-11.8, 0.35, 6.2)
], '#facc15');

addSlide([
  new THREE.Vector3(7.4, 3.3, -2.1),
  new THREE.Vector3(10.2, 2.7, 0.5),
  new THREE.Vector3(11.4, 1.3, 3.2),
  new THREE.Vector3(11.8, 0.35, 6.2)
], '#22d3ee');

// =========================================================
// Helper: Build Canvas Texture for "WATERLAND #5" Emblem
// =========================================================
function createHugeBadgeTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const x = c.getContext('2d');

  x.fillStyle = '#0f172a';
  x.beginPath();
  x.roundRect(10, 12, 492, 136, 40);
  x.fill();
  x.lineWidth = 10;
  x.strokeStyle = '#fbbf24';
  x.stroke();

  x.fillStyle = '#ffffff';
  x.font = '900 54px system-ui, -apple-system, sans-serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText('WATERLAND #5', 256, 66);

  x.fillStyle = '#38bdf8';
  x.font = '700 28px system-ui, -apple-system, sans-serif';
  x.fillText('MEGA SPLASH BUCKET', 256, 114);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// =========================================================
// Helper: Build 3D Small Inverted Triangle Bucket Mesh
// =========================================================
function createTriangleBucketMesh(colorHex, accentHex) {
  const root = new THREE.Group();
  const pivot = new THREE.Group();
  root.add(pivot);

  const topHalfW = 1.05;
  const topY = 0.72;
  const botY = -0.92;
  const depth = 1.65;

  // Outer inverted triangle prism
  const triShape = new THREE.Shape();
  triShape.moveTo(-topHalfW, topY);
  triShape.lineTo(topHalfW, topY);
  triShape.lineTo(0, botY);
  triShape.closePath();

  const bodyGeo = new THREE.ExtrudeGeometry(triShape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.06,
    bevelSegments: 2
  });
  bodyGeo.translate(0, 0, -depth / 2);

  const bodyMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.28,
    metalness: 0.14
  });
  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  pivot.add(bodyMesh);

  // Bright top rim frame so opening reads clearly in 3D
  const rimMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.25, metalness: 0.25 });
  const rim = new THREE.Mesh(new THREE.BoxGeometry(topHalfW * 2.18, 0.14, depth + 0.24), rimMat);
  rim.position.y = topY + 0.04;
  rim.castShadow = true;
  pivot.add(rim);

  // Accent stripe band near top
  const bandMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.3 });
  const band = new THREE.Mesh(new THREE.BoxGeometry(topHalfW * 1.98, 0.14, depth + 0.14), bandMat);
  band.position.y = topY - 0.16;
  pivot.add(band);

  // Interior rising 3D water wedge visible on front & back triangle faces
  const waterShape = new THREE.Shape();
  waterShape.moveTo(-topHalfW * 0.78, 1.48);
  waterShape.lineTo(topHalfW * 0.78, 1.48);
  waterShape.lineTo(0, 0);
  waterShape.closePath();

  const waterWedgeGeo = new THREE.ExtrudeGeometry(waterShape, {
    depth: depth + 0.15,
    bevelEnabled: false
  });
  waterWedgeGeo.translate(0, 0, -(depth + 0.15) / 2);
  const waterWedgeMat = new THREE.MeshStandardMaterial({
    color: '#38bdf8',
    emissive: '#0284c7',
    emissiveIntensity: 0.35,
    roughness: 0.12,
    transparent: true,
    opacity: 0.88
  });
  const waterMesh = new THREE.Mesh(waterWedgeGeo, waterWedgeMat);
  waterMesh.position.y = botY + 0.12;
  waterMesh.scale.set(0.01, 0.01, 1);
  pivot.add(waterMesh);

  // Side pivot bolts
  const hubMat = new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.7, roughness: 0.3 });
  [-1, 1].forEach((side) => {
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.24, 14), hubMat);
    hub.rotation.x = Math.PI / 2;
    hub.position.set(0, 0.02, side * (depth / 2 + 0.14));
    pivot.add(hub);
  });

  // Hit-test sphere/box mesh (invisible helper with bucketId)
  const hitMesh = new THREE.Mesh(
    new THREE.BoxGeometry(topHalfW * 2.45, 2.1, depth + 0.6),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  pivot.add(hitMesh);

  return { root, pivot, bodyMat, waterMesh, hitMesh };
}

// =========================================================
// Helper: Build 3D HUGE Water Bucket #5
// =========================================================
function createHugeBucketMesh() {
  const root = new THREE.Group();
  const pivot = new THREE.Group();
  root.add(pivot);

  const topR = 2.38;
  const botR = 1.58;
  const height = 3.9;

  // Outer giant flared barrel shell
  const bodyMat = new THREE.MeshStandardMaterial({
    color: '#0284c7',
    roughness: 0.26,
    metalness: 0.18,
    side: THREE.DoubleSide
  });
  const shell = new THREE.Mesh(new THREE.CylinderGeometry(topR, botR, height, 32, 1, true), bodyMat);
  shell.castShadow = true;
  shell.receiveShadow = true;
  pivot.add(shell);

  // Solid bottom cap
  const bottom = new THREE.Mesh(new THREE.CircleGeometry(botR, 32), new THREE.MeshStandardMaterial({ color: '#075985', roughness: 0.4 }));
  bottom.rotation.x = Math.PI / 2;
  bottom.position.y = -height / 2;
  pivot.add(bottom);

  // Golden barrel hoops & crown rim
  const goldMat = new THREE.MeshStandardMaterial({ color: '#fbbf24', roughness: 0.25, metalness: 0.72 });
  const rimTorus = new THREE.Mesh(new THREE.TorusGeometry(topR, 0.19, 14, 40), goldMat);
  rimTorus.rotation.x = Math.PI / 2;
  rimTorus.position.y = height / 2;
  rimTorus.castShadow = true;
  pivot.add(rimTorus);

  [0.95, -1.05].forEach((hy) => {
    const t = (hy + height / 2) / height;
    const r = botR + (topR - botR) * t + 0.04;
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(r, 0.11, 10, 36), goldMat);
    hoop.rotation.x = Math.PI / 2;
    hoop.position.y = hy;
    pivot.add(hoop);
  });

  // Front emblem plate "WATERLAND #5"
  const badgeTex = createHugeBadgeTexture();
  const badge = new THREE.Mesh(
    new THREE.PlaneGeometry(3.35, 1.04),
    new THREE.MeshBasicMaterial({ map: badgeTex, transparent: true })
  );
  badge.position.set(0, 0, 2.08);
  badge.rotation.x = -0.19;
  pivot.add(badge);

  // Interior rising 3D water cylinder
  const waterMatInner = new THREE.MeshStandardMaterial({
    color: '#38bdf8',
    emissive: '#0284c7',
    emissiveIntensity: 0.3,
    roughness: 0.1,
    transparent: true,
    opacity: 0.88
  });
  const waterMesh = new THREE.Mesh(new THREE.CylinderGeometry(topR - 0.18, botR - 0.12, 1, 28), waterMatInner);
  waterMesh.position.y = -height / 2 + 0.05;
  waterMesh.scale.set(1, 0.01, 1);
  pivot.add(waterMesh);

  // Heavy side pivot hubs
  const hubMat = new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.72, roughness: 0.3 });
  [-1, 1].forEach((side) => {
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.42, 18), hubMat);
    hub.rotation.z = Math.PI / 2;
    hub.position.set(side * (2.06), 0, 0);
    pivot.add(hub);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.48, 14), goldMat);
    cap.rotation.z = Math.PI / 2;
    cap.position.set(side * (2.06), 0, 0);
    pivot.add(cap);
  });

  // Invisible hit mesh for easy raycast clicking
  const hitMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(topR + 0.35, botR + 0.35, height + 0.5, 16),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  pivot.add(hitMesh);

  return { root, pivot, bodyMat, waterMesh, hitMesh };
}

// =========================================================
// Bucket Definitions: 4 Small Triangle (Individual) + 1 Huge
// =========================================================
const bucketHitMeshes = [];
const buckets = [
  {
    id: 1,
    name: 'Triangle #1',
    shape: 'triangle',
    isHuge: false,
    color: '#ff595e',
    accent: '#ff928b',
    pos: new THREE.Vector3(-7.6, 7.6, 0.5),
    splashCenter: new THREE.Vector3(-7.6, POOL_Y, 4.4),
    splashRadius: 3.4,
    tipDir: 1, // tips forward/right toward splash zone
    fill: 0.45,
    fillRate: 0.145,
    valveOpen: true,
    autoTip: false, // Individually controlled by player
    state: 'filling',
    angle: 0,
    angVel: 0,
    basePoints: 100
  },
  {
    id: 2,
    name: 'Triangle #2',
    shape: 'triangle',
    isHuge: false,
    color: '#ffca3a',
    accent: '#fde68a',
    pos: new THREE.Vector3(-3.3, 5.4, 2.3),
    splashCenter: new THREE.Vector3(-3.3, POOL_Y, 5.6),
    splashRadius: 3.4,
    tipDir: 1,
    fill: 0.72,
    fillRate: 0.135,
    valveOpen: true,
    autoTip: false,
    state: 'filling',
    angle: 0,
    angVel: 0,
    basePoints: 110
  },
  {
    id: 3,
    name: 'Triangle #3',
    shape: 'triangle',
    isHuge: false,
    color: '#8ac926',
    accent: '#bef264',
    pos: new THREE.Vector3(3.3, 5.4, 2.3),
    splashCenter: new THREE.Vector3(3.3, POOL_Y, 5.6),
    splashRadius: 3.4,
    tipDir: -1,
    fill: 0.25,
    fillRate: 0.14,
    valveOpen: true,
    autoTip: false,
    state: 'filling',
    angle: 0,
    angVel: 0,
    basePoints: 110
  },
  {
    id: 4,
    name: 'Triangle #4',
    shape: 'triangle',
    isHuge: false,
    color: '#ff924c',
    accent: '#fdba74',
    pos: new THREE.Vector3(7.6, 7.6, 0.5),
    splashCenter: new THREE.Vector3(7.6, POOL_Y, 4.4),
    splashRadius: 3.4,
    tipDir: -1,
    fill: 0.58,
    fillRate: 0.125,
    valveOpen: true,
    autoTip: false,
    state: 'filling',
    angle: 0,
    angVel: 0,
    basePoints: 100
  },
  {
    id: 5,
    name: 'HUGE Bucket #5',
    shape: 'huge',
    isHuge: true,
    color: '#0284c7',
    accent: '#38bdf8',
    pos: new THREE.Vector3(0, 11.9, 0),
    splashCenter: new THREE.Vector3(0, POOL_Y, 4.8),
    splashRadius: 11.5, // park-wide deluge!
    tipDir: 1,
    fill: 0.32,
    fillRate: 0.044,
    valveOpen: true,
    autoTip: true,
    bellCooldown: 0,
    state: 'filling',
    angle: 0,
    angVel: 0,
    basePoints: 450
  }
];

const streamMat = new THREE.MeshBasicMaterial({
  color: '#7dd3fc',
  transparent: true,
  opacity: 0.72
});

buckets.forEach((b) => {
  const built = b.isHuge
    ? createHugeBucketMesh()
    : createTriangleBucketMesh(b.color, b.accent);

  built.root.position.copy(b.pos);
  built.hitMesh.userData.bucketId = b.id;
  bucketHitMeshes.push(built.hitMesh);
  towerGroup.add(built.root);

  b.root = built.root;
  b.pivot = built.pivot;
  b.bodyMat = built.bodyMat;
  b.waterMesh = built.waterMesh;

  // Individual supply pipe & nozzle for each small triangle bucket
  if (!b.isHuge) {
    const pipeY = b.pos.y + 1.95;
    addStrut(new THREE.Vector3(0, pipeY, -3.3), new THREE.Vector3(b.pos.x, pipeY, -3.3), 0.13, pipeMat);
    addStrut(new THREE.Vector3(b.pos.x, pipeY, -3.3), new THREE.Vector3(b.pos.x, pipeY, b.pos.z), 0.13, pipeMat);
    addStrut(new THREE.Vector3(b.pos.x, pipeY, b.pos.z), new THREE.Vector3(b.pos.x, pipeY - 0.55, b.pos.z), 0.13, pipeMat);

    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.16, 0.25, 10), nozzleMat);
    nozzle.position.set(b.pos.x, pipeY - 0.62, b.pos.z);
    towerGroup.add(nozzle);

    // Bracket arm behind bucket
    const anchorX = b.pos.x < 0 ? (b.pos.x < -5 ? -7.2 : -3.2) : (b.pos.x > 5 ? 7.2 : 3.2);
    addStrut(new THREE.Vector3(anchorX, b.pos.y, -2.5), new THREE.Vector3(b.pos.x, b.pos.y, b.pos.z - 0.9), 0.14, new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.6, roughness: 0.35 }));

    // Pouring stream from nozzle into triangle bucket
    const streamH = 1.65;
    const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, streamH, 8), streamMat);
    stream.position.set(b.pos.x, b.pos.y + 0.55, b.pos.z);
    towerGroup.add(stream);
    b.streamMesh = stream;

    // Color-matched splash zone target ring on the pool surface
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(b.splashRadius - 0.28, b.splashRadius, 32),
      new THREE.MeshBasicMaterial({ color: b.color, transparent: true, opacity: 0.45, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(b.splashCenter.x, POOL_Y + 0.06, b.splashCenter.z);
    scene.add(ring);
    b.zoneRing = ring;
  } else {
    const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, 2.8, 12), streamMat);
    stream.position.set(0, b.pos.y + 1.05, 0);
    towerGroup.add(stream);
    b.streamMesh = stream;
  }
});

// =========================================================
// 3D Instanced Water Particle System (900 droplets)
// =========================================================
const MAX_PARTICLES = prefersReducedMotion ? 320 : 900;
const dropGeo = new THREE.SphereGeometry(0.18, 6, 5);
const dropMat = new THREE.MeshStandardMaterial({
  color: '#e0f7ff',
  emissive: '#38bdf8',
  emissiveIntensity: 0.45,
  roughness: 0.15,
  transparent: true,
  opacity: 0.88
});
const particleMesh = new THREE.InstancedMesh(dropGeo, dropMat, MAX_PARTICLES);
particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
particleMesh.frustumCulled = false;
scene.add(particleMesh);

const dummy = new THREE.Object3D();
const particlePool = Array.from({ length: MAX_PARTICLES }, () => ({
  active: false,
  x: 0,
  y: -50,
  z: 0,
  vx: 0,
  vy: 0,
  vz: 0,
  scale: 0,
  huge: false,
  bounced: false
}));
let particleCursor = 0;

function spawnDrop(x, y, z, vx, vy, vz, scale, huge = false) {
  const p = particlePool[particleCursor];
  particleCursor = (particleCursor + 1) % MAX_PARTICLES;
  p.active = true;
  p.x = x;
  p.y = y;
  p.z = z;
  p.vx = vx;
  p.vy = vy;
  p.vz = vz;
  p.scale = scale;
  p.huge = huge;
  p.bounced = false;
}

function spawnBucketSplashStream(b, amount) {
  const count = b.isHuge ? Math.ceil(amount * 58) : Math.ceil(amount * 18);
  for (let i = 0; i < count; i++) {
    const spreadX = (Math.random() - 0.5) * (b.isHuge ? 4.4 : 1.55);
    const spreadZ = (Math.random() - 0.5) * (b.isHuge ? 2.6 : 1.0);
    const dirX = b.isHuge ? (Math.random() - 0.5) * 7.8 : b.tipDir * (2.1 + Math.random() * 2.2) + spreadX;
    const vx = dirX;
    const vy = (b.isHuge ? -0.5 + Math.random() * 2.8 : 0.8 + Math.random() * 2.2);
    const vz = (b.isHuge ? 4.2 + Math.random() * 5.2 : 2.6 + Math.random() * 2.8) + spreadZ;
    spawnDrop(
      b.pos.x + spreadX * 0.55,
      b.pos.y + (b.isHuge ? 0.65 : 0.25),
      b.pos.z + (b.isHuge ? 1.5 : 0.45),
      vx,
      vy,
      vz,
      b.isHuge ? 0.9 + Math.random() * 0.95 : 0.6 + Math.random() * 0.5,
      b.isHuge
    );
  }
}

// =========================================================
// 3D Low-Poly Park Guests (Game Targets!)
// =========================================================
const guests = [];
const ringColors = ['#ff595e', '#ffca3a', '#8ac926', '#ff924c', '#a855f7', '#ec4899'];
const skinColors = ['#fde68a', '#f6c89f', '#d99b6c', '#a16641'];

function createGuest(i) {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.46, 0.16, 10, 18),
    new THREE.MeshStandardMaterial({ color: ringColors[i % ringColors.length], roughness: 0.35 })
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.08;
  ring.castShadow = true;
  g.add(ring);

  const torso = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.28, 0.65, 10),
    new THREE.MeshStandardMaterial({ color: ringColors[(i + 2) % ringColors.length], roughness: 0.5 })
  );
  torso.position.y = 0.35;
  torso.castShadow = true;
  g.add(torso);

  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 12, 10),
    new THREE.MeshStandardMaterial({ color: skinColors[i % skinColors.length], roughness: 0.65 })
  );
  head.position.y = 0.88;
  head.castShadow = true;
  g.add(head);

  const startX = -10 + (i / 9) * 20;
  const startZ = 3.6 + (i % 3) * 2.5;
  g.position.set(startX, POOL_Y, startZ);
  scene.add(g);

  guests.push({
    mesh: g,
    x: startX,
    z: startZ,
    targetX: startX,
    targetZ: startZ,
    speed: 1.55 + Math.random() * 1.15,
    waitTimer: Math.random() * 2.0,
    jumpTimer: 0,
    soakedCooldown: 0,
    phase: Math.random() * Math.PI * 2
  });
}

for (let i = 0; i < 10; i++) createGuest(i);

function pickNewGuestTarget(guest) {
  // 70% chance to stroll near one of the 4 small bucket splash zones so timing matters!
  if (Math.random() < 0.7) {
    const zoneBucket = buckets[Math.floor(Math.random() * 4)];
    guest.targetX = zoneBucket.splashCenter.x + (Math.random() - 0.5) * 3.8;
    guest.targetZ = zoneBucket.splashCenter.z + (Math.random() - 0.5) * 3.4;
  } else {
    guest.targetX = (Math.random() - 0.5) * 22;
    guest.targetZ = 2.6 + Math.random() * 8.2;
  }
  guest.waitTimer = 0.5 + Math.random() * 2.4;
}

// =========================================================
// Bucket Actions (Individual Controls!)
// =========================================================
const bucketCardRefs = new Map();

function buildBucketStrip() {
  bucketStripEl.innerHTML = '';
  buckets.forEach((b) => {
    const card = document.createElement('div');
    card.className = `bucket-card${b.isHuge ? ' is-huge' : ''}`;

    const actionsHtml = b.isHuge
      ? `
        <div class="bucket-actions">
          <button type="button" class="mini-btn tip-btn tip-huge" data-action="tip">🌊 Tip Huge [${b.id}]</button>
          <button type="button" class="mini-btn active" data-action="valve" aria-pressed="true" title="Toggle water valve for Huge Bucket #5">🚰 On</button>
        </div>
      `
      : `
        <div class="bucket-actions">
          <button type="button" class="mini-btn tip-btn" data-action="tip" title="Tip ${b.name} immediately (Key ${b.id})">Tip [${b.id}]</button>
          <button type="button" class="mini-btn active" data-action="valve" aria-pressed="true" title="Toggle water valve for ${b.name}">🚰 On</button>
          <button type="button" class="mini-btn" data-action="auto" aria-pressed="false" title="Toggle auto-tip for ${b.name}">Auto</button>
        </div>
      `;

    card.innerHTML = `
      <div class="bucket-card-top">
        <span class="bucket-card-name">
          <span class="bucket-swatch ${b.shape}" style="color:${b.color};background:${b.color}"></span>
          ${b.name}
        </span>
        <span class="bucket-pct">0%</span>
      </div>
      <div class="bucket-bar">
        <div class="bucket-bar-fill" style="background: linear-gradient(90deg, ${b.color}, ${b.accent})"></div>
      </div>
      ${actionsHtml}
    `;

    card.querySelector('[data-action="tip"]').addEventListener('click', () => tipBucket(b));
    card.querySelector('[data-action="valve"]').addEventListener('click', () => toggleValve(b));
    const autoBtn = card.querySelector('[data-action="auto"]');
    if (autoBtn) autoBtn.addEventListener('click', () => toggleAuto(b));

    bucketStripEl.appendChild(card);
    bucketCardRefs.set(b.id, {
      card,
      pct: card.querySelector('.bucket-pct'),
      bar: card.querySelector('.bucket-bar-fill'),
      valveBtn: card.querySelector('[data-action="valve"]'),
      autoBtn
    });
  });
}

buildBucketStrip();

function toggleValve(b) {
  b.valveOpen = !b.valveOpen;
  const ref = bucketCardRefs.get(b.id);
  if (ref && ref.valveBtn) {
    ref.valveBtn.classList.toggle('active', b.valveOpen);
    ref.valveBtn.setAttribute('aria-pressed', String(b.valveOpen));
    ref.valveBtn.textContent = b.valveOpen ? '🚰 On' : '🚫 Off';
  }
}

function toggleAuto(b) {
  b.autoTip = !b.autoTip;
  const ref = bucketCardRefs.get(b.id);
  if (ref && ref.autoBtn) {
    ref.autoBtn.classList.toggle('active', b.autoTip);
    ref.autoBtn.setAttribute('aria-pressed', String(b.autoTip));
    ref.autoBtn.textContent = b.autoTip ? 'Auto ✓' : 'Auto';
  }
}

function tipBucket(b) {
  if (b.state === 'tipping') return;
  if (b.fill < 0.25) b.fill = 0.35; // allow playful partial splash even when nearly empty
  const fillSnapshot = b.fill;
  b.state = 'tipping';
  b.angVel = b.isHuge ? 2.2 : 3.2;

  if (b.isHuge) {
    sound.playBell();
  }
  sound.playSplash(b.isHuge);
  addPoolRipple(b.splashCenter.x, b.splashCenter.z, b.isHuge ? 1.45 : 0.72);

  // Check soaked guests when the bucket dumps
  let soakedNow = 0;
  guests.forEach((guest) => {
    const dx = guest.x - b.splashCenter.x;
    const dz = guest.z - b.splashCenter.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= b.splashRadius && guest.soakedCooldown <= 0) {
      soakedNow++;
      guest.jumpTimer = 0.9;
      guest.soakedCooldown = b.isHuge ? 1.5 : 0.85;
      // Burst sparkles around happy soaked guest
      for (let k = 0; k < 6; k++) {
        spawnDrop(guest.x, 1.1, guest.z, (Math.random() - 0.5) * 4, 2.8 + Math.random() * 2, (Math.random() - 0.5) * 4, 0.5, false);
      }
    }
  });

  if (soakedNow > 0) {
    totalSoaked += soakedNow;
    soakedValueEl.textContent = totalSoaked.toLocaleString();
    combo = Math.min(8, combo + soakedNow);
    comboTimer = 4.5;
    const fillFactor = 0.5 + fillSnapshot * 0.75;
    const gained = Math.round(b.basePoints * fillFactor * soakedNow * (b.isHuge ? 1 : combo * 0.5));
    sound.playScore(combo);
    addScore(
      gained,
      new THREE.Vector3(b.splashCenter.x, b.isHuge ? 4.2 : 2.3, b.splashCenter.z),
      b.isHuge,
      b.isHuge ? `🌊 MEGA +${gained}! (${soakedNow})` : `+${gained} (${soakedNow} soaked!)`
    );

    // Soaking guests with the 4 small buckets helps charge the 5th HUGE bucket!
    if (!b.isHuge) {
      const huge = buckets[4];
      if (huge.state === 'filling') {
        huge.fill = Math.min(1, huge.fill + soakedNow * 0.045);
      }
    }
  } else {
    const splashPts = Math.round(20 * fillSnapshot);
    addScore(splashPts, new THREE.Vector3(b.splashCenter.x, 1.8, b.splashCenter.z), false, `Splash +${splashPts}`);
  }
}

// =========================================================
// Raycasting & Input Controls
// =========================================================
const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2();
let downPos = { x: 0, y: 0 };

function updatePointerNDC(e) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
}

renderer.domElement.addEventListener('pointermove', (e) => {
  updatePointerNDC(e);
  raycaster.setFromCamera(pointerNDC, camera);
  const hits = raycaster.intersectObjects(bucketHitMeshes, false);
  hoveredBucketId = hits.length > 0 ? hits[0].object.userData.bucketId : null;
  renderer.domElement.style.cursor = hoveredBucketId ? 'pointer' : 'grab';
});

renderer.domElement.addEventListener('pointerdown', (e) => {
  downPos = { x: e.clientX, y: e.clientY };
  camTransition = null; // let user smoothly take over camera orbit
});

renderer.domElement.addEventListener('pointerup', (e) => {
  const dist = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
  if (dist > 6) return; // was an orbit drag, not a click

  updatePointerNDC(e);
  raycaster.setFromCamera(pointerNDC, camera);
  const hits = raycaster.intersectObjects(bucketHitMeshes, false);
  if (hits.length > 0) {
    const id = hits[0].object.userData.bucketId;
    const b = buckets.find((x) => x.id === id);
    if (b) tipBucket(b);
  }
});

pauseBtn.addEventListener('click', () => {
  paused = !paused;
  pauseBtn.setAttribute('aria-pressed', String(paused));
  pauseBtn.textContent = paused ? '▶ Resume' : '⏸ Pause';
});

soundBtn.addEventListener('click', () => {
  const on = sound.toggle();
  soundBtn.setAttribute('aria-pressed', String(on));
  soundBtn.textContent = on ? '🔊 Sound On' : '🔇 Sound';
});

window.addEventListener('keydown', (e) => {
  if (e.key >= '1' && e.key <= '5') {
    tipBucket(buckets[Number(e.key) - 1]);
  } else if (e.code === 'Space') {
    e.preventDefault();
    pauseBtn.click();
  } else if (e.key.toLowerCase() === 'm') {
    soundBtn.click();
  }
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
});

// =========================================================
// Update Loop
// =========================================================
function updateBuckets(dt) {
  let hugeWarning = false;

  buckets.forEach((b) => {
    if (b.isHuge && b.bellCooldown > 0) b.bellCooldown -= dt;

    // Show/hide supply stream based on individual valve & tipping state
    if (b.streamMesh) {
      b.streamMesh.visible = b.valveOpen && b.state === 'filling';
    }

    if (b.state === 'filling') {
      if (b.valveOpen) {
        b.fill = Math.min(1, b.fill + b.fillRate * dt);
      }

      // Lean / wobble cue as bucket approaches full
      const lean = Math.max(0, (b.fill - 0.72) / 0.28);
      const wobble = b.fill > 0.88 ? Math.sin(time * 20 + b.id) * 0.045 * lean : 0;
      const targetAngle = lean * (b.isHuge ? 0.24 : 0.22) + wobble;
      b.angle += (targetAngle - b.angle) * Math.min(1, dt * 8);

      // Gentle overflow sparkles if manual bucket is sitting at 100%
      if (!b.autoTip && b.fill >= 1 && b.valveOpen && Math.random() < 0.25) {
        spawnDrop(
          b.pos.x + (Math.random() - 0.5) * 1.4,
          b.pos.y + 0.65,
          b.pos.z + 0.65,
          (Math.random() - 0.5) * 1.2,
          0.6,
          0.8,
          0.42,
          false
        );
      }

      if (b.isHuge && b.fill >= 0.85) {
        hugeWarning = true;
        if (b.bellCooldown <= 0) {
          sound.playBell();
          b.bellCooldown = 0.75;
        }
      }

      if (b.fill >= 1 && b.autoTip) {
        tipBucket(b);
      }
    } else if (b.state === 'tipping') {
      if (b.isHuge) hugeWarning = true;
      const maxAng = b.isHuge ? 2.15 : 2.05;
      b.angVel += (b.isHuge ? 6.8 : 10.5) * dt;
      b.angle += b.angVel * dt;

      if (b.angle > 0.35 && b.fill > 0) {
        const drained = Math.min(b.fill, (b.isHuge ? 0.72 : 1.45) * dt);
        b.fill -= drained;
        spawnBucketSplashStream(b, drained * 10);
      }

      if (b.angle >= maxAng) {
        b.angle = maxAng;
        b.angVel *= -0.2;
        if (b.fill <= 0.02) {
          b.fill = 0;
          b.state = 'returning';
        }
      }
    } else if (b.state === 'returning') {
      const k = b.isHuge ? 12 : 20;
      const damp = b.isHuge ? 4.2 : 5.2;
      const acc = -k * b.angle - damp * b.angVel;
      b.angVel += acc * dt;
      b.angle += b.angVel * dt;
      if (Math.abs(b.angle) < 0.05 && Math.abs(b.angVel) < 0.08) {
        b.angle = 0;
        b.angVel = 0;
        b.state = 'filling';
      }
    }

    // Apply 3D pivot rotation (small buckets tip slightly forward + inward; huge dumps forward!)
    if (b.isHuge) {
      b.pivot.rotation.x = b.angle;
      b.waterMesh.scale.y = Math.max(0.01, b.fill * 3.55);
      b.waterMesh.position.y = -3.9 / 2 + (b.fill * 3.55) / 2 + 0.08;
    } else {
      b.pivot.rotation.x = b.angle * 0.75;
      b.pivot.rotation.z = -b.tipDir * b.angle * 0.42;
      const visualFill = Math.max(0.01, Math.pow(b.fill, 0.7));
      b.waterMesh.scale.set(visualFill, visualFill, 1);
    }

    // Hover glow feedback
    const isHovered = hoveredBucketId === b.id;
    b.bodyMat.emissive.set(isHovered ? '#ffffff' : '#000000');
    b.bodyMat.emissiveIntensity = isHovered ? 0.22 : 0;

    // Pulse splash zone ring when small bucket is full & ready to tip!
    if (b.zoneRing) {
      const ready = b.fill >= 0.98 && !b.autoTip && b.state === 'filling';
      b.zoneRing.material.opacity = ready ? 0.55 + Math.sin(time * 9 + b.id) * 0.28 : 0.32;
      const sc = ready ? 1.0 + Math.sin(time * 7 + b.id) * 0.06 : 1.0;
      b.zoneRing.scale.set(sc, sc, 1);
    }

    // Update HUD card
    const ref = bucketCardRefs.get(b.id);
    if (ref) {
      const pct = Math.round(b.fill * 100);
      ref.pct.textContent = `${pct}%`;
      ref.bar.style.width = `${pct}%`;
      ref.card.classList.toggle('is-warning', b.isHuge && (b.fill >= 0.85 || b.state === 'tipping'));
      ref.card.classList.toggle('is-ready', !b.isHuge && b.fill >= 0.98 && b.state === 'filling');
    }
  });

  megaBannerEl.hidden = !hugeWarning;
}

function updateParticles(dt) {
  const gravity = 20.5;
  for (let i = 0; i < MAX_PARTICLES; i++) {
    const p = particlePool[i];
    if (!p.active) {
      dummy.position.set(0, -100, 0);
      dummy.scale.setScalar(0.001);
      dummy.updateMatrix();
      particleMesh.setMatrixAt(i, dummy.matrix);
      continue;
    }

    p.vy -= gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;

    // Bounce once off the center deflector roof if falling from Huge Bucket
    if (!p.bounced && p.huge && p.vy < 0 && Math.abs(p.x) < 3.2 && p.z > -3.4 && p.z < 0.2 && p.y <= 6.5 && p.y >= 6.0) {
      p.y = 6.5;
      p.vy = -p.vy * 0.28;
      p.vx += (Math.random() - 0.5) * 4.5;
      p.vz += 2.2;
      p.bounced = true;
    }

    if (p.y <= POOL_Y) {
      if (Math.random() < (p.huge ? 0.045 : 0.03)) {
        addPoolRipple(p.x, p.z, p.huge ? 0.55 : 0.26);
      }
      p.active = false;
      dummy.position.set(0, -100, 0);
      dummy.scale.setScalar(0.001);
    } else {
      dummy.position.set(p.x, p.y, p.z);
      dummy.scale.setScalar(p.scale);
    }
    dummy.updateMatrix();
    particleMesh.setMatrixAt(i, dummy.matrix);
  }
  particleMesh.instanceMatrix.needsUpdate = true;
}

function updatePoolWaves(dt) {
  const posAttr = waterGeo.attributes.position;
  for (let i = waveImpulses.length - 1; i >= 0; i--) {
    waveImpulses[i].t += dt;
    if (waveImpulses[i].t > waveImpulses[i].maxLife) {
      waveImpulses.splice(i, 1);
    }
  }

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const zLocal = posAttr.getZ(i);
    const zWorld = zLocal + 1.5;
    let y = waterBaseY[i] + Math.sin(x * 0.35 + time * 1.8) * 0.08 + Math.cos(zWorld * 0.4 + time * 1.5) * 0.07;

    for (let j = 0; j < waveImpulses.length; j++) {
      const imp = waveImpulses[j];
      const dist = Math.hypot(x - imp.x, zWorld - imp.z);
      const radius = imp.t * 7.5;
      const ringDist = Math.abs(dist - radius);
      if (ringDist < 1.8) {
        const fade = 1 - imp.t / imp.maxLife;
        y += Math.cos((ringDist / 1.8) * (Math.PI / 2)) * Math.sin(dist * 2.2 - imp.t * 14) * imp.strength * fade * 0.42;
      }
    }
    posAttr.setY(i, y);
  }
  posAttr.needsUpdate = true;
  waterGeo.computeVertexNormals();
}

function updateGuests(dt) {
  guests.forEach((guest) => {
    if (guest.soakedCooldown > 0) guest.soakedCooldown -= dt;
    if (guest.jumpTimer > 0) {
      guest.jumpTimer -= dt;
      const hop = Math.abs(Math.sin(guest.jumpTimer * 10)) * 1.15;
      guest.mesh.position.y = POOL_Y + hop;
      guest.mesh.rotation.y += dt * 9;
    } else {
      guest.mesh.position.y = POOL_Y + Math.sin(time * 2.6 + guest.phase) * 0.07;
    }

    const dx = guest.targetX - guest.x;
    const dz = guest.targetZ - guest.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.35) {
      guest.waitTimer -= dt;
      if (guest.waitTimer <= 0) pickNewGuestTarget(guest);
    } else {
      const step = Math.min(dist, guest.speed * dt);
      guest.x += (dx / dist) * step;
      guest.z += (dz / dist) * step;
      guest.mesh.position.x = guest.x;
      guest.mesh.position.z = guest.z;
      if (guest.jumpTimer <= 0) {
        guest.mesh.rotation.y = Math.atan2(dx, dz);
      }
    }
  });
}

// =========================================================
// Main Animation Loop
// =========================================================
let lastTime = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  // Smooth camera preset transition
  if (camTransition) {
    camTransition.t = Math.min(1, camTransition.t + dt * 2.2);
    const ease = 1 - Math.pow(1 - camTransition.t, 3);
    camera.position.lerpVectors(camTransition.startPos, camTransition.endPos, ease);
    controls.target.lerpVectors(camTransition.startTarget, camTransition.endTarget, ease);
    if (camTransition.t >= 1) camTransition = null;
  }

  controls.update();

  if (!paused) {
    time += dt;

    if (comboTimer > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0) {
        combo = 1;
        comboValueEl.textContent = 'x1';
      }
    }

    clouds.forEach((c) => {
      c.position.x += c.userData.speed * dt;
      if (c.position.x > 42) c.position.x = -42;
    });

    updateBuckets(dt);
    updateParticles(dt);
    updatePoolWaves(dt);
    updateGuests(dt);
  }

  renderer.render(scene, camera);
}

requestAnimationFrame(animate);
