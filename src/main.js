import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { setupControls } from './controls.js';
import { LightingSystem } from './lighting.js';
import { exportPNG } from './exporter.js';

// --- Scene setup ---
const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 1000);
camera.position.set(0, 2, 5);

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  alpha: true,
  preserveDrawingBuffer: true,
});
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.2;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setClearColor(0x1a1a1a, 1);

document.getElementById('canvas-container').appendChild(renderer.domElement);

// --- Controls ---
const controls = setupControls(camera, renderer.domElement);

// --- Lighting ---
const lighting = new LightingSystem(scene);

// --- Model loader ---
const gltfLoader = new GLTFLoader();
const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.6/');
gltfLoader.setDRACOLoader(dracoLoader);

let currentModel = null;

function showLoading(show) {
  document.getElementById('loading').classList.toggle('active', show);
}

function centerModel(object) {
  const box = new THREE.Box3().setFromObject(object);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());

  object.position.sub(center);

  const maxDim = Math.max(size.x, size.y, size.z);
  const scale = 3 / maxDim;
  object.scale.setScalar(scale);

  // Recompute after scaling
  const newBox = new THREE.Box3().setFromObject(object);
  const newCenter = newBox.getCenter(new THREE.Vector3());
  controls.target.copy(newCenter);
  controls.update();

  // Position camera to fit
  const distance = maxDim * scale * 2;
  camera.position.set(newCenter.x + distance * 0.5, newCenter.y + distance * 0.4, newCenter.z + distance);
  camera.lookAt(newCenter);
}

function loadModel(url, isObjectURL = false) {
  showLoading(true);

  if (currentModel) {
    scene.remove(currentModel);
    currentModel.traverse((child) => {
      if (child.isMesh) {
        child.geometry?.dispose();
        if (Array.isArray(child.material)) {
          child.material.forEach((m) => m.dispose());
        } else {
          child.material?.dispose();
        }
      }
    });
    currentModel = null;
  }

  gltfLoader.load(
    url,
    (gltf) => {
      currentModel = gltf.scene;
      scene.add(currentModel);
      centerModel(currentModel);

      // Re-apply fresnel if that preset is active
      if (lighting.currentPreset === 'fresnel') {
        lighting.applyPreset('fresnel');
      }

      showLoading(false);

      if (isObjectURL) URL.revokeObjectURL(url);
    },
    undefined,
    (error) => {
      console.error('Error loading model:', error);
      showLoading(false);
      if (isObjectURL) URL.revokeObjectURL(url);
    },
  );
}

// --- Add a subtle ground plane for context ---
const groundGeometry = new THREE.PlaneGeometry(20, 20);
const groundMaterial = new THREE.ShadowMaterial({ opacity: 0.1 });
const ground = new THREE.Mesh(groundGeometry, groundMaterial);
ground.rotation.x = -Math.PI / 2;
ground.position.y = -1.5;
ground.name = '__ground';
scene.add(ground);

// --- Drag and drop ---
const dropOverlay = document.getElementById('drop-overlay');
let dragCounter = 0;

document.addEventListener('dragenter', (e) => {
  e.preventDefault();
  dragCounter++;
  dropOverlay.classList.add('active');
});

document.addEventListener('dragleave', (e) => {
  e.preventDefault();
  dragCounter--;
  if (dragCounter === 0) dropOverlay.classList.remove('active');
});

document.addEventListener('dragover', (e) => {
  e.preventDefault();
});

document.addEventListener('drop', (e) => {
  e.preventDefault();
  dragCounter = 0;
  dropOverlay.classList.remove('active');

  const file = e.dataTransfer.files[0];
  if (!file) return;

  const ext = file.name.split('.').pop().toLowerCase();
  if (ext === 'gltf' || ext === 'glb') {
    const url = URL.createObjectURL(file);
    loadModel(url, true);
  }
});

// --- Panel toggle ---
const panelToggle = document.getElementById('panel-toggle');
const lightingPanel = document.getElementById('lighting-panel');
let panelOpen = true;

panelToggle.addEventListener('click', () => {
  panelOpen = !panelOpen;
  lightingPanel.classList.toggle('collapsed', !panelOpen);
  panelToggle.classList.toggle('panel-open', panelOpen);
});

// --- Export ---
document.getElementById('export-btn').addEventListener('click', () => {
  // Temporarily hide ground for clean export
  ground.visible = false;
  exportPNG(renderer, scene, camera);
  ground.visible = true;
});

// --- Window resize ---
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// --- Animation loop ---
function animate() {
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);
}

animate();

// --- Try loading a default model if one exists ---
fetch('/models/default.glb', { method: 'HEAD' })
  .then((res) => { if (res.ok) loadModel('/models/default.glb'); })
  .catch(() => {});

fetch('/models/default.gltf', { method: 'HEAD' })
  .then((res) => { if (res.ok) loadModel('/models/default.gltf'); })
  .catch(() => {});
