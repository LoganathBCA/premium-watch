// ============================================
// INVICTA — Golden Watch with Wrist Tuck/Untuck
// Fixed canvas, no mouse rotation, bone-style band manipulation
// ============================================

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// ---- GLOBALS ----
let scene, camera, renderer, model;
const clock = new THREE.Clock();

// Wrist bone references (from GLB node hierarchy)
let lowerWrist = null;  // "Long wrist_39"    — lower band (Y = -2.977)
let upperWrist = null;  // "Long wrist.001_40" — upper band (Y = +2.977)

// Smooth tuck interpolation
let currentTuck = 1.0;  // 1 = tucked (homepage), 0 = untucked (about page)
let targetTuck = 1.0;

// Watch position state (lerped)
const state = { posX: 0, posY: 0, rotY: 0, scale: 1, opacity: 1 };
const target = { posX: 0, posY: 0, rotY: 0, scale: 1, opacity: 1 };

let modelBaseScale = 1;
let basePos = { x: 0, y: 0, z: 0 };
let baseRotY = 0;  // Base Y rotation to keep dial facing camera

// ---- LOADER ----
const loadManager = new THREE.LoadingManager();

// ============================================
// 1. SCENE SETUP
// ============================================
function initScene() {
  const container = document.getElementById('globalCanvas');

  scene = new THREE.Scene();

  // Camera — front view, dial facing the viewer
  camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.set(0, 0, 5);
  camera.lookAt(0, 0, 0);

  // Renderer — transparent background (Rule 3)
  renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance'
  });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.8;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);

  // NO OrbitControls — watch is stable, no mouse interaction

  // ---- LIGHTING (high detail visibility) ----
  const ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
  scene.add(ambientLight);

  const hemiLight = new THREE.HemisphereLight(0xffffff, 0x666666, 1.0);
  hemiLight.position.set(0, 20, 0);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfff5e6, 3.0);
  keyLight.position.set(3, 5, 5);
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xd4e5ff, 1.4);
  fillLight.position.set(-4, 2, 3);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(0xD4AF37, 2.2);
  rimLight.position.set(0, 3, -4);
  scene.add(rimLight);

  const bottomLight = new THREE.DirectionalLight(0xffffff, 0.8);
  bottomLight.position.set(0, -3, 2);
  scene.add(bottomLight);

  const topLight = new THREE.DirectionalLight(0xffffff, 1.2);
  topLight.position.set(0, 8, 1);
  scene.add(topLight);

  // Front face light — illuminates the dial details
  const frontLight = new THREE.DirectionalLight(0xffffff, 1.5);
  frontLight.position.set(0, 0, 6);
  scene.add(frontLight);

  // Side accent light — reveals edge details and engravings
  const sideLight = new THREE.DirectionalLight(0xffe8c0, 1.0);
  sideLight.position.set(5, 1, 0);
  scene.add(sideLight);

  // Environment map for gold/chrome reflections
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x222222);

  const envS1 = new THREE.Mesh(
    new THREE.SphereGeometry(0.8, 16, 16),
    new THREE.MeshBasicMaterial({ color: 0xffffff })
  );
  envS1.position.set(3, 4, 3);
  envScene.add(envS1);

  const envS2 = new THREE.Mesh(
    new THREE.SphereGeometry(0.6, 16, 16),
    new THREE.MeshBasicMaterial({ color: 0xD4AF37 })
  );
  envS2.position.set(-3, 3, -2);
  envScene.add(envS2);

  const envS3 = new THREE.Mesh(
    new THREE.SphereGeometry(0.5, 16, 16),
    new THREE.MeshBasicMaterial({ color: 0xffeedd })
  );
  envS3.position.set(0, 5, 0);
  envScene.add(envS3);

  // Additional env lights for richer reflections
  const envS4 = new THREE.Mesh(
    new THREE.SphereGeometry(0.4, 16, 16),
    new THREE.MeshBasicMaterial({ color: 0xffffff })
  );
  envS4.position.set(-2, -3, 4);
  envScene.add(envS4);

  const envMap = pmremGenerator.fromScene(envScene, 0.04).texture;
  scene.environment = envMap;
  pmremGenerator.dispose();

  // ---- LOAD GOLDEN WATCH ----
  const loader = new GLTFLoader(loadManager);

  loader.load('golden_watch.glb', function (gltf) {
    model = gltf.scene;

    // Center and scale
    const box = new THREE.Box3().setFromObject(model);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z);
    modelBaseScale = 2.0 / maxDim;

    model.scale.setScalar(modelBaseScale);

    // Center the model
    basePos.x = (-center.x * modelBaseScale);
    basePos.y = (-center.y * modelBaseScale) - 0.5;
    basePos.z = (-center.z * modelBaseScale);
    model.position.set(basePos.x, basePos.y, basePos.z);

    // Rotate model so the clock dial FACES the camera directly
    // The Sketchfab root matrix rotates -90° on X, pointing dial away.
    // Flipping 180° on Y brings the dial face toward the viewer.
    baseRotY = Math.PI * 2;
    model.rotation.x = 1;
    model.rotation.y = baseRotY;

    // Enhance materials for premium gold — maximum detail visibility
    model.traverse((child) => {
      if (child.isMesh) {
        child.material.envMapIntensity = 3.0;
        child.material.needsUpdate = true;
        if (child.material.metalness !== undefined) {
          child.material.metalness = Math.min(child.material.metalness + 0.2, 1.0);
          child.material.roughness = Math.max(child.material.roughness - 0.1, 0.02);
        }
      }
    });

    // ==========================================
    // FIND THE WRIST BONES
    // "Long wrist_39"     → lower band (Y = -2.977)
    // "Long wrist.001_40" → upper band (Y = +2.977)
    // ==========================================
    lowerWrist = model.getObjectByName('Long wrist_39');
    upperWrist = model.getObjectByName('Long wrist.001_40');

    if (lowerWrist) {
      console.log('✓ Found lower wrist bone: "Long wrist_39"');
    } else {
      console.warn('✗ Lower wrist bone not found');
    }

    if (upperWrist) {
      console.log('✓ Found upper wrist bone: "Long wrist.001_40"');
    } else {
      console.warn('✗ Upper wrist bone not found');
    }

    // ==========================================
    // TUCK THE WRIST — initial state for homepage
    // ==========================================
    applyWristPose(1.0);

    scene.add(model);
    console.log('Golden watch loaded successfully.');

  }, undefined, function (error) {
    console.error('Error loading watch:', error);
  });
}

// ============================================
// 2. APPLY WRIST POSE — Tuck / Untuck
//    tuckAmount: 1 = TUCKED (band curled inward behind dial)
//                0 = UNTUCKED (band extended straight)
// ============================================
function applyWristPose(tuckAmount) {
  // Tuck angle: how much to bend the band inward
  const tuckAngle = tuckAmount * (Math.PI / 4); // Max 45° bend

  if (lowerWrist) {
    // Lower band: bend inward (positive X rotation = curls behind watch)
    lowerWrist.rotation.x = tuckAngle;
  }

  if (upperWrist) {
    // Upper band: bend inward (negative X rotation = curls behind watch)
    // Note: upper wrist has a Y-flip in its matrix, so rotation direction may differ
    upperWrist.rotation.x = -tuckAngle;
  }
}

// ============================================
// 3. SCROLL-DRIVEN TUCK/UNTUCK + POSITION
// ============================================
function updateFromScroll() {
  if (!model) return;

  const homeEl = document.getElementById('home');
  const aboutEl = document.getElementById('about');
  const contactEl = document.getElementById('contact');

  const homeRect = homeEl.getBoundingClientRect();
  const aboutRect = aboutEl.getBoundingClientRect();
  const contactRect = contactEl.getBoundingClientRect();

  const vh = window.innerHeight;

  if (homeRect.bottom > vh * 0.3) {
    // ---- HOMEPAGE: Dial displayed, wrist TUCKED, centered ----
    const scrollT = Math.max(0, Math.min(1, 1 - homeRect.bottom / homeRect.height));
    const ease = 1 - Math.pow(1 - scrollT, 3);

    // Watch drifts from center to left as user scrolls
    target.posX = -ease * 1.0;
    target.posY = ease * 0.2;
    target.rotY = ease * 0.3;
    target.scale = 1 - ease * 0.2;
    target.opacity = 1;

    // Tuck → untuck as user scrolls down
    targetTuck = 1.0 - ease;

  } else {
    // ---- ABOUT: Watch LOCKED in position ----
    // Check if stats section is approaching — hide watch before the line
    const statsEl = document.querySelector('.about__stats');
    const statsRect = statsEl.getBoundingClientRect();

    if (statsRect.top < vh * 0.65) {
      // Stats/collections area visible — smooth fade out
      target.opacity = 0;
    } else {
      // Above stats — watch fully visible and locked
      target.opacity = 1;
    }

    target.posX = -1.0;
    target.posY = 0.2;
    target.rotY = 0.45;
    target.scale = 0.8;
    targetTuck = 0;
  }
}

// ============================================
// 4. SMOOTH LERP
// ============================================
function lerpState(dt) {
  if (!model) return;

  const speed = 6.0;
  const t = 1 - Math.exp(-speed * dt);

  state.posX += (target.posX - state.posX) * t;
  state.posY += (target.posY - state.posY) * t;
  state.rotY += (target.rotY - state.rotY) * t;
  state.scale += (target.scale - state.scale) * t;
  state.opacity += (target.opacity - state.opacity) * t;
  currentTuck += (targetTuck - currentTuck) * t;

  // Apply transforms
  model.position.x = basePos.x + state.posX;
  model.position.y = basePos.y + state.posY;
  model.position.z = basePos.z;

  model.rotation.y = baseRotY + state.rotY;
  model.scale.setScalar(state.scale * modelBaseScale);

  // Apply wrist pose
  applyWristPose(currentTuck);

  // Opacity
  model.traverse((child) => {
    if (child.isMesh && child.material) {
      child.material.transparent = true;
      child.material.opacity = state.opacity;
    }
  });
}

// ============================================
// 5. PARALLAX ENGINE (Rule 2)
// ============================================
const parallaxItems = [];
let ticking = false;

function initParallax() {
  document.querySelectorAll('[data-speed]').forEach((el) => {
    parallaxItems.push({ el, speed: parseFloat(el.dataset.speed) });
  });
}

function updateParallax() {
  const scrolled = window.pageYOffset;
  parallaxItems.forEach((item) => {
    const rect = item.el.getBoundingClientRect();
    if (rect.top < window.innerHeight && rect.bottom > 0) {
      const offset = (scrolled - item.el.offsetTop) * (1 - item.speed);
      item.el.style.transform = `translateY(${offset * 0.3}px)`;
    }
  });
}

// ============================================
// 6. REVEAL OBSERVER
// ============================================
function initRevealObserver() {
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) entry.target.classList.add('visible');
    });
  }, { threshold: 0.15, rootMargin: '0px 0px -50px 0px' });

  document.querySelectorAll('.reveal').forEach((el) => observer.observe(el));
}

// ============================================
// 7. NAVIGATION
// ============================================
function initNavigation() {
  const nav = document.getElementById('nav');
  const navLinks = document.querySelectorAll('.nav__link');
  const sections = document.querySelectorAll('.section');
  const toggle = document.getElementById('navToggle');
  const linksContainer = document.getElementById('navLinks');

  function updateActiveLink() {
    let current = '';
    sections.forEach((section) => {
      if (window.pageYOffset >= section.offsetTop - 120) {
        current = section.getAttribute('id');
      }
    });

    navLinks.forEach((link) => {
      link.classList.toggle('active', link.getAttribute('data-section') === current);
    });

    nav.classList.toggle('scrolled', window.pageYOffset > 80);
  }

  window.addEventListener('scroll', updateActiveLink, { passive: true });
  toggle.addEventListener('click', () => linksContainer.classList.toggle('open'));
  navLinks.forEach((link) => {
    link.addEventListener('click', () => linksContainer.classList.remove('open'));
  });
}

// ============================================
// 8. ANIMATION LOOP
// ============================================
function animate() {
  requestAnimationFrame(animate);
  const dt = clock.getDelta();

  updateFromScroll();
  lerpState(dt);

  if (renderer && scene && camera) renderer.render(scene, camera);
}

// ============================================
// 9. RESIZE
// ============================================
function onResize() {
  if (renderer) {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  }
}

function onScroll() {
  if (!ticking) {
    requestAnimationFrame(() => {
      updateParallax();
      ticking = false;
    });
    ticking = true;
  }
}

// ============================================
// INIT
// ============================================
function init() {
  initScene();
  initParallax();
  initRevealObserver();
  initNavigation();

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onResize);

  animate();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
