import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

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
const qualityBtn = document.getElementById('qualityBtn');
const fpsBadge = document.getElementById('fpsBadge');

const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// =========================================================
// Procedural Web Audio Engine
// =========================================================
class SoundEngine {
  constructor() {
    this.enabled = true;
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
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    // Resonant brass water-park bell partials
    const partials = [
      { freq: 660, gain: 0.16, decay: 1.1 },
      { freq: 1320, gain: 0.09, decay: 0.9 },
      { freq: 1760, gain: 0.06, decay: 0.72 },
      { freq: 2480, gain: 0.04, decay: 0.48 },
      { freq: 3120, gain: 0.025, decay: 0.34 }
    ];
    partials.forEach(({ freq, gain: peak, decay }) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peak, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0006, now + decay);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + decay + 0.03);
    });

    // Crisp metallic clapper strike transient
    const clickOsc = this.ctx.createOscillator();
    const clickGain = this.ctx.createGain();
    clickOsc.type = 'triangle';
    clickOsc.frequency.setValueAtTime(4200, now);
    clickOsc.frequency.exponentialRampToValueAtTime(1600, now + 0.025);
    clickGain.gain.setValueAtTime(0.11, now);
    clickGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.032);
    clickOsc.connect(clickGain);
    clickGain.connect(this.ctx.destination);
    clickOsc.start(now);
    clickOsc.stop(now + 0.035);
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

// Unlock Web Audio on the very first user interaction (iPadOS / Safari)
function unlockAudioOnce() {
  if (sound.enabled) sound.ensureContext();
}
window.addEventListener('pointerdown', unlockAudioOnce, { once: true, capture: true });
window.addEventListener('keydown', unlockAudioOnce, { once: true, capture: true });

// =========================================================
// Three.js Scene, Camera & Renderer
// =========================================================
const scene = new THREE.Scene();
scene.fog = new THREE.Fog('#bfeaff', 70, 190);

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
renderer.shadowMap.autoUpdate = false; // refreshed once per frame in renderFrame()
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.62;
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
const hemiLight = new THREE.HemisphereLight('#e0f7ff', '#38b2ac', 0.8);
hemiLight.position.set(0, 40, 0);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight('#fff8dc', 2.9);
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

const rimLight = new THREE.DirectionalLight('#7dd3fc', 0.8);
rimLight.position.set(-20, 14, -18);
scene.add(rimLight);

// Gradient sky dome with sun + image-based lighting (reflections on water, droplets & buckets)
const sunDir = sunLight.position.clone().normalize();
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(150, 48, 24),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSunDir: { value: sunDir },
      uZenith: { value: new THREE.Color('#1d6fd8') },
      uHorizon: { value: new THREE.Color('#bfeaff') },
      uGround: { value: new THREE.Color('#5f9e7c') },
      uIntensity: { value: 1.75 }
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position.z = gl_Position.w; // always at the far plane
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      uniform float uIntensity;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        vec3 col = mix(uHorizon, uZenith, pow(max(d.y, 0.0), 0.5));
        col = mix(col, uGround, smoothstep(0.0, -0.08, d.y));
        float sd = max(dot(d, uSunDir), 0.0);
        col += vec3(1.0, 0.95, 0.82) * (pow(sd, 700.0) * 25.0 + pow(sd, 14.0) * 0.3);
        gl_FragColor = vec4(col * uIntensity, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  })
);
sky.frustumCulled = false;

const pmrem = new THREE.PMREMGenerator(renderer);
const envScene = new THREE.Scene();
envScene.add(sky);
const envGround = new THREE.Mesh(new THREE.CircleGeometry(60, 32), new THREE.MeshBasicMaterial({ color: '#3d8a5c' }));
envGround.rotation.x = -Math.PI / 2;
envGround.position.y = -3;
envScene.add(envGround);
const envRT = pmrem.fromScene(envScene, 0.04, 0.1, 400);
scene.environment = envRT.texture;
scene.environmentIntensity = 0.55;
scene.add(sky);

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

const DECK_Y = 0.2;
const POOL_FLOOR_Y = -1.6;

// =========================================================
// Procedural PBR Texture Library (anisotropic, zero external assets)
// =========================================================
const maxAniso = renderer.capabilities.getMaxAnisotropy();

function setupCanvasTex(canvas, repeatX = 1, repeatY = 1, isColor = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

function createGrassTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#3f9d55';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 420; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const r = 4 + Math.random() * 14;
    g.fillStyle = Math.random() > 0.5 ? 'rgba(92, 192, 108, 0.25)' : 'rgba(34, 108, 56, 0.24)';
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  for (let i = 0; i < 900; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    g.strokeStyle = Math.random() > 0.4 ? 'rgba(42, 118, 66, 0.4)' : 'rgba(165, 240, 165, 0.35)';
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (Math.random() - 0.5) * 3, y - 3 - Math.random() * 4);
    g.stroke();
  }
  return setupCanvasTex(c, 18, 18, true);
}

function createStonePatioTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#cbbca3';
  g.fillRect(0, 0, 512, 512);
  const rows = 4;
  const cols = 4;
  const pw = 512 / cols;
  const ph = 512 / rows;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (pw * 0.5);
    for (let col = -1; col <= cols; col++) {
      const px = col * pw + offset;
      const py = r * ph;
      const tone = 224 + Math.round((Math.random() - 0.5) * 18);
      g.fillStyle = `rgb(${tone}, ${tone - 12}, ${tone - 28})`;
      g.fillRect(px + 3, py + 3, pw - 6, ph - 6);
      for (let s = 0; s < 55; s++) {
        g.fillStyle = Math.random() > 0.5 ? 'rgba(255,250,240,0.28)' : 'rgba(130,115,92,0.16)';
        g.fillRect(px + 4 + Math.random() * (pw - 8), py + 4 + Math.random() * (ph - 8), 3, 2);
      }
    }
  }
  return setupCanvasTex(c, 5, 4, true);
}

function createWoodPlankTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');
  const b = document.createElement('canvas');
  b.width = 512;
  b.height = 512;
  const bg = b.getContext('2d');
  const planks = 8;
  const ph = 512 / planks;
  bg.fillStyle = '#909090';
  bg.fillRect(0, 0, 512, 512);
  for (let i = 0; i < planks; i++) {
    const y = i * ph;
    const warm = Math.round((Math.random() - 0.5) * 20);
    g.fillStyle = `rgb(${212 + warm}, ${134 + Math.round(warm * 0.7)}, ${68 + Math.round(warm * 0.4)})`;
    g.fillRect(0, y + 2, 512, ph - 4);
    // Plank seam
    g.fillStyle = 'rgba(72, 38, 12, 0.7)';
    g.fillRect(0, y, 512, 2.5);
    bg.fillStyle = '#181818';
    bg.fillRect(0, y, 512, 3);
    // Wood grain lines
    for (let k = 0; k < 14; k++) {
      const gy = y + 4 + Math.random() * (ph - 8);
      g.strokeStyle = Math.random() > 0.5 ? 'rgba(120, 62, 18, 0.24)' : 'rgba(248, 198, 130, 0.18)';
      g.lineWidth = 1.2 + Math.random() * 1.4;
      g.beginPath();
      g.moveTo(0, gy);
      g.bezierCurveTo(170, gy + (Math.random() - 0.5) * 4, 340, gy + (Math.random() - 0.5) * 4, 512, gy);
      g.stroke();
      bg.strokeStyle = 'rgba(110,110,110,0.5)';
      bg.beginPath();
      bg.moveTo(0, gy);
      bg.lineTo(512, gy);
      bg.stroke();
    }
    // Nail dots
    [22, 490].forEach((nx) => {
      g.fillStyle = 'rgba(65, 42, 25, 0.75)';
      g.beginPath();
      g.arc(nx, y + ph * 0.3, 2.4, 0, Math.PI * 2);
      g.arc(nx, y + ph * 0.7, 2.4, 0, Math.PI * 2);
      g.fill();
    });
  }
  return {
    map: setupCanvasTex(c, 1, 1, true),
    bumpMap: setupCanvasTex(b, 1, 1, false)
  };
}

function createPalmBarkTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#9a6532';
  g.fillRect(0, 0, 128, 256);
  for (let y = 0; y < 256; y += 16) {
    g.fillStyle = y % 32 === 0 ? 'rgba(68, 39, 16, 0.42)' : 'rgba(182, 130, 74, 0.25)';
    g.fillRect(0, y, 128, 6);
    g.fillStyle = 'rgba(48, 26, 10, 0.35)';
    g.fillRect(0, y + 6, 128, 2);
  }
  return setupCanvasTex(c, 1, 2, true);
}

const stripeTexCache = new Map();
function createStripeTexture(colorA, colorB, stripes = 8) {
  const key = `${colorA}|${colorB}|${stripes}`;
  if (stripeTexCache.has(key)) return stripeTexCache.get(key);
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d');
  const sw = 256 / stripes;
  for (let i = 0; i < stripes; i++) {
    g.fillStyle = i % 2 === 0 ? colorA : colorB;
    g.fillRect(i * sw, 0, sw + 0.5, 128);
  }
  const tex = setupCanvasTex(c, 1, 1, true);
  stripeTexCache.set(key, tex);
  return tex;
}

function createBarrelStaveTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d');
  const b = document.createElement('canvas');
  b.width = 512;
  b.height = 256;
  const bg = b.getContext('2d');
  const staves = 16;
  const sw = 512 / staves;
  bg.fillStyle = '#b0b0b0';
  bg.fillRect(0, 0, 512, 256);
  for (let i = 0; i < staves; i++) {
    const x = i * sw;
    const grad = g.createLinearGradient(x, 0, x + sw, 0);
    grad.addColorStop(0, '#01699e');
    grad.addColorStop(0.25, '#0284c7');
    grad.addColorStop(0.55, '#0ea5e9');
    grad.addColorStop(0.88, '#0284c7');
    grad.addColorStop(1, '#015885');
    g.fillStyle = grad;
    g.fillRect(x, 0, sw, 256);
    g.fillStyle = 'rgba(0, 35, 65, 0.45)';
    g.fillRect(x, 0, 2, 256);
    bg.fillStyle = '#252525';
    bg.fillRect(x, 0, 3, 256);
    // Subtle bolts along hoop bands
    [48, 206].forEach((ry) => {
      g.fillStyle = 'rgba(255,255,255,0.45)';
      g.beginPath();
      g.arc(x + sw * 0.5, ry, 2.5, 0, Math.PI * 2);
      g.fill();
    });
  }
  return {
    map: setupCanvasTex(c, 1, 1, true),
    bumpMap: setupCanvasTex(b, 1, 1, false)
  };
}

function createWaterlineTileTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#e0f2fe';
  g.fillRect(0, 0, 256, 64);
  const palette = ['#0284c7', '#0ea5e9', '#0369a1', '#38bdf8'];
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 16; x++) {
      g.fillStyle = palette[(x * 3 + y * 5) % palette.length];
      g.fillRect(x * 16 + 1, y * 16 + 1, 14, 14);
    }
  }
  return setupCanvasTex(c, 12, 1, true);
}

const woodPlankTex = createWoodPlankTexture();
const patioTex = createStonePatioTexture();
const grassTex = createGrassTexture();
const palmBarkTex = createPalmBarkTexture();
const barrelStaveTex = createBarrelStaveTexture();
const waterlineTex = createWaterlineTileTexture();

// Outer tropical lawn at deck level, with a hole cut out for the pool
const groundShape = new THREE.Shape();
groundShape.absarc(0, 0, 80, 0, Math.PI * 2, false);
const poolHole = new THREE.Path();
poolHole.moveTo(-16.7, 11.6);
poolHole.lineTo(-16.7, -14.6);
poolHole.lineTo(16.7, -14.6);
poolHole.lineTo(16.7, 11.6);
poolHole.closePath();
groundShape.holes.push(poolHole);
const groundGeo = new THREE.ShapeGeometry(groundShape, 48);
groundGeo.rotateX(-Math.PI / 2);
const ground = new THREE.Mesh(groundGeo, new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.94 }));
ground.position.y = DECK_Y - 0.015;
ground.receiveShadow = true;
scene.add(ground);

// Warm sandstone poolside patio apron around the pool
const patioShape = new THREE.Shape();
const pX = 22.8;
const pZTop = 16.5;
const pZBot = -19.0;
patioShape.moveTo(-pX, pZTop);
patioShape.lineTo(pX, pZTop);
patioShape.lineTo(pX, pZBot);
patioShape.lineTo(-pX, pZBot);
patioShape.closePath();
const patioHole = new THREE.Path();
patioHole.moveTo(-16.7, 11.6);
patioHole.lineTo(-16.7, -14.6);
patioHole.lineTo(16.7, -14.6);
patioHole.lineTo(16.7, 11.6);
patioHole.closePath();
patioShape.holes.push(patioHole);
const patioGeo = new THREE.ShapeGeometry(patioShape);
patioGeo.rotateX(-Math.PI / 2);
const patio = new THREE.Mesh(
  patioGeo,
  new THREE.MeshStandardMaterial({ map: patioTex, roughness: 0.72, metalness: 0.02 })
);
patio.position.y = DECK_Y;
patio.receiveShadow = true;
scene.add(patio);

// Animated underwater caustics injected into standard materials
const causticUniforms = { uTime: { value: 0 } };
function addCaustics(material, strength = 1.0) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uCausticTime = causticUniforms.uTime;
    shader.uniforms.uCausticStrength = { value: strength };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCausticWorld;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvCausticWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uCausticTime;
uniform float uCausticStrength;
varying vec3 vCausticWorld;
float causticLayer(vec2 uv, float t) {
  vec2 p = mod(uv * 6.28318, 6.28318) - 250.0;
  vec2 i = p;
  float c = 1.0;
  float inten = 0.005;
  for (int n = 0; n < 4; n++) {
    float tt = t * (1.0 - (3.5 / float(n + 1)));
    i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / inten), p.y / (cos(i.y + tt) / inten)));
  }
  c /= 4.0;
  c = 1.17 - pow(c, 1.4);
  return clamp(pow(abs(c), 8.0), 0.0, 2.0);
}`)
      .replace('#include <opaque_fragment>', `float cDepth = smoothstep(0.05, -0.45, vCausticWorld.y);
float cPattern = causticLayer(vCausticWorld.xz * 0.16, uCausticTime * 0.55) * 0.6
               + causticLayer(vCausticWorld.xz * 0.27 + 3.7, uCausticTime * 0.7) * 0.4;
outgoingLight += vec3(0.75, 0.95, 1.0) * cPattern * uCausticStrength * cDepth * 1.6;
#include <opaque_fragment>`);
  };
}

function createTileTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#e9fbff';
  g.fillRect(0, 0, 256, 256);
  for (let ty = 0; ty < 4; ty++) {
    for (let tx = 0; tx < 4; tx++) {
      const shade = 0.93 + Math.random() * 0.07;
      g.fillStyle = `rgb(${Math.round(150 * shade)}, ${Math.round(222 * shade)}, ${Math.round(242 * shade)})`;
      g.fillRect(tx * 64 + 2, ty * 64 + 2, 60, 60);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}

// Pool basin floor (tiled, with animated caustics)
const floorTex = createTileTexture();
floorTex.repeat.set(10, 8);
const poolFloorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.42 });
addCaustics(poolFloorMat, 1.0);
const poolFloor = new THREE.Mesh(new THREE.BoxGeometry(31, 0.4, 24), poolFloorMat);
poolFloor.position.set(0, POOL_FLOOR_Y - 0.2, 1.5);
poolFloor.receiveShadow = true;
scene.add(poolFloor);

// Pool coping border walls (stone textured) + mosaic waterline trim
const copingTex = createStonePatioTexture();
copingTex.repeat.set(8, 1);
const copingMat = new THREE.MeshStandardMaterial({ map: copingTex, color: '#f8f5ee', roughness: 0.42 });
addCaustics(copingMat, 0.7);
const borderConfigs = [
  { size: [33.4, 2.0, 1.6], pos: [0, -0.8, -10.8] },
  { size: [33.4, 2.0, 1.6], pos: [0, -0.8, 13.8] },
  { size: [1.6, 2.0, 26.2], pos: [-15.9, -0.8, 1.5] },
  { size: [1.6, 2.0, 26.2], pos: [15.9, -0.8, 1.5] }
];
borderConfigs.forEach(({ size, pos }) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(...size), copingMat);
  m.position.set(...pos);
  m.castShadow = true;
  m.receiveShadow = true;
  scene.add(m);
});

const waterlineMat = new THREE.MeshStandardMaterial({ map: waterlineTex, roughness: 0.25, metalness: 0.1 });
const mosaicBands = [
  { size: [30.2, 0.42, 0.06], pos: [0, -0.05, -9.97] },
  { size: [30.2, 0.42, 0.06], pos: [0, -0.05, 12.97] },
  { size: [0.06, 0.42, 23.0], pos: [-15.07, -0.05, 1.5] },
  { size: [0.06, 0.42, 23.0], pos: [15.07, -0.05, 1.5] }
];
mosaicBands.forEach(({ size, pos }) => {
  const b = new THREE.Mesh(new THREE.BoxGeometry(...size), waterlineMat);
  b.position.set(...pos);
  scene.add(b);
});

// =========================================================
// Ultra Water Surface: GPU waves, planar reflection, refraction,
// depth absorption, sun glints and foam
// =========================================================
const POOL_W = 30.8;
const POOL_D = 23.6;
const MAX_RIPPLES = 24;

const reflRT = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType });
const refrRT = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType });
const reflTextureMatrix = new THREE.Matrix4();
const rippleUniformArray = Array.from({ length: MAX_RIPPLES }, () => new THREE.Vector4(0, 0, 99, 0));

// Procedural tileable normal map for fine surface ripples (no external textures)
function createWaterNormalTexture() {
  const size = 256;
  const heights = new Float32Array(size * size);
  const waves = [];
  for (let i = 0; i < 20; i++) {
    const kx = Math.round((Math.random() - 0.5) * 18);
    const ky = Math.round((Math.random() - 0.5) * 18);
    if (kx === 0 && ky === 0) continue;
    waves.push({ kx, ky, amp: 1 / Math.hypot(kx, ky), phase: Math.random() * Math.PI * 2 });
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      const v = (y / size) * Math.PI * 2;
      let h = 0;
      for (const w of waves) h += w.amp * Math.sin(w.kx * u + w.ky * v + w.phase);
      heights[y * size + x] = h;
    }
  }
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const strength = 5.0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const hL = heights[y * size + ((x - 1 + size) % size)];
      const hR = heights[y * size + ((x + 1) % size)];
      const hD = heights[((y - 1 + size) % size) * size + x];
      const hU = heights[((y + 1) % size) * size + x];
      let nx = (hL - hR) * strength;
      let ny = (hD - hU) * strength;
      let nz = 1;
      const len = Math.hypot(nx, ny, nz);
      nx /= len;
      ny /= len;
      nz /= len;
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      img.data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      img.data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      img.data[idx + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}

const waterUniforms = {
  tReflection: { value: reflRT.texture },
  tRefraction: { value: refrRT.texture },
  tNormal: { value: createWaterNormalTexture() },
  textureMatrix: { value: reflTextureMatrix },
  uTime: { value: 0 },
  uRipples: { value: rippleUniformArray },
  uRippleCount: { value: 0 },
  uScreenSize: { value: new THREE.Vector2(1, 1) },
  uSunDir: { value: sunDir.clone() },
  uSunColor: { value: new THREE.Color('#fff4d6') },
  uFloorY: { value: POOL_FLOOR_Y }
};

const waterVertexShader = /* glsl */ `
  #define MAX_RIPPLES ${MAX_RIPPLES}
  uniform float uTime;
  uniform vec4 uRipples[MAX_RIPPLES];
  uniform int uRippleCount;
  uniform mat4 textureMatrix;
  varying vec4 vReflCoord;
  varying vec3 vWorldPos;
  varying vec3 vNormalW;
  varying float vCrest;

  const float WALL_XN = -15.1;
  const float WALL_XP = 15.1;
  const float WALL_ZN = -10.0;
  const float WALL_ZP = 13.0;

  float rippleAt(vec2 p, vec2 c, float age, float strength) {
    float d = distance(p, c);
    float x = d - age * 6.5;
    float env = exp(-x * x * 0.7) * max(0.0, 1.0 - age / 2.6);
    return strength * env * sin(x * 3.4) * 0.32 / (1.0 + d * 0.12);
  }

  float heightAt(vec2 p) {
    float h = sin(p.x * 0.33 + uTime * 1.7) * 0.055
            + cos(p.y * 0.41 + uTime * 1.35) * 0.045
            + sin((p.x + p.y) * 0.77 + uTime * 2.4) * 0.022
            + sin((p.x - p.y * 0.6) * 1.3 - uTime * 3.1) * 0.012;
    for (int i = 0; i < MAX_RIPPLES; i++) {
      if (i >= uRippleCount) break;
      vec4 r = uRipples[i];
      h += rippleAt(p, r.xy, r.z, r.w);
      // Mirror-image sources so ripples rebound off the 4 pool walls
      float wr = r.w * 0.55;
      h += rippleAt(p, vec2(2.0 * WALL_XN - r.x, r.y), r.z, wr);
      h += rippleAt(p, vec2(2.0 * WALL_XP - r.x, r.y), r.z, wr);
      h += rippleAt(p, vec2(r.x, 2.0 * WALL_ZN - r.y), r.z, wr);
      h += rippleAt(p, vec2(r.x, 2.0 * WALL_ZP - r.y), r.z, wr);
    }
    return h;
  }

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vReflCoord = textureMatrix * wp;
    const float e = 0.1;
    float h = heightAt(wp.xz);
    float hx = heightAt(wp.xz + vec2(e, 0.0));
    float hz = heightAt(wp.xz + vec2(0.0, e));
    vNormalW = normalize(vec3(-(hx - h) / e, 1.0, -(hz - h) / e));
    vCrest = h;
    wp.y += h;
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const waterFragmentShader = /* glsl */ `
  uniform sampler2D tReflection;
  uniform sampler2D tRefraction;
  uniform sampler2D tNormal;
  uniform vec2 uScreenSize;
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uFloorY;
  varying vec4 vReflCoord;
  varying vec3 vWorldPos;
  varying vec3 vNormalW;
  varying float vCrest;

  void main() {
    // Three scrolling layers of fine ripples
    vec2 uvA = vWorldPos.xz * 0.085 + vec2(uTime * 0.021, uTime * 0.015);
    vec2 uvB = vWorldPos.xz * 0.19 + vec2(-uTime * 0.018, uTime * 0.027);
    vec2 uvC = vWorldPos.xz * 0.47 + vec2(uTime * 0.04, -uTime * 0.031);
    vec3 nA = texture2D(tNormal, uvA).xyz * 2.0 - 1.0;
    vec3 nB = texture2D(tNormal, uvB).xyz * 2.0 - 1.0;
    vec3 nC = texture2D(tNormal, uvC).xyz * 2.0 - 1.0;
    vec2 detail = nA.xy * 0.5 + nB.xy * 0.35 + nC.xy * 0.15;

    vec3 toCam = cameraPosition - vWorldPos;
    vec3 V = normalize(toCam);
    float distFade = clamp(length(toCam) / 60.0, 0.0, 1.0);
    vec3 N = normalize(vNormalW + vec3(detail.x, 0.0, detail.y) * mix(0.45, 0.18, distFade));
    float NdV = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = 0.02 + 0.98 * pow(1.0 - NdV, 5.0);

    // Planar reflection, distorted by the waves
    vec2 reflUV = vReflCoord.xy / vReflCoord.w + N.xz * 0.05;
    vec3 reflection = texture2D(tReflection, reflUV).rgb;

    // Screen-space refraction of the pool floor and walls
    vec2 screenUV = gl_FragCoord.xy / uScreenSize;
    vec2 refrUV = clamp(screenUV - N.xz * 0.04, 0.001, 0.999);
    vec3 refraction = texture2D(tRefraction, refrUV).rgb;

    // Beer-Lambert absorption along the refracted ray -> deeper = bluer
    vec3 R = refract(-V, N, 1.0 / 1.333);
    float pathLen = (vWorldPos.y - uFloorY) / max(-R.y, 0.2);
    vec3 absorb = exp(-vec3(0.6, 0.13, 0.085) * pathLen);
    vec3 scatter = vec3(0.01, 0.26, 0.36) * (1.0 - absorb.g);
    vec3 underwater = refraction * absorb + scatter;

    vec3 color = mix(underwater, reflection, fresnel);

    // Sun glints (HDR so they bloom)
    vec3 H = normalize(uSunDir + V);
    float NdH = max(dot(N, H), 0.0);
    color += uSunColor * (pow(NdH, 900.0) * 9.0 + pow(NdH, 120.0) * 0.5);

    // Foam on wave crests and along the pool walls
    float foamNoise = texture2D(tNormal, vWorldPos.xz * 0.6 + uTime * 0.05).x;
    float wallDist = min(min(15.1 - abs(vWorldPos.x), vWorldPos.z + 10.0), 13.0 - vWorldPos.z);
    float edgeFoam = (1.0 - smoothstep(0.0, 0.55, wallDist)) * smoothstep(0.35, 0.65, foamNoise);
    float crestFoam = smoothstep(0.16, 0.34, vCrest) * smoothstep(0.3, 0.7, foamNoise);
    float foam = clamp(edgeFoam * 0.75 + crestFoam, 0.0, 1.0);
    color = mix(color, vec3(1.6, 1.7, 1.75), foam);

    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const waterMat = new THREE.ShaderMaterial({
  uniforms: waterUniforms,
  vertexShader: waterVertexShader,
  fragmentShader: waterFragmentShader
});
const waterGeo = new THREE.PlaneGeometry(POOL_W, POOL_D, 168, 128);
waterGeo.rotateX(-Math.PI / 2);
const poolWater = new THREE.Mesh(waterGeo, waterMat);
poolWater.position.set(0, POOL_Y, 1.5);
poolWater.frustumCulled = false;
scene.add(poolWater);

const waveImpulses = [];
function addPoolRipple(x, z, strength = 0.55) {
  waveImpulses.push({ x, z, t: 0, strength, maxLife: 2.6 });
  if (waveImpulses.length > MAX_RIPPLES) waveImpulses.shift();
}

// Detailed Palm Trees (ringed bark, coconuts, 2-tier arched fronds)
function createPalmTree(x, z, scale = 1, lean = 0.15) {
  const g = new THREE.Group();
  g.position.set(x, DECK_Y, z);

  const trunkMat = new THREE.MeshStandardMaterial({ map: palmBarkTex, roughness: 0.9 });
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < 7; i++) {
    const rTop = 0.27 - i * 0.022;
    const rBot = 0.34 - i * 0.022;
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, 1.25, 10), trunkMat);
    const tilt = lean * (0.25 + i * 0.12);
    cx = Math.sin(i * 0.28) * lean * 2.4;
    cy = 0.6 + i * 1.08;
    seg.position.set(cx, cy, 0);
    seg.rotation.z = -tilt * 0.55;
    seg.castShadow = true;
    seg.receiveShadow = true;
    g.add(seg);
  }

  const crown = new THREE.Group();
  crown.position.set(cx + lean * 0.25, cy + 0.62, 0);

  // Cluster of coconuts beneath the fronds
  const coconutMat = new THREE.MeshStandardMaterial({ color: '#5c3415', roughness: 0.85 });
  [0, 2.1, 4.2].forEach((a) => {
    const nut = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), coconutMat);
    nut.position.set(Math.cos(a) * 0.34, -0.22, Math.sin(a) * 0.34);
    nut.castShadow = true;
    crown.add(nut);
  });

  // Two tiers of gracefully arched multi-segment palm fronds
  const leafMat = new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.66, side: THREE.DoubleSide });
  const leafBrightMat = new THREE.MeshStandardMaterial({ color: '#22c55e', roughness: 0.62, side: THREE.DoubleSide });
  const buildFrond = (len, droop, mat) => {
    const fg = new THREE.Group();
    const segs = 4;
    let fx = 0;
    let fy = 0;
    for (let s = 0; s < segs; s++) {
      const t = s / segs;
      const segLen = len / segs;
      const w = (1 - t * 0.7) * 0.68;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(segLen * 1.05, 0.06, w), mat);
      const pitch = 0.32 - t * droop;
      blade.position.set(fx + Math.cos(pitch) * segLen * 0.5, fy + Math.sin(pitch) * segLen * 0.5, 0);
      blade.rotation.z = pitch;
      blade.castShadow = true;
      fg.add(blade);
      fx += Math.cos(pitch) * segLen;
      fy += Math.sin(pitch) * segLen;
    }
    return fg;
  };

  for (let i = 0; i < 6; i++) {
    const pivot = new THREE.Group();
    pivot.rotation.y = (i / 6) * Math.PI * 2;
    pivot.add(buildFrond(4.0, 1.35, leafMat));
    crown.add(pivot);
  }
  for (let i = 0; i < 4; i++) {
    const pivot = new THREE.Group();
    pivot.rotation.y = (i / 4) * Math.PI * 2 + 0.4;
    const f = buildFrond(3.2, 0.85, leafBrightMat);
    f.position.y = 0.16;
    pivot.add(f);
    crown.add(pivot);
  }

  g.add(crown);
  g.scale.setScalar(scale);
  scene.add(g);
}

createPalmTree(-19.5, -8.5, 1.15, 0.18);
createPalmTree(19.6, -8.0, 1.08, -0.18);
createPalmTree(-19.8, 6.8, 0.96, 0.12);
createPalmTree(20.0, 7.8, 1.02, -0.14);

// Striped Beach Umbrellas + Wooden Sun Loungers with Towels
function createLounger(x, z, rotY, towelColor) {
  const g = new THREE.Group();
  g.position.set(x, DECK_Y, z);
  g.rotation.y = rotY;
  const woodMat = new THREE.MeshStandardMaterial({ map: woodPlankTex.map, bumpMap: woodPlankTex.bumpMap, bumpScale: 0.02, roughness: 0.72 });

  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.12, 2.2), woodMat);
  frame.position.y = 0.36;
  frame.castShadow = true;
  frame.receiveShadow = true;
  g.add(frame);

  // Backrest angled up
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.09, 0.85), woodMat);
  back.position.set(0, 0.62, -0.82);
  back.rotation.x = 0.62;
  back.castShadow = true;
  g.add(back);

  // Striped towel cushion
  const towelTex = createStripeTexture(towelColor, '#ffffff', 6);
  const towel = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.06, 1.55), new THREE.MeshStandardMaterial({ map: towelTex, roughness: 0.88 }));
  towel.position.set(0, 0.44, 0.2);
  towel.castShadow = true;
  g.add(towel);

  // Legs
  const legGeo = new THREE.BoxGeometry(0.1, 0.36, 0.1);
  [[-0.38, -0.88], [0.38, -0.88], [-0.38, 0.88], [0.38, 0.88]].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(legGeo, woodMat);
    leg.position.set(lx, 0.18, lz);
    leg.castShadow = true;
    g.add(leg);
  });
  scene.add(g);
}

function createUmbrella(x, z, color, loungerAngle = 0) {
  const g = new THREE.Group();
  g.position.set(x, DECK_Y, z);
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.38, 0.44, 0.2, 12),
    new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.6, metalness: 0.3 })
  );
  base.position.y = 0.1;
  base.castShadow = true;
  g.add(base);

  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.075, 0.085, 3.15, 10),
    new THREE.MeshStandardMaterial({ map: palmBarkTex, roughness: 0.72 })
  );
  pole.position.y = 1.6;
  pole.castShadow = true;
  g.add(pole);

  const canopyTex = createStripeTexture(color, '#ffffff', 10);
  const canopy = new THREE.Mesh(
    new THREE.ConeGeometry(2.15, 0.92, 16, 1, false),
    new THREE.MeshStandardMaterial({ map: canopyTex, roughness: 0.62, side: THREE.DoubleSide })
  );
  canopy.position.y = 3.2;
  canopy.castShadow = true;
  g.add(canopy);

  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), new THREE.MeshStandardMaterial({ color: '#fbbf24', metalness: 0.7, roughness: 0.25 }));
  finial.position.y = 3.68;
  g.add(finial);
  scene.add(g);

  // Pair a sun lounger beside each umbrella
  const lx = x + Math.cos(loungerAngle) * 1.45;
  const lz = z + Math.sin(loungerAngle) * 1.45;
  createLounger(lx, lz, -loungerAngle + Math.PI / 2, color);
}

createUmbrella(-18.8, -1.6, '#ff595e', 0.2);
createUmbrella(18.8, 0.2, '#facc15', Math.PI - 0.2);
createUmbrella(-13.2, -13.4, '#06b6d4', Math.PI * 0.5);
createUmbrella(13.2, -13.4, '#fb923c', Math.PI * 0.5);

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

const pillarMat = new THREE.MeshStandardMaterial({ color: '#0d9488', roughness: 0.36, metalness: 0.32 });
const deckMat = new THREE.MeshStandardMaterial({
  map: woodPlankTex.map,
  bumpMap: woodPlankTex.bumpMap,
  bumpScale: 0.04,
  roughness: 0.68
});
const deckTrimMat = new THREE.MeshStandardMaterial({ color: '#c2410c', roughness: 0.5, metalness: 0.15 });
const steelMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.72, roughness: 0.32 });
const railMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.32, metalness: 0.25 });
const trussMat = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.32, metalness: 0.38 });
const pipeMat = new THREE.MeshStandardMaterial({ color: '#0369a1', roughness: 0.28, metalness: 0.45 });
const nozzleMat = new THREE.MeshStandardMaterial({ color: '#fbbf24', roughness: 0.24, metalness: 0.6 });

// Main vertical pillars with bolted steel collars and caps
const pillarPositions = [
  [-7.2, -2.5, 8.6],
  [-3.2, -2.5, 11.2],
  [3.2, -2.5, 11.2],
  [7.2, -2.5, 8.6]
];
pillarPositions.forEach(([x, z, h]) => {
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, h + 1.6, 16), pillarMat);
  pillar.position.set(x, (h - 1.6) / 2, z);
  pillar.castShadow = true;
  pillar.receiveShadow = true;
  towerGroup.add(pillar);

  // Decorative steel collar rings at deck & waterline
  [0.12, 3.2, 6.2].forEach((cy) => {
    if (cy > h - 1.4) return;
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.24, 14), steelMat);
    collar.position.set(x, cy, z);
    towerGroup.add(collar);
  });

  // Top dome cap
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 10), nozzleMat);
  cap.position.set(x, h - 0.82, z);
  towerGroup.add(cap);
});

// Splash decks (wooden planks, trim beams, front & side railings)
function addDeck(x, y, z, w, d, withRail = true) {
  const deck = new THREE.Mesh(new THREE.BoxGeometry(w, 0.44, d), deckMat);
  deck.position.set(x, y, z);
  deck.castShadow = true;
  deck.receiveShadow = true;
  towerGroup.add(deck);

  // Trim fascia beam around the edge
  const trim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, 0.18, d + 0.14), deckTrimMat);
  trim.position.set(x, y - 0.16, z);
  towerGroup.add(trim);

  if (withRail) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, 0.12), railMat);
    rail.position.set(x, y + 1.05, z + d / 2 - 0.12);
    towerGroup.add(rail);
    const midRail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, 0.08), railMat);
    midRail.position.set(x, y + 0.56, z + d / 2 - 0.12);
    towerGroup.add(midRail);
    for (let rx = -w / 2 + 0.25; rx <= w / 2 - 0.25; rx += 0.9) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.08, 0.1), railMat);
      post.position.set(x + rx, y + 0.52, z + d / 2 - 0.12);
      towerGroup.add(post);
    }
    // Rear safety rail
    const backRail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, 0.12), railMat);
    backRail.position.set(x, y + 1.05, z - d / 2 + 0.12);
    towerGroup.add(backRail);
    for (let rx = -w / 2 + 0.25; rx <= w / 2 - 0.25; rx += 1.1) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.08, 0.1), railMat);
      post.position.set(x + rx, y + 0.52, z - d / 2 + 0.12);
      towerGroup.add(post);
    }
  }
}

addDeck(-5.4, 3.2, -2.5, 4.6, 3.2, true);
addDeck(5.4, 3.2, -2.5, 4.6, 3.2, true);
addDeck(0, 6.2, -1.6, 6.4, 3.6, false);

// Wooden deck ladders / stairs behind both slide decks
[-5.4, 5.4].forEach((lx) => {
  const lad = new THREE.Group();
  [-0.55, 0.55].forEach((ox) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 4.2, 0.12), steelMat);
    rail.position.set(lx + ox, 1.5, -4.55);
    rail.rotation.x = 0.28;
    rail.castShadow = true;
    lad.add(rail);
  });
  for (let s = 0; s < 8; s++) {
    const tread = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.08, 0.24), deckMat);
    tread.position.set(lx, 0.35 + s * 0.41, -4.98 + s * 0.12);
    tread.castShadow = true;
    lad.add(tread);
  }
  towerGroup.add(lad);
});

// Diagonal steel cross-bracing between main tower pillars
function addCrossBrace(x1, y1, x2, y2, z = -2.5) {
  addStrut(new THREE.Vector3(x1, y1, z), new THREE.Vector3(x2, y2, z), 0.11, steelMat);
  addStrut(new THREE.Vector3(x2, y1, z), new THREE.Vector3(x1, y2, z), 0.11, steelMat);
}

// Resort pennant bunting flags strung across the splash tower
function addBunting(p1, p2, sag = 0.85, count = 10) {
  const flagColors = ['#ff595e', '#ffca3a', '#8ac926', '#38bdf8', '#fb923c', '#ec4899'];
  const ropePts = [];
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const pt = new THREE.Vector3().lerpVectors(p1, p2, t);
    pt.y -= Math.sin(t * Math.PI) * sag;
    ropePts.push(pt);
  }
  const ropeCurve = new THREE.CatmullRomCurve3(ropePts);
  towerGroup.add(new THREE.Mesh(new THREE.TubeGeometry(ropeCurve, 20, 0.03, 6, false), railMat));
  const flagGeo = new THREE.ConeGeometry(0.24, 0.56, 3);
  flagGeo.rotateX(Math.PI);
  for (let i = 1; i < count; i++) {
    const pt = ropeCurve.getPointAt(i / count);
    const flag = new THREE.Mesh(flagGeo, new THREE.MeshStandardMaterial({ color: flagColors[i % flagColors.length], roughness: 0.65, side: THREE.DoubleSide }));
    flag.position.set(pt.x, pt.y - 0.28, pt.z);
    flag.castShadow = true;
    towerGroup.add(flag);
  }
}

addCrossBrace(-3.2, 0.5, 3.2, 5.8, -2.5);
addBunting(new THREE.Vector3(-7.2, 7.2, -2.5), new THREE.Vector3(-3.2, 9.6, -2.5), 0.7, 7);
addBunting(new THREE.Vector3(3.2, 9.6, -2.5), new THREE.Vector3(7.2, 7.2, -2.5), 0.7, 7);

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

// Animated pouring-water streams & slide water ribbon material
const streamMat = new THREE.ShaderMaterial({
  uniforms: { uTime: waterUniforms.uTime },
  transparent: true,
  depthWrite: false,
  vertexShader: /* glsl */ `
    uniform float uTime;
    varying vec2 vUv;
    varying vec3 vN;
    varying vec3 vV;
    void main() {
      vUv = uv;
      vec3 p = position;
      p.x += sin(p.y * 7.0 + uTime * 14.0) * 0.025;
      p.z += cos(p.y * 6.0 + uTime * 11.0) * 0.02;
      vec4 wp = modelMatrix * vec4(p, 1.0);
      vN = normalize(mat3(modelMatrix) * normal);
      vV = normalize(cameraPosition - wp.xyz);
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform float uTime;
    varying vec2 vUv;
    varying vec3 vN;
    varying vec3 vV;
    void main() {
      float flow = vUv.y * 6.0 + uTime * 5.0;
      float streak = 0.5 + 0.5 * sin(vUv.x * 62.83 + sin(flow * 1.7) * 1.5);
      float bands = 0.5 + 0.5 * sin(flow * 3.0 + vUv.x * 12.0);
      float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0);
      vec3 col = mix(vec3(0.45, 0.8, 1.0), vec3(1.0), streak * 0.5 + bands * 0.25 + fres * 0.6);
      float a = 0.42 + fres * 0.45 + streak * 0.13;
      gl_FragColor = vec4(col * 1.6, a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `
});

// =========================================================
// 3D Water-Wheel Water-Powered Warning Bell
// (overhead water jet → 8-paddle wooden wheel → cam striker → brass bell)
// =========================================================
const wheelCenter = new THREE.Vector3(4.55, 12.85, 0.25);
const bellMountPos = new THREE.Vector3(3.18, 13.68, 0.25);

// Cantilever steel mounting frame anchored to Huge Bucket's right A-frame
addStrut(new THREE.Vector3(2.65, 11.9, 0), new THREE.Vector3(4.55, 12.85, 0.25), 0.14, steelMat);
addStrut(new THREE.Vector3(2.65, 11.9, 0), new THREE.Vector3(3.18, 13.72, 0.25), 0.12, steelMat);
addStrut(new THREE.Vector3(2.95, 13.72, 0.25), new THREE.Vector3(3.95, 13.72, 0.25), 0.11, steelMat);
addStrut(new THREE.Vector3(3.85, 13.72, 0.25), new THREE.Vector3(3.85, 13.05, 0.25), 0.1, steelMat);

// Overhead blue water supply pipe & spout feeding the waterwheel paddles
addStrut(new THREE.Vector3(0, 14.95, -3.3), new THREE.Vector3(5.2, 14.95, -3.3), 0.12, pipeMat);
addStrut(new THREE.Vector3(5.2, 14.95, -3.3), new THREE.Vector3(5.2, 14.95, 0.25), 0.12, pipeMat);
addStrut(new THREE.Vector3(5.2, 14.95, 0.25), new THREE.Vector3(5.2, 14.32, 0.25), 0.12, pipeMat);
[new THREE.Vector3(5.2, 14.95, -3.3), new THREE.Vector3(5.2, 14.95, 0.25)].forEach((ep) => {
  const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), pipeMat);
  elbow.position.copy(ep);
  towerGroup.add(elbow);
});
const wheelNozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.14, 0.28, 12), nozzleMat);
wheelNozzle.position.set(5.2, 14.24, 0.25);
towerGroup.add(wheelNozzle);

// Animated pouring water jet driving the descending right-side paddles
const wheelStreamMesh = new THREE.Mesh(
  new THREE.CylinderGeometry(0.06, 0.095, 1.35, 12, 8, true),
  streamMat
);
wheelStreamMesh.position.set(5.2, 13.52, 0.25);
wheelStreamMesh.visible = false;
towerGroup.add(wheelStreamMesh);

// 8-Paddle Wooden & Brass Waterwheel (rotates around local Z so face is visible from front)
const wheelGroup = new THREE.Group();
wheelGroup.position.copy(wheelCenter);
towerGroup.add(wheelGroup);

const brassMat = new THREE.MeshStandardMaterial({
  color: '#fbbf24',
  emissive: '#92400e',
  emissiveIntensity: 0.12,
  metalness: 0.85,
  roughness: 0.22
});
const wheelWoodMat = new THREE.MeshStandardMaterial({
  map: woodPlankTex.map,
  bumpMap: woodPlankTex.bumpMap,
  bumpScale: 0.03,
  roughness: 0.65
});

// Twin wooden outer rims
[-0.2, 0.2].forEach((rz) => {
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.065, 10, 28), wheelWoodMat);
  rim.position.z = rz;
  rim.castShadow = true;
  wheelGroup.add(rim);
});

// Central steel axle & brass hub cap
const wheelAxle = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.68, 14), steelMat);
wheelAxle.rotation.x = Math.PI / 2;
wheelGroup.add(wheelAxle);
const wheelHubCap = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.56, 16), brassMat);
wheelHubCap.rotation.x = Math.PI / 2;
wheelGroup.add(wheelHubCap);

// 8 spokes + 8 angled wooden water-catching paddle scoops
for (let i = 0; i < 8; i++) {
  const ang = (i / 8) * Math.PI * 2;
  const spokePivot = new THREE.Group();
  spokePivot.rotation.z = ang;

  const spoke = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.09, 0.1), wheelWoodMat);
  spoke.castShadow = true;
  spokePivot.add(spoke);

  // Outer paddle scoop mounted near rim (angled to catch water from above)
  const paddle = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.075, 0.52), wheelWoodMat);
  paddle.position.set(0.92, 0, 0);
  paddle.rotation.z = 0.28;
  paddle.castShadow = true;
  spokePivot.add(paddle);

  wheelGroup.add(spokePivot);
}

// 2 brass cam pins mounted 180° apart to strike the bell hammer twice per revolution
[0, Math.PI].forEach((ang) => {
  const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.36, 10), brassMat);
  pin.rotation.x = Math.PI / 2;
  pin.position.set(Math.cos(ang) * 0.62, Math.sin(ang) * 0.62, 0.24);
  wheelGroup.add(pin);
});

// Cam-driven Striker Hammer pivoting between the waterwheel and the brass bell
const hammerPivot = new THREE.Group();
hammerPivot.position.set(3.85, 13.05, 0.25);
towerGroup.add(hammerPivot);

const hammerHub = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.22, 10), steelMat);
hammerHub.rotation.x = Math.PI / 2;
hammerPivot.add(hammerHub);

const hammerArm = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.07, 0.07), steelMat);
hammerArm.position.set(-0.26, 0.04, 0);
hammerPivot.add(hammerArm);

const hammerHead = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), brassMat);
hammerHead.position.set(-0.52, 0.06, 0);
hammerHead.castShadow = true;
hammerPivot.add(hammerHead);

// Swinging Brass Warning Bell
const bellPivot = new THREE.Group();
bellPivot.position.copy(bellMountPos);
towerGroup.add(bellPivot);

const bellProfile = [
  new THREE.Vector2(0.01, 0),
  new THREE.Vector2(0.22, -0.04),
  new THREE.Vector2(0.32, -0.2),
  new THREE.Vector2(0.38, -0.45),
  new THREE.Vector2(0.48, -0.78),
  new THREE.Vector2(0.64, -0.98),
  new THREE.Vector2(0.58, -1.0),
  new THREE.Vector2(0.42, -0.8),
  new THREE.Vector2(0.01, -0.08)
];
const bellMesh = new THREE.Mesh(new THREE.LatheGeometry(bellProfile, 28), brassMat);
bellMesh.castShadow = true;
bellPivot.add(bellMesh);

const bellYoke = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.22, 12), brassMat);
bellPivot.add(bellYoke);

const clapperPivot = new THREE.Group();
clapperPivot.position.set(0, -0.25, 0);
const clapperStem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.7, 8), steelMat);
clapperStem.position.y = -0.35;
const clapperBall = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 12), brassMat);
clapperBall.position.y = -0.72;
clapperPivot.add(clapperStem, clapperBall);
bellPivot.add(clapperPivot);

// Golden expanding sound-wave ring shown whenever the bell rings
const bellWaveMat = new THREE.MeshBasicMaterial({
  color: '#fde047',
  transparent: true,
  opacity: 0,
  blending: THREE.AdditiveBlending,
  depthWrite: false
});
const bellWaveRing = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.09, 10, 36), bellWaveMat);
bellWaveRing.position.set(bellMountPos.x, bellMountPos.y - 0.52, bellMountPos.z);
towerGroup.add(bellWaveRing);

let bellSwingAngle = 0;
let bellSwingVel = 0;
let bellWaveAge = 99;
let wheelDrive = 0; // 0 = off, 1.0 = steady warning (>=84%), 1.9 = rapid pre-fall countdown
let wheelAngle = 0;
let wheelAngVel = 0;
let wheelStrikeAccum = 0;
let hammerKick = 0;

function ringWarningBell() {
  sound.playBell();
  bellSwingVel = -9.5; // bell recoils left away from the right-side striker hammer
  bellWaveAge = 0;
  hammerKick = 1.0;
}

function updateWarningBell(dt) {
  // Show overhead water jet only while waterwheel is powered
  const powered = wheelDrive > 0;
  wheelStreamMesh.visible = powered;
  if (powered) {
    const jetScale = 0.8 + wheelDrive * 0.22;
    wheelStreamMesh.scale.set(jetScale, 1, jetScale);
    // Spin wheel clockwise (negative Z) so right-side paddles drop under the jet
    const targetSpeed = -wheelDrive * 3.6;
    wheelAngVel += (targetSpeed - wheelAngVel) * Math.min(1, dt * 4.5);

    // Spray glistening droplets off the wet spinning paddles
    if (Math.random() < 0.55) {
      spawnDrop(
        5.2 + (Math.random() - 0.5) * 0.45,
        12.55 + (Math.random() - 0.5) * 0.65,
        0.25 + (Math.random() - 0.5) * 0.35,
        0.8 + Math.random() * 1.4,
        -0.4 + Math.random() * 1.1,
        (Math.random() - 0.5) * 1.2,
        0.38,
        false
      );
    }
  } else {
    // Coast smoothly to a stop via bearing friction
    wheelAngVel *= Math.max(0, 1 - dt * 1.8);
    if (Math.abs(wheelAngVel) < 0.02) wheelAngVel = 0;
  }

  const deltaAngle = wheelAngVel * dt;
  wheelAngle += deltaAngle;
  wheelGroup.rotation.z = wheelAngle;

  // Each cam pin hits the hammer every half revolution (π radians)
  if (powered && Math.abs(wheelAngVel) > 0.4) {
    wheelStrikeAccum += Math.abs(deltaAngle);
    if (wheelStrikeAccum >= Math.PI) {
      wheelStrikeAccum -= Math.PI;
      ringWarningBell();
    }
  }

  // Striker hammer animation: cock back smoothly, snap onto bell rim on strike
  hammerKick = Math.max(0, hammerKick - dt * 4.2);
  const cockAmount = powered ? Math.pow((wheelStrikeAccum % Math.PI) / Math.PI, 2) * 0.38 : 0;
  const hammerAngle = hammerKick > 0.55 ? 0.14 : -cockAmount;
  hammerPivot.rotation.z += (hammerAngle - hammerPivot.rotation.z) * Math.min(1, dt * 22);

  // Damped pendulum swing for the brass bell + counter-swinging clapper
  const k = 42;
  const damp = 3.2;
  const acc = -k * bellSwingAngle - damp * bellSwingVel;
  bellSwingVel += acc * dt;
  bellSwingAngle += bellSwingVel * dt;
  bellPivot.rotation.z = bellSwingAngle;
  clapperPivot.rotation.z = -bellSwingAngle * 0.45;

  // Brighten brass slightly while ringing
  const ringGlow = bellWaveAge < 0.7 ? (1 - bellWaveAge / 0.7) * 0.65 : 0;
  brassMat.emissiveIntensity = 0.12 + ringGlow;

  // Expanding golden sound-wave halo (faces the camera)
  if (bellWaveAge < 0.75) {
    bellWaveAge += dt;
    const t = bellWaveAge / 0.75;
    bellWaveRing.quaternion.copy(camera.quaternion);
    bellWaveRing.scale.setScalar(0.85 + t * 2.8);
    bellWaveMat.opacity = (1 - t) * (1 - t) * 0.9;
  } else {
    bellWaveMat.opacity = 0;
  }
}

// Two Open-Channel Curved 3D Fiberglass Water Slides (U-trough + water ribbon + supports)
const slides = [];

function createOpenSlideGeometry(curve, segments = 40, arcSteps = 12, radius = 0.78, thickness = 0.1) {
  const positions = [];
  const uvs = [];
  const indices = [];
  const upWorld = new THREE.Vector3(0, 1, 0);
  const crossPts = []; // closed cross-section profile around U-channel

  // Inner arc (from right lip around bottom to left lip)
  for (let j = 0; j <= arcSteps; j++) {
    const a = -Math.PI * 0.08 - (j / arcSteps) * Math.PI * 0.84;
    crossPts.push([Math.cos(a) * radius, Math.sin(a) * radius]);
  }
  // Outer arc (from left lip back around bottom to right lip)
  for (let j = arcSteps; j >= 0; j--) {
    const a = -Math.PI * 0.08 - (j / arcSteps) * Math.PI * 0.84;
    crossPts.push([Math.cos(a) * (radius + thickness), Math.sin(a) * (radius + thickness)]);
  }
  const ringLen = crossPts.length;

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const pt = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, upWorld).normalize();
    const up = new THREE.Vector3().crossVectors(right, tangent).normalize();

    for (let j = 0; j < ringLen; j++) {
      const [cx, cy] = crossPts[j];
      const vx = pt.x + right.x * cx + up.x * cy;
      const vy = pt.y + right.y * cx + up.y * cy;
      const vz = pt.z + right.z * cx + up.z * cy;
      positions.push(vx, vy, vz);
      uvs.push(j / ringLen, t * 5);
    }
  }

  for (let i = 0; i < segments; i++) {
    const baseA = i * ringLen;
    const baseB = (i + 1) * ringLen;
    for (let j = 0; j < ringLen; j++) {
      const jNext = (j + 1) % ringLen;
      const a = baseA + j;
      const b = baseA + jNext;
      const c = baseB + jNext;
      const d = baseB + j;
      indices.push(a, c, b, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createSlideWaterRibbon(curve, segments = 36, halfW = 0.56, yOffset = -0.64) {
  const positions = [];
  const uvs = [];
  const indices = [];
  const upWorld = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const pt = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, upWorld).normalize();
    const up = new THREE.Vector3().crossVectors(right, tangent).normalize();

    const lx = pt.x - right.x * halfW + up.x * yOffset;
    const ly = pt.y - right.y * halfW + up.y * yOffset;
    const lz = pt.z - right.z * halfW + up.z * yOffset;
    const rx = pt.x + right.x * halfW + up.x * yOffset;
    const ry = pt.y + right.y * halfW + up.y * yOffset;
    const rz = pt.z + right.z * halfW + up.z * yOffset;
    positions.push(lx, ly, lz, rx, ry, rz);
    uvs.push(0, t * 4, 1, t * 4);
  }
  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function addSlide(points, color, accentColor, launchDeckPos) {
  const curve = new THREE.CatmullRomCurve3(points);
  const slideMat = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.16,
    metalness: 0.08,
    envMapIntensity: 1.25,
    side: THREE.DoubleSide
  });
  const trough = new THREE.Mesh(createOpenSlideGeometry(curve), slideMat);
  trough.castShadow = true;
  trough.receiveShadow = true;
  towerGroup.add(trough);

  // Flowing water ribbon inside the trough
  const ribbonMat = streamMat.clone();
  ribbonMat.side = THREE.DoubleSide;
  const ribbon = new THREE.Mesh(createSlideWaterRibbon(curve), ribbonMat);
  towerGroup.add(ribbon);

  // Fiberglass joint flange collars + support columns underneath the slide
  const flangeMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.25, metalness: 0.15 });
  const upWorld = new THREE.Vector3(0, 1, 0);
  [0.2, 0.45, 0.7, 0.92].forEach((t, idx) => {
    const pt = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, upWorld).normalize();
    const up = new THREE.Vector3().crossVectors(right, tangent).normalize();

    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.93, 0.065, 8, 18, Math.PI * 0.88), flangeMat);
    collar.position.copy(pt);
    const basis = new THREE.Matrix4().makeBasis(right, up, tangent);
    collar.quaternion.setFromRotationMatrix(basis);
    collar.rotateZ(Math.PI * 1.06);
    collar.castShadow = true;
    towerGroup.add(collar);

    // Steel support leg beneath the trough (anchored cleanly below outer shell)
    if (idx === 1 || idx === 2) {
      const colTop = pt.y - 0.96;
      const colH = Math.max(0.5, colTop - POOL_FLOOR_Y);
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, colH, 12), steelMat);
      col.position.set(pt.x, POOL_FLOOR_Y + colH / 2, pt.z);
      col.castShadow = true;
      towerGroup.add(col);
    }
  });

  // Safety entry arch at the top of the slide
  const startPt = curve.getPointAt(0.02);
  const startTan = curve.getTangentAt(0.02).normalize();
  const startRight = new THREE.Vector3().crossVectors(startTan, upWorld).normalize();
  const arch = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.11, 10, 20, Math.PI), flangeMat);
  arch.position.copy(startPt).add(new THREE.Vector3(0, 0.15, 0));
  arch.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(startRight, upWorld, startTan));
  arch.castShadow = true;
  towerGroup.add(arch);

  const sideSign = Math.sign(launchDeckPos.x) || 1;
  slides.push({
    curve,
    color,
    launchDeckPos: launchDeckPos.clone(),
    exitPoint: curve.getPointAt(1),
    exitDir: curve.getTangentAt(1).normalize(),
    queue: [],
    activeRider: null,
    launchCooldown: 0,
    queueSpots: [
      new THREE.Vector3(sideSign * 6.5, 3.42, -2.05),
      new THREE.Vector3(sideSign * 5.4, 3.42, -2.55),
      new THREE.Vector3(sideSign * 4.35, 3.42, -3.15)
    ]
  });
}

addSlide([
  new THREE.Vector3(-7.3, 3.85, -2.0),
  new THREE.Vector3(-10.1, 3.15, 0.4),
  new THREE.Vector3(-11.4, 1.75, 3.2),
  new THREE.Vector3(-11.8, 0.82, 6.4)
], '#facc15', '#ea580c', new THREE.Vector3(-6.4, 3.42, -2.1));

addSlide([
  new THREE.Vector3(7.3, 3.85, -2.0),
  new THREE.Vector3(10.1, 3.15, 0.4),
  new THREE.Vector3(11.4, 1.75, 3.2),
  new THREE.Vector3(11.8, 0.82, 6.4)
], '#22d3ee', '#0284c7', new THREE.Vector3(6.4, 3.42, -2.1));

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
// Helper: Build 3D Vortex-style Bucket Trio Stand
// (sky-blue pole, 3 radial arms, gooseneck pipes, 3 yellow flared cups)
// =========================================================
function createBucketTrioMesh(trio) {
  const root = new THREE.Group();
  root.position.set(trio.pos.x, 0, trio.pos.z);

  const blueMat = new THREE.MeshStandardMaterial({
    color: '#5aa0f2',
    roughness: 0.22,
    metalness: 0.25,
    envMapIntensity: 1.25
  });
  const baseMat = new THREE.MeshStandardMaterial({
    color: '#3b6fd8',
    roughness: 0.3,
    metalness: 0.22
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: trio.color,
    roughness: 0.28,
    metalness: 0.2
  });

  // Domed royal-blue base anchored to the pool floor
  const baseDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.68, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.52),
    baseMat
  );
  baseDome.scale.set(1, 0.72, 1);
  baseDome.position.y = POOL_FLOOR_Y;
  baseDome.castShadow = true;
  baseDome.receiveShadow = true;
  root.add(baseDome);

  // Tall glossy sky-blue central pole
  const poleH = trio.armY - POOL_FLOOR_Y;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, poleH, 16), blueMat);
  pole.position.y = POOL_FLOOR_Y + poleH / 2;
  pole.castShadow = true;
  pole.receiveShadow = true;
  root.add(pole);

  // Station-colored collar ring just below the 3-way hub (links stand to HUD card)
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.22, 16), accentMat);
  collar.position.y = trio.armY - 0.32;
  root.add(collar);

  // Rounded 3-way top hub
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.26, 0.44, 16), blueMat);
  hub.position.y = trio.armY;
  hub.castShadow = true;
  root.add(hub);
  const hubCap = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 10), blueMat);
  hubCap.position.y = trio.armY + 0.22;
  hubCap.scale.y = 0.5;
  root.add(hubCap);

  // Shared yellow flared cup profile (matching vor-0103_bucket-trio.png)
  const cupProfile = [
    new THREE.Vector2(0.01, -0.52),
    new THREE.Vector2(0.2, -0.5),
    new THREE.Vector2(0.29, -0.4),
    new THREE.Vector2(0.36, -0.15),
    new THREE.Vector2(0.47, 0.24),
    new THREE.Vector2(0.56, 0.5),
    new THREE.Vector2(0.61, 0.53),
    new THREE.Vector2(0.56, 0.56),
    new THREE.Vector2(0.49, 0.48),
    new THREE.Vector2(0.32, -0.36),
    new THREE.Vector2(0.01, -0.44)
  ];
  const cupGeo = new THREE.LatheGeometry(cupProfile, 24);
  const armLen = 1.52;
  const cupWaterGeo = new THREE.CylinderGeometry(0.41, 0.16, 1.0, 16);
  const cupWaterMat = new THREE.MeshStandardMaterial({
    color: '#38bdf8',
    emissive: '#0284c7',
    emissiveIntensity: 0.2,
    roughness: 0.04,
    envMapIntensity: 1.6,
    transparent: true,
    opacity: 0.88
  });

  const cups = [];
  const initialFills = [0.32, 0.68, 0.94];
  const cupRates = [0.135, 0.125, 0.148];

  for (let k = 0; k < 3; k++) {
    const armAngle = trio.baseRot + k * ((Math.PI * 2) / 3);
    const armGroup = new THREE.Group();
    armGroup.position.y = trio.armY;
    armGroup.rotation.y = armAngle;
    root.add(armGroup);

    // Horizontal radial arm pointing along +X
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.125, armLen, 12), blueMat);
    arm.rotation.z = Math.PI / 2;
    arm.position.x = armLen / 2;
    arm.castShadow = true;
    armGroup.add(arm);

    // Curved gooseneck water-feed pipe arching over the bucket mouth
    const gooseCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.86, 0.06, 0),
      new THREE.Vector3(1.18, 1.08, 0),
      new THREE.Vector3(1.48, 1.24, 0),
      new THREE.Vector3(1.66, 0.92, 0)
    ]);
    const goose = new THREE.Mesh(new THREE.TubeGeometry(gooseCurve, 18, 0.048, 8, false), blueMat);
    goose.castShadow = true;
    armGroup.add(goose);

    // Animated water stream pouring from gooseneck into the yellow cup
    const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.055, 0.72, 10, 8, true), streamMat);
    stream.position.set(1.66, 0.56, 0);
    armGroup.add(stream);

    // Pivoting golden-yellow flared bucket at arm end (tips outward around local Z)
    const cupPivot = new THREE.Group();
    cupPivot.position.set(armLen + 0.18, -0.02, 0);
    armGroup.add(cupPivot);

    const cupMat = new THREE.MeshStandardMaterial({
      color: '#fbbf24',
      roughness: 0.18,
      metalness: 0.08,
      envMapIntensity: 1.35,
      side: THREE.DoubleSide
    });
    const cupMesh = new THREE.Mesh(cupGeo, cupMat);
    cupMesh.castShadow = true;
    cupMesh.receiveShadow = true;
    cupPivot.add(cupMesh);

    // Yellow pivot boss/nut on the front face of the cup
    const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.18, 10), cupMat);
    nut.rotation.x = Math.PI / 2;
    nut.position.set(0, -0.04, 0.42);
    cupPivot.add(nut);

    // Interior rising water surface
    const waterMesh = new THREE.Mesh(cupWaterGeo, cupWaterMat);
    waterMesh.position.y = -0.44;
    waterMesh.scale.set(1, 0.01, 1);
    cupPivot.add(waterMesh);

    // Invisible click hitbox carrying { bucketId, cupIndex }
    const hitMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.72, 0.52, 1.32, 12),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitMesh.userData.bucketId = trio.id;
    hitMesh.userData.cupIndex = k;
    cupPivot.add(hitMesh);
    bucketHitMeshes.push(hitMesh);

    cups.push({
      index: k,
      armGroup,
      pivot: cupPivot,
      bodyMat: cupMat,
      waterMesh,
      streamMesh: stream,
      fill: initialFills[(k + trio.id) % 3],
      fillRate: cupRates[(k + trio.id) % 3],
      state: 'filling',
      angle: 0,
      angVel: 0
    });
  }

  return { root, cups };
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

  // Outer giant flared barrel shell (ribbed stave texture + bump)
  const bodyMat = new THREE.MeshStandardMaterial({
    map: barrelStaveTex.map,
    bumpMap: barrelStaveTex.bumpMap,
    bumpScale: 0.08,
    roughness: 0.24,
    metalness: 0.22,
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
    emissiveIntensity: 0.18,
    roughness: 0.04,
    envMapIntensity: 1.6,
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
// Bucket Definitions: 4 Vortex Bucket Trios (Individual) + 1 Huge
// =========================================================
const bucketHitMeshes = [];
const buckets = [
  {
    id: 1,
    name: 'Trio #1',
    shape: 'trio',
    isHuge: false,
    color: '#ff595e',
    accent: '#fbbf24',
    pos: new THREE.Vector3(-7.6, 0, 2.2),
    armY: 6.2,
    baseRot: 0.35,
    splashCenter: new THREE.Vector3(-7.6, POOL_Y, 2.6),
    splashRadius: 3.4,
    fill: 0.5,
    valveOpen: true,
    autoTip: false, // Individually controlled by player
    state: 'filling',
    cups: [],
    basePoints: 100
  },
  {
    id: 2,
    name: 'Trio #2',
    shape: 'trio',
    isHuge: false,
    color: '#ffca3a',
    accent: '#fde68a',
    pos: new THREE.Vector3(-4.1, 0, 6.4),
    armY: 5.2,
    baseRot: 0.85,
    splashCenter: new THREE.Vector3(-4.1, POOL_Y, 6.4),
    splashRadius: 3.4,
    fill: 0.72,
    valveOpen: true,
    autoTip: false,
    state: 'filling',
    cups: [],
    basePoints: 110
  },
  {
    id: 3,
    name: 'Trio #3',
    shape: 'trio',
    isHuge: false,
    color: '#8ac926',
    accent: '#bef264',
    pos: new THREE.Vector3(4.1, 0, 6.4),
    armY: 5.2,
    baseRot: 0.2,
    splashCenter: new THREE.Vector3(4.1, POOL_Y, 6.4),
    splashRadius: 3.4,
    fill: 0.4,
    valveOpen: true,
    autoTip: false,
    state: 'filling',
    cups: [],
    basePoints: 110
  },
  {
    id: 4,
    name: 'Trio #4',
    shape: 'trio',
    isHuge: false,
    color: '#ff924c',
    accent: '#fdba74',
    pos: new THREE.Vector3(7.6, 0, 2.2),
    armY: 6.2,
    baseRot: 0.7,
    splashCenter: new THREE.Vector3(7.6, POOL_Y, 2.6),
    splashRadius: 3.4,
    fill: 0.62,
    valveOpen: true,
    autoTip: false,
    state: 'filling',
    cups: [],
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
    warningTimer: 0,
    warningRingStep: 0,
    state: 'filling',
    angle: 0,
    angVel: 0,
    basePoints: 450
  }
];

buckets.forEach((b) => {
  if (!b.isHuge) {
    const built = createBucketTrioMesh(b);
    scene.add(built.root);
    b.root = built.root;
    b.cups = built.cups;

    // Color-matched splash zone target ring on the pool surface
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(b.splashRadius - 0.26, b.splashRadius, 36),
      new THREE.MeshBasicMaterial({ color: b.color, transparent: true, opacity: 0.42, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(b.splashCenter.x, POOL_Y + 0.06, b.splashCenter.z);
    scene.add(ring);
    b.zoneRing = ring;
  } else {
    const built = createHugeBucketMesh();
    built.root.position.copy(b.pos);
    built.hitMesh.userData.bucketId = b.id;
    bucketHitMeshes.push(built.hitMesh);
    towerGroup.add(built.root);

    b.root = built.root;
    b.pivot = built.pivot;
    b.bodyMat = built.bodyMat;
    b.waterMesh = built.waterMesh;

    const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 2.8, 24, 16, true), streamMat);
    stream.position.set(0, b.pos.y + 1.05, 0);
    towerGroup.add(stream);
    b.streamMesh = stream;
  }
});

// =========================================================
// 3D Instanced Water Particle System (900 droplets)
// =========================================================
const MAX_PARTICLES = prefersReducedMotion ? 320 : 900;
const dropGeo = new THREE.SphereGeometry(0.15, 10, 8);
const dropMat = new THREE.MeshStandardMaterial({
  color: '#e8f8ff',
  emissive: '#5cc8ff',
  emissiveIntensity: 0.18,
  roughness: 0.03,
  metalness: 0.0,
  envMapIntensity: 2.2,
  transparent: true,
  opacity: 0.78,
  depthWrite: false
});
const particleMesh = new THREE.InstancedMesh(dropGeo, dropMat, MAX_PARTICLES);
particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
particleMesh.frustumCulled = false;
scene.add(particleMesh);

const dummy = new THREE.Object3D();
const UP_AXIS = new THREE.Vector3(0, 1, 0);
const tmpVel = new THREE.Vector3();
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

// Foam rings that spread on the pool surface where water lands
const MAX_FOAM = 64;
const foamMesh = new THREE.InstancedMesh(
  new THREE.RingGeometry(0.55, 1.0, 40).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
  MAX_FOAM
);
foamMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
foamMesh.frustumCulled = false;
const tmpColor = new THREE.Color();
for (let i = 0; i < MAX_FOAM; i++) foamMesh.setColorAt(i, tmpColor.setRGB(0, 0, 0));
scene.add(foamMesh);
const foamPool = Array.from({ length: MAX_FOAM }, () => ({ active: false, x: 0, z: 0, age: 0, life: 1, size: 1 }));
let foamCursor = 0;

function spawnFoamRing(x, z, size = 1, life = 1.2) {
  const f = foamPool[foamCursor];
  foamCursor = (foamCursor + 1) % MAX_FOAM;
  f.active = true;
  f.x = x;
  f.z = z;
  f.age = 0;
  f.life = life;
  f.size = size;
}

// Soft spray mist puffs above heavy impacts
function createSoftDotTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.4, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const MAX_MIST = 220;
const mistPos = new Float32Array(MAX_MIST * 3);
const mistCol = new Float32Array(MAX_MIST * 4);
for (let i = 0; i < MAX_MIST; i++) mistPos[i * 3 + 1] = -100;
const mistGeo = new THREE.BufferGeometry();
mistGeo.setAttribute('position', new THREE.BufferAttribute(mistPos, 3).setUsage(THREE.DynamicDrawUsage));
mistGeo.setAttribute('color', new THREE.BufferAttribute(mistCol, 4).setUsage(THREE.DynamicDrawUsage));
const mistPoints = new THREE.Points(
  mistGeo,
  new THREE.PointsMaterial({
    size: 2.4,
    map: createSoftDotTexture(),
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    sizeAttenuation: true
  })
);
mistPoints.frustumCulled = false;
scene.add(mistPoints);
const mistPool = Array.from({ length: MAX_MIST }, () => ({ active: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 1 }));
let mistCursor = 0;

function spawnMist(x, y, z, count = 1, spread = 0.6) {
  for (let k = 0; k < count; k++) {
    const m = mistPool[mistCursor];
    mistCursor = (mistCursor + 1) % MAX_MIST;
    m.active = true;
    m.x = x + (Math.random() - 0.5) * spread;
    m.y = y;
    m.z = z + (Math.random() - 0.5) * spread;
    m.vx = (Math.random() - 0.5) * 1.2;
    m.vy = 0.4 + Math.random() * 0.8;
    m.vz = (Math.random() - 0.5) * 1.2;
    m.age = 0;
    m.life = 1.2 + Math.random() * 1.2;
  }
}

function updateFoamAndMist(dt) {
  for (let i = 0; i < MAX_FOAM; i++) {
    const f = foamPool[i];
    dummy.quaternion.identity();
    if (f.active) {
      f.age += dt;
      if (f.age >= f.life) f.active = false;
    }
    if (!f.active) {
      dummy.position.set(0, -100, 0);
      dummy.scale.setScalar(0.001);
      foamMesh.setColorAt(i, tmpColor.setRGB(0, 0, 0));
    } else {
      const t = f.age / f.life;
      const s = f.size * (0.35 + t * 1.25);
      dummy.position.set(f.x, POOL_Y + 0.13, f.z);
      dummy.scale.set(s, 1, s);
      const a = (1 - t) * (1 - t) * 0.75;
      foamMesh.setColorAt(i, tmpColor.setRGB(a, a, a));
    }
    dummy.updateMatrix();
    foamMesh.setMatrixAt(i, dummy.matrix);
  }
  foamMesh.instanceMatrix.needsUpdate = true;
  if (foamMesh.instanceColor) foamMesh.instanceColor.needsUpdate = true;

  for (let i = 0; i < MAX_MIST; i++) {
    const m = mistPool[i];
    if (!m.active) continue;
    m.age += dt;
    const t = m.age / m.life;
    if (t >= 1) {
      m.active = false;
      mistCol[i * 4 + 3] = 0;
      mistPos[i * 3 + 1] = -100;
      continue;
    }
    m.vx *= 0.97;
    m.vz *= 0.97;
    m.vy = m.vy * 0.96 + 0.25 * dt;
    m.x += m.vx * dt;
    m.y += m.vy * dt;
    m.z += m.vz * dt;
    mistPos[i * 3] = m.x;
    mistPos[i * 3 + 1] = m.y;
    mistPos[i * 3 + 2] = m.z;
    mistCol[i * 4] = 1;
    mistCol[i * 4 + 1] = 1;
    mistCol[i * 4 + 2] = 1;
    mistCol[i * 4 + 3] = Math.sin(t * Math.PI) * 0.32;
  }
  mistGeo.attributes.position.needsUpdate = true;
  mistGeo.attributes.color.needsUpdate = true;
}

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
// Detailed 3D Character Builder (Guests & Slide Riders)
// =========================================================
const guests = [];
const slideRiders = [];
const ringColors = ['#ff595e', '#ffca3a', '#8ac926', '#ff924c', '#a855f7', '#ec4899'];
const hairColors = ['#1f2937', '#78350f', '#b45309', '#d97706', '#0f172a', '#991b1b'];
const skinColors = ['#fde68a', '#f6c89f', '#d99b6c', '#a16641'];

function createPersonMesh({ suitColor, ringColor = null, skinColor, hairColor, withLegs = false }) {
  const g = new THREE.Group();
  const bodyRoot = new THREE.Group();
  g.add(bodyRoot);

  if (ringColor) {
    const rTex = createStripeTexture(ringColor, '#ffffff', 8);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.46, 0.17, 12, 22),
      new THREE.MeshStandardMaterial({ map: rTex, roughness: 0.25, metalness: 0.08 })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.09;
    ring.castShadow = true;
    g.add(ring);
  }

  // Swimsuit torso (subtle stripes)
  const torsoMat = new THREE.MeshStandardMaterial({
    map: createStripeTexture(suitColor, '#ffffff', 4),
    roughness: 0.5
  });
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.25, 0.58, 12), torsoMat);
  torso.position.y = 0.38;
  torso.castShadow = true;
  bodyRoot.add(torso);

  // Skin neck/shoulders
  const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.62 });

  // Articulated arms (pivot at shoulders so they wave & cheer on slides!)
  const armGeo = new THREE.CylinderGeometry(0.068, 0.06, 0.44, 8);
  armGeo.translate(0, -0.18, 0);
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.26, 0.6, 0);
  const leftMesh = new THREE.Mesh(armGeo, skinMat);
  leftMesh.castShadow = true;
  leftArm.add(leftMesh);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.26, 0.6, 0);
  const rightMesh = new THREE.Mesh(armGeo, skinMat);
  rightMesh.castShadow = true;
  rightArm.add(rightMesh);
  bodyRoot.add(leftArm, rightArm);

  // Optional articulated legs (straight down while queueing, extended forward while sliding!)
  const legs = [];
  if (withLegs) {
    const legGeo = new THREE.CylinderGeometry(0.075, 0.062, 0.46, 8);
    legGeo.translate(0, -0.2, 0);
    [-0.11, 0.11].forEach((lx) => {
      const leg = new THREE.Mesh(legGeo, skinMat);
      leg.position.set(lx, 0.22, 0);
      leg.castShadow = true;
      bodyRoot.add(leg);
      legs.push(leg);
    });
  }

  // Head + hair cap + eyes
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 14, 12), skinMat);
  head.position.y = 0.9;
  head.castShadow = true;
  bodyRoot.add(head);

  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.258, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
    new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.7 })
  );
  hair.position.set(0, 0.92, -0.02);
  hair.castShadow = true;
  bodyRoot.add(hair);

  const eyeMat = new THREE.MeshBasicMaterial({ color: '#0f172a' });
  [-0.085, 0.085].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 6), eyeMat);
    eye.position.set(ex, 0.91, 0.22);
    bodyRoot.add(eye);
  });

  return { group: g, bodyRoot, leftArm, rightArm, legs };
}

function createGuest(i) {
  const person = createPersonMesh({
    suitColor: ringColors[(i + 2) % ringColors.length],
    ringColor: ringColors[i % ringColors.length],
    skinColor: skinColors[i % skinColors.length],
    hairColor: hairColors[i % hairColors.length],
    withLegs: false
  });
  const startX = -10 + (i / 9) * 20;
  const startZ = 3.6 + (i % 3) * 2.5;
  person.group.position.set(startX, POOL_Y, startZ);
  scene.add(person.group);

  guests.push({
    mesh: person.group,
    leftArm: person.leftArm,
    rightArm: person.rightArm,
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

// Create 3 riders per slide (6 total): ONLY 1 slides at a time, others queue up on the deck
function createSlideRiders() {
  const riderColors = ['#ef4444', '#a855f7', '#06b6d4', '#f97316', '#ec4899', '#22c55e'];
  slides.forEach((slide, sIdx) => {
    slide.launchCooldown = sIdx === 0 ? 0.4 : 1.8; // stagger initial launches
    for (let r = 0; r < 3; r++) {
      const idx = sIdx * 3 + r;
      const person = createPersonMesh({
        suitColor: riderColors[idx % riderColors.length],
        ringColor: null,
        skinColor: skinColors[(idx + 1) % skinColors.length],
        hairColor: hairColors[(idx + 2) % hairColors.length],
        withLegs: true
      });
      const spot = slide.queueSpots[r];
      person.group.position.copy(spot);
      scene.add(person.group);
      const rider = {
        slide,
        mesh: person.group,
        bodyRoot: person.bodyRoot,
        leftArm: person.leftArm,
        rightArm: person.rightArm,
        legs: person.legs,
        state: 'queued',
        timer: 0,
        t: 0,
        driftPos: new THREE.Vector3(),
        driftVel: new THREE.Vector3(),
        phase: Math.random() * Math.PI * 2
      };
      slide.queue.push(rider);
      slideRiders.push(rider);
    }
  });
}

createSlideRiders();

const _riderPt = new THREE.Vector3();
const _riderTan = new THREE.Vector3();
const _queueDir = new THREE.Vector3();

function setRiderLegs(rider, rotX) {
  rider.legs.forEach((leg) => {
    leg.rotation.x = rotX;
  });
}

function updateSlideRiders(dt) {
  // Enforce strictly 1 active rider per slide; everyone else queues up on the launch deck
  slides.forEach((slide) => {
    slide.launchCooldown = Math.max(0, slide.launchCooldown - dt);

    // Update riders standing/advancing in the queue
    slide.queue.forEach((rider, qIdx) => {
      const spot = slide.queueSpots[Math.min(qIdx, slide.queueSpots.length - 1)];
      _queueDir.subVectors(spot, rider.mesh.position);
      const flatDist = Math.hypot(_queueDir.x, _queueDir.z);

      rider.mesh.visible = true;
      rider.bodyRoot.rotation.set(0, 0, 0);
      setRiderLegs(rider, 0); // standing upright in line

      if (flatDist > 0.04) {
        const step = Math.min(flatDist, 2.4 * dt);
        rider.mesh.position.x += (_queueDir.x / flatDist) * step;
        rider.mesh.position.z += (_queueDir.z / flatDist) * step;
        rider.mesh.position.y = spot.y + Math.abs(Math.sin(time * 10 + rider.phase)) * 0.08;
        rider.mesh.rotation.set(0, Math.atan2(_queueDir.x, _queueDir.z), 0);
        // Walking arm swing
        rider.leftArm.rotation.z = 0.25;
        rider.rightArm.rotation.z = -0.25;
      } else {
        rider.mesh.position.x = spot.x;
        rider.mesh.position.z = spot.z;
        const eagerness = qIdx === 0 ? 0.14 : 0.05;
        rider.mesh.position.y = spot.y + Math.abs(Math.sin(time * (qIdx === 0 ? 6 : 3.2) + rider.phase)) * eagerness;
        // Face toward the slide entrance
        const faceTarget = qIdx === 0 ? slide.exitPoint : slide.queueSpots[qIdx - 1];
        rider.mesh.rotation.set(0, Math.atan2(faceTarget.x - spot.x, faceTarget.z - spot.z), 0);
        if (qIdx === 0 && slide.activeRider === null) {
          rider.leftArm.rotation.z = -0.4;
          rider.rightArm.rotation.z = -2.3 + Math.sin(time * 8 + rider.phase) * 0.3;
        } else {
          rider.leftArm.rotation.z = -0.18;
          rider.rightArm.rotation.z = 0.18;
        }
      }
    });

    // Launch the front rider ONLY when the slide is completely clear
    if (slide.activeRider === null && slide.launchCooldown <= 0 && slide.queue.length > 0) {
      const front = slide.queue[0];
      const frontSpot = slide.queueSpots[0];
      const readyDist = Math.hypot(front.mesh.position.x - frontSpot.x, front.mesh.position.z - frontSpot.z);
      if (readyDist < 0.15) {
        slide.queue.shift();
        slide.activeRider = front;
        front.state = 'sliding';
        front.t = 0;
      }
    }
  });

  // Update riders currently sliding or splashing down
  slideRiders.forEach((rider) => {
    const { slide } = rider;
    if (rider.state === 'sliding') {
      // Accelerate down the slippery wet flume
      const speed = 0.34 + rider.t * 0.48;
      rider.t += speed * dt;
      const clampedT = Math.min(1, rider.t);
      slide.curve.getPointAt(clampedT, _riderPt);
      slide.curve.getTangentAt(clampedT, _riderTan);

      rider.mesh.position.set(_riderPt.x, _riderPt.y - 0.54, _riderPt.z);
      rider.mesh.rotation.set(0, Math.atan2(_riderTan.x, _riderTan.z), 0);
      // Lean back joyfully inside the U-channel trough with legs extended forward
      rider.bodyRoot.rotation.set(-0.52, 0, 0);
      setRiderLegs(rider, -Math.PI * 0.42);
      // Both arms thrown straight up in excitement!
      rider.leftArm.rotation.z = -2.75 + Math.sin(time * 16 + rider.phase) * 0.22;
      rider.rightArm.rotation.z = 2.75 - Math.sin(time * 16 + rider.phase) * 0.22;

      // Trailing splash spray behind the rider
      if (Math.random() < 0.7) {
        spawnDrop(
          _riderPt.x + (Math.random() - 0.5) * 0.35,
          _riderPt.y - 0.42,
          _riderPt.z + (Math.random() - 0.5) * 0.35,
          -_riderTan.x * 1.4 + (Math.random() - 0.5) * 2.2,
          1.2 + Math.random() * 1.4,
          -_riderTan.z * 1.4 + (Math.random() - 0.5) * 2.2,
          0.42,
          false
        );
      }

      if (rider.t >= 1) {
        // Big splashdown into the pool — slide is now clear for next queued rider!
        slide.activeRider = null;
        slide.launchCooldown = 0.55;
        rider.state = 'splashdown';
        rider.timer = 2.2;
        rider.driftPos.set(slide.exitPoint.x, POOL_Y - 0.15, slide.exitPoint.z);
        rider.driftVel.set(slide.exitDir.x * 3.1, 0, slide.exitDir.z * 3.1);
        addPoolRipple(slide.exitPoint.x, slide.exitPoint.z, 1.05);
        spawnFoamRing(slide.exitPoint.x, slide.exitPoint.z, 1.5, 1.3);
        spawnMist(slide.exitPoint.x, POOL_Y + 0.45, slide.exitPoint.z, 4, 0.9);
        for (let k = 0; k < 14; k++) {
          spawnDrop(
            slide.exitPoint.x + (Math.random() - 0.5) * 0.6,
            POOL_Y + 0.25,
            slide.exitPoint.z + (Math.random() - 0.5) * 0.6,
            (Math.random() - 0.5) * 5.2,
            2.4 + Math.random() * 3.4,
            slide.exitDir.z * 2.2 + (Math.random() - 0.5) * 4.2,
            0.55 + Math.random() * 0.3,
            false
          );
        }
      }
    } else if (rider.state === 'splashdown') {
      rider.timer -= dt;
      rider.driftVel.multiplyScalar(0.95);
      rider.driftPos.addScaledVector(rider.driftVel, dt);
      rider.mesh.position.set(
        rider.driftPos.x,
        POOL_Y - 0.22 + Math.sin(time * 4 + rider.phase) * 0.08,
        Math.min(11.8, rider.driftPos.z)
      );
      rider.bodyRoot.rotation.set(0, 0, 0);
      setRiderLegs(rider, 0);
      rider.leftArm.rotation.z = -2.0 + Math.sin(time * 10 + rider.phase) * 0.35;
      rider.rightArm.rotation.z = 2.0 - Math.sin(time * 10 + rider.phase) * 0.35;

      if (rider.timer <= 0) {
        // Rejoin the back of the queue on the deck
        rider.state = 'queued';
        slide.queue.push(rider);
        const backSpot = slide.queueSpots[Math.min(slide.queue.length - 1, slide.queueSpots.length - 1)];
        rider.mesh.position.copy(backSpot);
      }
    }
  });
}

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
  if (b.valveWheel) {
    b.valveWheel.rotation.y += b.valveOpen ? Math.PI * 0.75 : -Math.PI * 0.75;
  }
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

const _cupWorldPos = new THREE.Vector3();
const _cupOutDir = new THREE.Vector3();

function spawnCupSplashStream(cup, amount) {
  cup.pivot.getWorldPosition(_cupWorldPos);
  cup.armGroup.getWorldDirection(_cupOutDir);
  // Arm extends along its local +X, so compute outward direction properly
  _cupOutDir.set(1, 0, 0).applyQuaternion(cup.armGroup.getWorldQuaternion(dummy.quaternion)).normalize();
  const count = Math.ceil(amount * 14);
  for (let i = 0; i < count; i++) {
    const jitterX = (Math.random() - 0.5) * 0.48;
    const jitterZ = (Math.random() - 0.5) * 0.48;
    const outSpeed = 2.0 + Math.random() * 1.9;
    spawnDrop(
      _cupWorldPos.x + _cupOutDir.x * 0.42 + jitterX * 0.5,
      _cupWorldPos.y + 0.16,
      _cupWorldPos.z + _cupOutDir.z * 0.42 + jitterZ * 0.5,
      _cupOutDir.x * outSpeed + jitterX * 1.4,
      0.5 + Math.random() * 1.3,
      _cupOutDir.z * outSpeed + jitterZ * 1.4,
      0.42 + Math.random() * 0.35,
      false
    );
  }
}

function tipBucket(b, cupIndex = null) {
  if (b.isHuge) {
    if (b.state === 'tipping' || b.state === 'warning') return;
    // Huge Bucket #5 spins up its water-wheel powered brass bell before falling
    b.fill = Math.max(b.fill, 0.45);
    b.state = 'warning';
    b.warningTimer = 2.0;
    wheelDrive = 1.9;
    wheelAngVel = -5.8;
    wheelStrikeAccum = 0;
    ringWarningBell();
    return;
  }

  // Vortex Bucket Trio: tip either a single clicked yellow cup or all 3 cups
  const targets = cupIndex !== null ? [b.cups[cupIndex]].filter(Boolean) : b.cups;
  let tippedAny = false;
  let avgFill = 0;

  targets.forEach((cup) => {
    if (cup.state === 'tipping') return;
    if (cup.fill < 0.25) cup.fill = 0.4;
    avgFill += cup.fill;
    cup.state = 'tipping';
    cup.angVel = 3.8;
    tippedAny = true;
  });

  if (!tippedAny) return;
  avgFill /= targets.length;
  awardTrioSplash(b, avgFill, targets.length > 1 ? 1 : 0.55);
}

function awardTrioSplash(b, fillSnapshot, scaleFactor = 1) {
  sound.playSplash(false);
  addPoolRipple(b.splashCenter.x, b.splashCenter.z, 0.72 * scaleFactor + 0.2);

  let soakedNow = 0;
  guests.forEach((guest) => {
    const dx = guest.x - b.splashCenter.x;
    const dz = guest.z - b.splashCenter.z;
    if (Math.hypot(dx, dz) <= b.splashRadius && guest.soakedCooldown <= 0) {
      soakedNow++;
      guest.jumpTimer = 0.9;
      guest.soakedCooldown = 0.85;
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
    const gained = Math.round(b.basePoints * fillFactor * scaleFactor * soakedNow * (combo * 0.5));
    sound.playScore(combo);
    addScore(
      gained,
      new THREE.Vector3(b.splashCenter.x, 2.6, b.splashCenter.z),
      false,
      `+${gained} (${soakedNow} soaked!)`
    );
    const huge = buckets[4];
    if (huge.state === 'filling') {
      huge.fill = Math.min(1, huge.fill + soakedNow * 0.045);
    }
  } else {
    const splashPts = Math.round(25 * fillSnapshot * scaleFactor);
    addScore(splashPts, new THREE.Vector3(b.splashCenter.x, 2.0, b.splashCenter.z), false, `Splash +${splashPts}`);
  }
}

function executeBucketDump(b) {
  if (b.state === 'tipping') return;
  if (b.fill < 0.25) b.fill = 0.35; // allow playful partial splash even when nearly empty
  const fillSnapshot = b.fill;
  b.state = 'tipping';
  b.angVel = b.isHuge ? 2.2 : 3.2;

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
    const { bucketId, cupIndex } = hits[0].object.userData;
    const b = buckets.find((x) => x.id === bucketId);
    if (b) tipBucket(b, cupIndex !== undefined ? cupIndex : null);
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
  } else if (e.key.toLowerCase() === 'q') {
    qualityBtn.click();
  }
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  applyQualityLevel(qualityLevel);
});

// =========================================================
// Update Loop
// =========================================================
function updateBuckets(dt) {
  let hugeWarning = false;

  buckets.forEach((b) => {
    if (!b.isHuge) {
      // Update all 3 glossy yellow cups on this Vortex Bucket Trio
      let maxFill = 0;
      let anyTipping = false;
      const isHovered = hoveredBucketId === b.id;

      b.cups.forEach((cup) => {
        cup.streamMesh.visible = b.valveOpen && cup.state === 'filling';

        if (cup.state === 'filling') {
          if (b.valveOpen) cup.fill = Math.min(1, cup.fill + cup.fillRate * dt);
          const lean = Math.max(0, (cup.fill - 0.72) / 0.28);
          const wobble = cup.fill > 0.88 ? Math.sin(time * 22 + b.id + cup.index) * 0.05 * lean : 0;
          cup.angle += (lean * 0.24 + wobble - cup.angle) * Math.min(1, dt * 8);

          // Overflow sparkles if manual cup sits at 100%
          if (!b.autoTip && cup.fill >= 1 && b.valveOpen && Math.random() < 0.14) {
            spawnCupSplashStream(cup, 0.1);
          }

          if (cup.fill >= 1 && b.autoTip) {
            tipBucket(b, cup.index);
          }
        } else if (cup.state === 'tipping') {
          anyTipping = true;
          const maxAng = 1.98;
          cup.angVel += 12.0 * dt;
          cup.angle += cup.angVel * dt;

          if (cup.angle > 0.3 && cup.fill > 0) {
            const drained = Math.min(cup.fill, 1.55 * dt);
            cup.fill -= drained;
            spawnCupSplashStream(cup, drained * 9.5);
          }

          if (cup.angle >= maxAng) {
            cup.angle = maxAng;
            cup.angVel *= -0.18;
            if (cup.fill <= 0.02) {
              cup.fill = 0;
              cup.state = 'returning';
            }
          }
        } else if (cup.state === 'returning') {
          const acc = -22 * cup.angle - 5.4 * cup.angVel;
          cup.angVel += acc * dt;
          cup.angle += cup.angVel * dt;
          if (Math.abs(cup.angle) < 0.05 && Math.abs(cup.angVel) < 0.08) {
            cup.angle = 0;
            cup.angVel = 0;
            cup.state = 'filling';
          }
        }

        // Negative Z rotation tips the cup outward away from the pole
        cup.pivot.rotation.z = -cup.angle;
        const h = Math.max(0.01, cup.fill * 0.9);
        cup.waterMesh.scale.y = h;
        cup.waterMesh.position.y = -0.44 + h / 2;

        cup.bodyMat.emissive.set(isHovered ? '#ffffff' : '#000000');
        cup.bodyMat.emissiveIntensity = isHovered ? 0.18 : 0;
        if (cup.fill > maxFill) maxFill = cup.fill;
      });

      b.fill = maxFill;
      b.state = anyTipping ? 'tipping' : 'filling';

      if (b.zoneRing) {
        const ready = b.fill >= 0.98 && !b.autoTip && !anyTipping;
        b.zoneRing.material.opacity = ready ? 0.55 + Math.sin(time * 9 + b.id) * 0.28 : 0.32;
        const sc = ready ? 1.0 + Math.sin(time * 7 + b.id) * 0.06 : 1.0;
        b.zoneRing.scale.set(sc, sc, 1);
      }

      const ref = bucketCardRefs.get(b.id);
      if (ref) {
        const pct = Math.round(b.fill * 100);
        ref.pct.textContent = `${pct}%`;
        ref.bar.style.width = `${pct}%`;
        ref.card.classList.toggle('is-ready', b.fill >= 0.98 && !anyTipping);
      }
      return;
    }

    // Update HUGE Bucket #5
    wheelDrive = 0;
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
      const targetAngle = lean * 0.24 + wobble;
      b.angle += (targetAngle - b.angle) * Math.min(1, dt * 8);

      // Turn on waterwheel jet once Huge Bucket reaches 84%
      if (b.fill >= 0.84) {
        hugeWarning = true;
        wheelDrive = 1.0;
      }

      if (b.fill >= 1 && b.autoTip) {
        tipBucket(b);
      }
    } else if (b.state === 'warning') {
      hugeWarning = true;
      wheelDrive = 1.9;
      b.warningTimer -= dt;

      // Lean forward at the tipping edge with anticipation shudder
      const targetAngle = 0.34 + Math.sin(time * 28) * 0.04;
      b.angle += (targetAngle - b.angle) * Math.min(1, dt * 10);

      // Spill a few teaser droplets off the front rim before the big fall
      if (Math.random() < 0.45) {
        spawnDrop(
          b.pos.x + (Math.random() - 0.5) * 3.0,
          b.pos.y + 1.4,
          b.pos.z + 2.2,
          (Math.random() - 0.5) * 1.6,
          0.4,
          1.4 + Math.random() * 0.8,
          0.55,
          false
        );
      }

      if (b.warningTimer <= 0) {
        executeBucketDump(b);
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
      ref.card.classList.toggle('is-warning', b.isHuge && (b.fill >= 0.84 || b.state === 'warning' || b.state === 'tipping'));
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
      if (Math.random() < (p.huge ? 0.12 : 0.08)) {
        spawnFoamRing(p.x, p.z, p.huge ? 1.3 : 0.7, p.huge ? 1.4 : 0.9);
      }
      if (Math.random() < (p.huge ? 0.08 : 0.03)) {
        spawnMist(p.x, POOL_Y + 0.3, p.z, 1, 0.6);
      }
      p.active = false;
      dummy.position.set(0, -100, 0);
      dummy.quaternion.identity();
      dummy.scale.setScalar(0.001);
    } else {
      // Stretch droplets along their velocity so falling water reads as streaks
      const speed = Math.hypot(p.vx, p.vy, p.vz);
      dummy.position.set(p.x, p.y, p.z);
      if (speed > 0.001) {
        tmpVel.set(p.vx / speed, p.vy / speed, p.vz / speed);
        dummy.quaternion.setFromUnitVectors(UP_AXIS, tmpVel);
      }
      const stretch = 1 + Math.min(speed * 0.09, 2.6);
      dummy.scale.set(p.scale, p.scale * stretch, p.scale);
    }
    dummy.updateMatrix();
    particleMesh.setMatrixAt(i, dummy.matrix);
  }
  particleMesh.instanceMatrix.needsUpdate = true;
}

function updatePoolWaves(dt) {
  // Waves are computed on the GPU; here we only age ripple sources and upload them.
  for (let i = waveImpulses.length - 1; i >= 0; i--) {
    waveImpulses[i].t += dt;
    if (waveImpulses[i].t > waveImpulses[i].maxLife) {
      waveImpulses.splice(i, 1);
    }
  }
  const n = Math.min(waveImpulses.length, MAX_RIPPLES);
  for (let i = 0; i < n; i++) {
    const w = waveImpulses[i];
    rippleUniformArray[i].set(w.x, w.z, w.t, w.strength);
  }
  waterUniforms.uRippleCount.value = n;
  waterUniforms.uTime.value = time;
  causticUniforms.uTime.value = time;
}

function updateGuests(dt) {
  guests.forEach((guest) => {
    if (guest.soakedCooldown > 0) guest.soakedCooldown -= dt;
    if (guest.jumpTimer > 0) {
      guest.jumpTimer -= dt;
      const hop = Math.abs(Math.sin(guest.jumpTimer * 10)) * 1.15;
      guest.mesh.position.y = POOL_Y + hop;
      guest.mesh.rotation.y += dt * 9;
      if (guest.leftArm && guest.rightArm) {
        guest.leftArm.rotation.z = -2.6 + Math.sin(time * 22) * 0.3;
        guest.rightArm.rotation.z = 2.6 - Math.sin(time * 22) * 0.3;
      }
    } else {
      guest.mesh.position.y = POOL_Y + Math.sin(time * 2.6 + guest.phase) * 0.07;
      if (guest.leftArm && guest.rightArm) {
        guest.leftArm.rotation.z = -0.35 + Math.sin(time * 3 + guest.phase) * 0.12;
        guest.rightArm.rotation.z = 0.35 - Math.sin(time * 3 + guest.phase) * 0.12;
      }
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
// Rendering Pipeline: reflection + refraction passes, bloom,
// Ultra / High modes and automatic quality adjustment
// =========================================================
const QUALITY_LEVELS = [
  { name: 'Ultra', pixelRatio: 1.5, reflScale: 0.5, bloom: true },
  { name: 'Ultra (auto-reduced)', pixelRatio: 1.25, reflScale: 0.5, bloom: true },
  { name: 'High', pixelRatio: 1.25, reflScale: 0.4, bloom: false },
  { name: 'High (auto-reduced)', pixelRatio: 1.0, reflScale: 0.35, bloom: false }
];
let qualityMode = 'ultra';
let qualityLevel = 0;
let currentFps = 60;
let fpsFrames = 0;
let fpsTime = 0;
let lowWindows = 0;
let highWindows = 0;
let adaptiveWarmup = 4.0; // ignore shader-compile hitches right after load

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.3, 0.55, 2.4);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

const drawSize = new THREE.Vector2();
function applyQualityLevel(level) {
  qualityLevel = level;
  const q = QUALITY_LEVELS[level];
  const pr = Math.min(window.devicePixelRatio || 1, q.pixelRatio);
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setPixelRatio(pr);
  renderer.setSize(w, h);
  composer.setPixelRatio(pr);
  composer.setSize(w, h);
  renderer.getDrawingBufferSize(drawSize);
  waterUniforms.uScreenSize.value.copy(drawSize);
  reflRT.setSize(Math.max(256, Math.round(drawSize.x * q.reflScale)), Math.max(256, Math.round(drawSize.y * q.reflScale)));
  refrRT.setSize(Math.max(256, Math.round(drawSize.x * 0.5)), Math.max(256, Math.round(drawSize.y * 0.5)));
  bloomPass.enabled = q.bloom;
  updateQualityUI();
}

function updateQualityUI() {
  if (qualityBtn) {
    qualityBtn.textContent = qualityMode === 'ultra' ? '✨ Ultra' : '⚡ High';
    qualityBtn.setAttribute('aria-pressed', String(qualityMode === 'ultra'));
  }
  if (fpsBadge) {
    fpsBadge.textContent = `${Math.round(currentFps)} fps · ${QUALITY_LEVELS[qualityLevel].name}`;
  }
}

if (qualityBtn) {
  qualityBtn.addEventListener('click', () => {
    qualityMode = qualityMode === 'ultra' ? 'high' : 'ultra';
    lowWindows = 0;
    highWindows = 0;
    adaptiveWarmup = 2.0;
    applyQualityLevel(qualityMode === 'ultra' ? 0 : 2);
  });
}

// iPad Air is fanless: if it throttles, quietly lower resolution / bloom first.
function updateAdaptiveQuality(realDt) {
  if (realDt > 0.5) return; // tab was hidden; ignore
  if (adaptiveWarmup > 0) {
    adaptiveWarmup -= realDt;
    return;
  }
  fpsFrames++;
  fpsTime += realDt;
  if (fpsTime < 1.5) return;
  currentFps = fpsFrames / fpsTime;
  fpsFrames = 0;
  fpsTime = 0;
  const minLevel = qualityMode === 'ultra' ? 0 : 2;
  if (currentFps < 50) {
    lowWindows++;
    highWindows = 0;
  } else if (currentFps > 57) {
    highWindows++;
    lowWindows = 0;
  } else {
    lowWindows = 0;
    highWindows = 0;
  }
  if (lowWindows >= 2 && qualityLevel < QUALITY_LEVELS.length - 1) {
    lowWindows = 0;
    applyQualityLevel(qualityLevel + 1);
  } else if (highWindows >= 6 && qualityLevel > minLevel) {
    highWindows = 0;
    applyQualityLevel(qualityLevel - 1);
  }
  updateQualityUI();
}

const reflCamera = new THREE.PerspectiveCamera();
const reflClipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -POOL_Y + 0.05); // keep y >= surface
const refrClipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), POOL_Y + 0.35); // keep y <= surface
const _camPos = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();

function updateReflectionCamera() {
  camera.updateMatrixWorld();
  _camPos.setFromMatrixPosition(camera.matrixWorld);
  camera.getWorldDirection(_camDir);
  _camUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
  reflCamera.position.set(_camPos.x, 2 * POOL_Y - _camPos.y, _camPos.z);
  _camDir.y = -_camDir.y;
  _camUp.y = -_camUp.y;
  reflCamera.up.copy(_camUp);
  reflCamera.lookAt(_lookTarget.copy(reflCamera.position).add(_camDir));
  reflCamera.updateMatrixWorld();
  reflCamera.projectionMatrix.copy(camera.projectionMatrix);
  reflCamera.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
  reflTextureMatrix.set(
    0.5, 0.0, 0.0, 0.5,
    0.0, 0.5, 0.0, 0.5,
    0.0, 0.0, 0.5, 0.5,
    0.0, 0.0, 0.0, 1.0
  );
  reflTextureMatrix.multiply(reflCamera.projectionMatrix);
  reflTextureMatrix.multiply(reflCamera.matrixWorldInverse);
}

function renderFrame() {
  updateReflectionCamera();
  poolWater.visible = false;
  foamMesh.visible = false;
  mistPoints.visible = false;

  // 1) Mirror view above the water surface
  renderer.clippingPlanes = [reflClipPlane];
  renderer.setRenderTarget(reflRT);
  renderer.render(scene, reflCamera);

  // 2) Everything below the surface, for refraction
  renderer.clippingPlanes = [refrClipPlane];
  renderer.setRenderTarget(refrRT);
  renderer.render(scene, camera);

  renderer.clippingPlanes = [];
  renderer.setRenderTarget(null);
  poolWater.visible = true;
  foamMesh.visible = true;
  mistPoints.visible = true;

  // 3) Final frame (shadows refreshed once per frame here)
  renderer.shadowMap.needsUpdate = true;
  if (bloomPass.enabled) {
    composer.render();
  } else {
    renderer.render(scene, camera);
  }
}

applyQualityLevel(0);

// =========================================================
// Main Animation Loop
// =========================================================
let lastTime = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const realDt = (now - lastTime) / 1000;
  const dt = Math.min(0.05, realDt);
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
    updateWarningBell(dt);
    updateParticles(dt);
    updateFoamAndMist(dt);
    updatePoolWaves(dt);
    updateGuests(dt);
    updateSlideRiders(dt);
  }

  updateAdaptiveQuality(realDt);
  renderFrame();
}

requestAnimationFrame(animate);
