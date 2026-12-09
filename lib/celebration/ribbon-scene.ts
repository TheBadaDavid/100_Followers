import * as THREE from 'three';
import { clamp } from './math';

export type RibbonPointer = { mx: number; my: number };

export type RibbonScene = {
  cutMid: () => void;
  dispose: () => void;
};

type RibbonOptions = {
  getPointer: () => RibbonPointer;
  onCut: () => void;
  labelFontFamily: string;
};

const ROPE_NODES = 64;
const RIBBON_HALF_WIDTH = 30;
const SOLVER_ITERATIONS = 28;
const MAX_SUBSTEPS = 3;
const SEGMENT_DAMPING = 0.988;
const GRAVITY = 0.6;
const NUDGE_RADIUS = 80;
const NUDGE_STRENGTH = 0.3;
const CUT_SNAP_DISTANCE = 46;
const CUT_HOLD_MS = 1800;
const FADE_MS = 1500;
const HIDDEN_POINTER_THRESHOLD = -100;
const SPAN_PADDING = 80;
const ANCHOR_HEIGHT_RATIO = 0.3;
const LABEL_WIDTH = 230;
const LABEL_HEIGHT = 43;
const LABEL_CANVAS_WIDTH = 512;
const LABEL_CANVAS_HEIGHT = 96;
const LABEL_FONT_SIZE = 42;
const LABEL_MIN_SCALE = 0.8;
const LABEL_REFERENCE_WIDTH = 400;

function segmentDistance(
  px: number,
  py: number,
  a: { x: number; y: number },
  b: { x: number; y: number },
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy || 1;
  const t = clamp(((px - a.x) * dx + (py - a.y) * dy) / lengthSquared, 0, 1);
  return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
}

function drawCutLabel(context: CanvasRenderingContext2D, fontFamily: string): void {
  const radius = 48;
  context.clearRect(0, 0, LABEL_CANVAS_WIDTH, LABEL_CANVAS_HEIGHT);
  context.fillStyle = '#14121F';
  context.beginPath();
  context.roundRect(0, 0, LABEL_CANVAS_WIDTH, LABEL_CANVAS_HEIGHT, radius);
  context.fill();
  context.fillStyle = '#FFD84D';
  context.font = `700 ${LABEL_FONT_SIZE}px ${fontFamily}`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText('CLICK TO CUT', LABEL_CANVAS_WIDTH / 2, LABEL_CANVAS_HEIGHT / 2 + 2);
}

export function createRibbonScene(
  canvas: HTMLCanvasElement,
  { getPointer, onCut, labelFontFamily }: RibbonOptions,
): RibbonScene | null {
  const labelCanvas = document.createElement('canvas');
  labelCanvas.width = LABEL_CANVAS_WIDTH;
  labelCanvas.height = LABEL_CANVAS_HEIGHT;
  const labelContext = labelCanvas.getContext('2d');
  if (!labelContext) return null;

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-640, 640, 400, -400, 0.1, 1000);
  camera.position.z = 200;
  scene.add(new THREE.AmbientLight(0xffffff, 0.8));
  const keyLight = new THREE.DirectionalLight(0xffffff, 0.9);
  keyLight.position.set(-300, 500, 700);
  scene.add(keyLight);

  const ribbonTextureCanvas = document.createElement('canvas');
  ribbonTextureCanvas.width = 128;
  ribbonTextureCanvas.height = 8;
  const ribbonTextureContext = ribbonTextureCanvas.getContext('2d');
  if (ribbonTextureContext) {
    ribbonTextureContext.fillStyle = '#FF0000';
    ribbonTextureContext.fillRect(0, 0, 128, 8);
  }
  const ribbonTexture = new THREE.CanvasTexture(ribbonTextureCanvas);
  ribbonTexture.colorSpace = THREE.SRGBColorSpace;

  const ribbonMaterial = new THREE.MeshStandardMaterial({
    map: ribbonTexture,
    side: THREE.DoubleSide,
    roughness: 0.4,
    metalness: 0.05,
    transparent: true,
  });
  const positions = new Float32Array(ROPE_NODES * 2 * 3);
  const uvs = new Float32Array(ROPE_NODES * 2 * 2);
  const indices = new Uint16Array((ROPE_NODES - 1) * 6);
  for (let i = 0; i < ROPE_NODES; i++) {
    uvs[i * 4] = 0;
    uvs[i * 4 + 1] = i / (ROPE_NODES - 1);
    uvs[i * 4 + 2] = 1;
    uvs[i * 4 + 3] = i / (ROPE_NODES - 1);
  }
  for (let i = 0; i < ROPE_NODES - 1; i++) {
    const a = i * 2;
    const b = i * 2 + 1;
    const c = (i + 1) * 2;
    const d = (i + 1) * 2 + 1;
    indices.set([a, b, c, b, d, c], i * 6);
  }
  const ribbonGeometry = new THREE.BufferGeometry();
  const positionAttribute = new THREE.BufferAttribute(positions, 3);
  const indexAttribute = new THREE.BufferAttribute(indices, 1);
  ribbonGeometry.setAttribute('position', positionAttribute);
  ribbonGeometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  ribbonGeometry.setIndex(indexAttribute);
  const ribbonMesh = new THREE.Mesh(ribbonGeometry, ribbonMaterial);
  ribbonMesh.frustumCulled = false;
  scene.add(ribbonMesh);

  const labelTexture = new THREE.CanvasTexture(labelCanvas);
  labelTexture.colorSpace = THREE.SRGBColorSpace;
  drawCutLabel(labelContext, labelFontFamily);
  labelTexture.needsUpdate = true;
  document.fonts
    ?.load(`700 ${LABEL_FONT_SIZE}px ${labelFontFamily}`)
    .then(() => {
      drawCutLabel(labelContext, labelFontFamily);
      labelTexture.needsUpdate = true;
    })
    .catch(() => {
      // The label is already drawn with the fallback font; a failed font fetch must not surface as an app error.
    });
  const labelGeometry = new THREE.PlaneGeometry(LABEL_WIDTH, LABEL_HEIGHT);
  const labelMaterial = new THREE.MeshBasicMaterial({ map: labelTexture, transparent: true });
  const label = new THREE.Mesh(labelGeometry, labelMaterial);
  label.position.z = 60;
  scene.add(label);

  const nodes = Array.from({ length: ROPE_NODES }, () => ({ x: 0, y: 0 }));
  const previous = Array.from({ length: ROPE_NODES }, () => ({ x: 0, y: 0 }));
  const pinned = Array.from({ length: ROPE_NODES }, () => false);
  const broken = Array.from({ length: ROPE_NODES - 1 }, () => false);
  pinned[0] = true;
  pinned[ROPE_NODES - 1] = true;

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let initialized = false;
  let lastFrameTime = performance.now();
  let cutDone = false;
  let cutTime = 0;
  let released = false;
  let segmentLength = 24;
  let lastPointer: RibbonPointer | null = null;
  let frameId = 0;

  const cutAt = (index: number) => {
    if (cutDone) return;
    cutDone = true;
    broken[index] = true;
    indices.fill(0, index * 6, index * 6 + 6);
    indexAttribute.needsUpdate = true;
    nodes[index].x -= 10;
    nodes[index + 1].x += 10;
    cutTime = performance.now();
    label.visible = false;
    onCut();
  };

  const onClick = (event: MouseEvent) => {
    if (cutDone) return;
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left - rect.width / 2;
    const y = rect.height / 2 - (event.clientY - rect.top);
    let nearest = -1;
    let nearestDistance = Infinity;
    for (let i = 0; i < ROPE_NODES - 1; i++) {
      const distance = segmentDistance(x, y, nodes[i], nodes[i + 1]);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearest = i;
      }
    }
    if (nearestDistance < CUT_SNAP_DISTANCE) cutAt(nearest);
  };
  canvas.addEventListener('click', onClick);

  const render = (now: number) => {
    frameId = requestAnimationFrame(render);

    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;

    const pixelRatio = renderer.getPixelRatio();
    if (canvas.width !== Math.floor(width * pixelRatio) || canvas.height !== Math.floor(height * pixelRatio)) {
      renderer.setSize(width, height, false);
      camera.left = -width / 2;
      camera.right = width / 2;
      camera.top = height / 2;
      camera.bottom = -height / 2;
      camera.updateProjectionMatrix();
    }

    const span = width + SPAN_PADDING;
    const anchorY = height * ANCHOR_HEIGHT_RATIO;
    if (!cutDone) segmentLength = (span * 1.14) / (ROPE_NODES - 1);

    if (!initialized) {
      for (let i = 0; i < ROPE_NODES; i++) {
        const x = -span / 2 + (span * i) / (ROPE_NODES - 1);
        nodes[i].x = x;
        previous[i].x = x;
        nodes[i].y = anchorY;
        previous[i].y = anchorY;
      }
      initialized = true;
    }

    const substeps = Math.max(1, Math.min(MAX_SUBSTEPS, Math.round((now - lastFrameTime) / 16.67)));
    lastFrameTime = now;

    const pointer = getPointer();
    if (!cutDone && pointer.mx > HIDDEN_POINTER_THRESHOLD && lastPointer !== null) {
      const vx = pointer.mx - lastPointer.mx;
      const vy = pointer.my - lastPointer.my;
      const localX = pointer.mx - width / 2;
      const localY = height / 2 - pointer.my;
      for (let i = 0; i < ROPE_NODES; i++) {
        const distance = Math.hypot(nodes[i].x - localX, nodes[i].y - localY);
        if (distance < NUDGE_RADIUS) {
          const falloff = (1 - distance / NUDGE_RADIUS) * NUDGE_STRENGTH;
          previous[i].x -= vx * falloff;
          previous[i].y += vy * falloff;
        }
      }
    }
    lastPointer = { mx: pointer.mx, my: pointer.my };

    if (cutDone && !released && now - cutTime > CUT_HOLD_MS) {
      released = true;
      pinned[0] = false;
      pinned[ROPE_NODES - 1] = false;
    }

    for (let step = 0; step < substeps; step++) {
      for (let i = 0; i < ROPE_NODES; i++) {
        if (pinned[i]) continue;
        const vx = (nodes[i].x - previous[i].x) * SEGMENT_DAMPING;
        const vy = (nodes[i].y - previous[i].y) * SEGMENT_DAMPING;
        previous[i].x = nodes[i].x;
        previous[i].y = nodes[i].y;
        nodes[i].x += vx + (reduceMotion ? 0 : Math.sin(now * 0.0009 + i * 0.12) * 0.03);
        nodes[i].y += vy - GRAVITY;
      }

      for (let iteration = 0; iteration < SOLVER_ITERATIONS; iteration++) {
        if (pinned[0]) {
          nodes[0].x = -span / 2;
          nodes[0].y = anchorY;
        }
        if (pinned[ROPE_NODES - 1]) {
          nodes[ROPE_NODES - 1].x = span / 2;
          nodes[ROPE_NODES - 1].y = anchorY;
        }
        for (let i = 0; i < ROPE_NODES - 1; i++) {
          if (broken[i]) continue;
          const a = nodes[i];
          const b = nodes[i + 1];
          const weightA = pinned[i] ? 0 : 1;
          const weightB = pinned[i + 1] ? 0 : 1;
          const totalWeight = weightA + weightB;
          if (!totalWeight) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const distance = Math.hypot(dx, dy) || 0.0001;
          const correction = (distance - segmentLength) / distance;
          a.x += (dx * correction * weightA) / totalWeight;
          a.y += (dy * correction * weightA) / totalWeight;
          b.x -= (dx * correction * weightB) / totalWeight;
          b.y -= (dy * correction * weightB) / totalWeight;
        }
      }

      if (pinned[0]) {
        nodes[0].x = -span / 2;
        nodes[0].y = anchorY;
      }
      if (pinned[ROPE_NODES - 1]) {
        nodes[ROPE_NODES - 1].x = span / 2;
        nodes[ROPE_NODES - 1].y = anchorY;
      }
    }

    const twistTime = now * 0.0011;
    for (let i = 0; i < ROPE_NODES; i++) {
      const before = i > 0 && !broken[i - 1] ? i - 1 : i;
      const after = i < ROPE_NODES - 1 && !broken[i] ? i + 1 : i;
      let tx = nodes[after].x - nodes[before].x;
      let ty = nodes[after].y - nodes[before].y;
      if (before === after) {
        tx = 1;
        ty = 0;
      }
      const length = Math.hypot(tx, ty) || 1;
      const nx = -ty / length;
      const ny = tx / length;
      const twist = reduceMotion ? 0 : 0.75 * Math.sin(i * 0.21 + twistTime);
      const cosTwist = Math.cos(twist);
      const sinTwist = Math.sin(twist);
      const o = i * 6;
      positions[o] = nodes[i].x + nx * cosTwist * RIBBON_HALF_WIDTH;
      positions[o + 1] = nodes[i].y + ny * cosTwist * RIBBON_HALF_WIDTH;
      positions[o + 2] = sinTwist * RIBBON_HALF_WIDTH;
      positions[o + 3] = nodes[i].x - nx * cosTwist * RIBBON_HALF_WIDTH;
      positions[o + 4] = nodes[i].y - ny * cosTwist * RIBBON_HALF_WIDTH;
      positions[o + 5] = -sinTwist * RIBBON_HALF_WIDTH;
    }
    positionAttribute.needsUpdate = true;
    ribbonGeometry.computeVertexNormals();

    if (label.visible) {
      const middle = ROPE_NODES >> 1;
      label.position.x = nodes[middle].x;
      label.position.y = nodes[middle].y;
      label.rotation.z = Math.atan2(nodes[middle + 1].y - nodes[middle - 1].y, nodes[middle + 1].x - nodes[middle - 1].x);
      label.scale.setScalar(Math.max(LABEL_MIN_SCALE, Math.min(1, width / LABEL_REFERENCE_WIDTH)));
    }

    if (released) {
      const opacity = 1 - (now - cutTime - CUT_HOLD_MS) / FADE_MS;
      if (opacity <= 0) {
        ribbonMesh.visible = false;
        renderer.render(scene, camera);
        cancelAnimationFrame(frameId);
        frameId = 0;
        return;
      }
      ribbonMaterial.opacity = opacity;
    }

    renderer.render(scene, camera);
  };
  frameId = requestAnimationFrame(render);

  return {
    cutMid: () => cutAt(Math.floor(ROPE_NODES / 2)),
    dispose: () => {
      cancelAnimationFrame(frameId);
      canvas.removeEventListener('click', onClick);
      ribbonGeometry.dispose();
      ribbonMaterial.dispose();
      ribbonTexture.dispose();
      labelGeometry.dispose();
      labelMaterial.dispose();
      labelTexture.dispose();
      renderer.dispose();
    },
  };
}
