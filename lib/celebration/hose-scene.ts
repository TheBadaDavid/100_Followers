import * as THREE from 'three';
import { HOSE_OUTLINE } from './hose-outline';
import { clamp } from './math';

const CAMERA_FOV_DEGREES = 35;
const CAMERA_START_DISTANCE = 5.4;
const ZOOM_MIN = 3.5;
const ZOOM_MAX = 12;
const TILT_LIMIT = 1.2;
const PAN_LIMIT_X = 3;
const PAN_LIMIT_Y = 1.6;
const FIT_ASPECT = 1.1;
const ZOOM_SENSITIVITY = 0.005;
const DRAG_SENSITIVITY = 0.01;
const LIGHT_SCALE = Math.PI;
const TAU = Math.PI * 2;

type HoseMotion = {
  rotationX: number;
  rotationY: number;
  velocityX: number;
  velocityY: number;
  panX: number;
  panY: number;
  distance: number;
  dragging: boolean;
  panning: boolean;
  lastX: number;
  lastY: number;
  hovering: boolean;
  hoverX: number;
  hoverY: number;
  bounce: number;
  bounceVelocity: number;
  scale: number;
  phase: number;
  amplitude: number;
  lastTime: number | null;
};

function wrapAngle(angle: number): number {
  return ((((angle + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
}

function createStudioEnvironment(): THREE.CanvasTexture | null {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  if (!context) return null;

  const gradient = context.createLinearGradient(0, 0, 0, 256);
  gradient.addColorStop(0, '#ffffff');
  gradient.addColorStop(0.35, '#9aa3b2');
  gradient.addColorStop(0.5, '#2a2f3a');
  gradient.addColorStop(0.65, '#8e97a6');
  gradient.addColorStop(1, '#f4f6fa');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 512, 256);
  context.fillStyle = 'rgba(255,255,255,.95)';
  context.fillRect(60, 40, 90, 70);
  context.fillRect(330, 50, 110, 60);
  context.fillStyle = 'rgba(20,22,30,.9)';
  context.fillRect(200, 90, 50, 100);

  const texture = new THREE.CanvasTexture(canvas);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function weldVertices(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const positions = source.getAttribute('position').array;
  const vertexCount = positions.length / 3;
  const indexByKey = new Map<string, number>();
  const indices = new Uint32Array(vertexCount);
  const welded: number[] = [];

  for (let i = 0; i < vertexCount; i++) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1];
    const z = positions[i * 3 + 2];
    const key = `${Math.round(x * 1e4)}_${Math.round(y * 1e4)}_${Math.round(z * 1e4)}`;
    let index = indexByKey.get(key);
    if (index === undefined) {
      index = welded.length / 3;
      indexByKey.set(key, index);
      welded.push(x, y, z);
    }
    indices[i] = index;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(welded, 3));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  return geometry;
}

function buildNumberGeometry(): THREE.BufferGeometry {
  const shapePath = new THREE.ShapePath();
  for (const [command, ...args] of HOSE_OUTLINE) {
    if (command === 'M') shapePath.moveTo(args[0], args[1]);
    else if (command === 'L') shapePath.lineTo(args[0], args[1]);
    else if (command === 'Q') shapePath.quadraticCurveTo(args[0], args[1], args[2], args[3]);
    else if (command === 'C') shapePath.bezierCurveTo(args[0], args[1], args[2], args[3], args[4], args[5]);
  }

  const extruded = new THREE.ExtrudeGeometry(shapePath.toShapes(), {
    depth: 0.02,
    bevelEnabled: true,
    bevelThickness: 0.16,
    bevelSize: 0.14,
    bevelSegments: 10,
    curveSegments: 14,
  });
  const geometry = weldVertices(extruded);
  extruded.dispose();
  geometry.computeVertexNormals();
  geometry.center();
  return geometry;
}

function addLight(
  scene: THREE.Scene,
  light: THREE.DirectionalLight,
  position: [number, number, number],
): void {
  light.position.set(...position);
  scene.add(light);
}

export function createHoseScene(
  canvas: HTMLCanvasElement,
  onDragChange: (dragging: boolean) => void,
): (() => void) | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(CAMERA_FOV_DEGREES, 2, 0.1, 100);
  camera.position.set(0, 0, CAMERA_START_DISTANCE);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x3a3560, 0.9 * LIGHT_SCALE));
  addLight(scene, new THREE.DirectionalLight(0xffffff, 1.7 * LIGHT_SCALE), [3, 4, 5]);
  addLight(scene, new THREE.DirectionalLight(0xffffff, 0.8 * LIGHT_SCALE), [-4, -2, 3]);
  addLight(scene, new THREE.DirectionalLight(0xdfe6f2, 0.6 * LIGHT_SCALE), [4, -3, -2]);

  const environmentTexture = createStudioEnvironment();
  const pmrem = new THREE.PMREMGenerator(renderer);
  if (environmentTexture) {
    scene.environment = pmrem.fromEquirectangular(environmentTexture).texture;
    environmentTexture.dispose();
  }
  pmrem.dispose();

  const numberGeometry = buildNumberGeometry();
  const silver = new THREE.MeshPhysicalMaterial({
    color: 0xd9dde4,
    metalness: 1,
    roughness: 0.22,
    clearcoat: 0.6,
    clearcoatRoughness: 0.1,
    envMapIntensity: 1.1,
  });
  const group = new THREE.Group();
  group.add(new THREE.Mesh(numberGeometry, silver));
  scene.add(group);

  const bounds = new THREE.Box3().setFromObject(group);
  const center = bounds.getCenter(new THREE.Vector3());
  group.children.forEach((child) => {
    child.position.x -= center.x;
    child.position.y -= center.y;
  });

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const motion: HoseMotion = {
    rotationX: 0.1,
    rotationY: 0,
    velocityX: 0,
    velocityY: 0,
    panX: 0,
    panY: 0,
    distance: CAMERA_START_DISTANCE,
    dragging: false,
    panning: false,
    lastX: 0,
    lastY: 0,
    hovering: false,
    hoverX: 0,
    hoverY: 0,
    bounce: 0,
    bounceVelocity: 0,
    scale: 1,
    phase: 0,
    amplitude: 0.2,
    lastTime: null,
  };

  const onPointerDown = (event: PointerEvent) => {
    motion.dragging = true;
    motion.lastX = event.clientX;
    motion.lastY = event.clientY;
    motion.panning = event.shiftKey || event.button === 2;
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is optional; dragging still works without it.
    }
    onDragChange(true);
  };

  const onPointerUp = () => {
    motion.dragging = false;
    onDragChange(false);
  };

  const onDragMove = (event: PointerEvent) => {
    if (!motion.dragging) return;
    const dx = event.clientX - motion.lastX;
    const dy = event.clientY - motion.lastY;
    motion.lastX = event.clientX;
    motion.lastY = event.clientY;

    if (motion.panning) {
      const unit =
        (2 * Math.tan((CAMERA_FOV_DEGREES * Math.PI) / 360) * motion.distance) /
        Math.max(canvas.clientHeight, 1);
      motion.panX = clamp(motion.panX + dx * unit, -PAN_LIMIT_X, PAN_LIMIT_X);
      motion.panY = clamp(motion.panY - dy * unit, -PAN_LIMIT_Y, PAN_LIMIT_Y);
    } else {
      motion.velocityY = dx * DRAG_SENSITIVITY;
      motion.velocityX = dy * DRAG_SENSITIVITY;
      motion.rotationY += motion.velocityY;
      motion.rotationX += motion.velocityX;
    }
  };

  const onHoverMove = (event: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    motion.hoverX = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    motion.hoverY = ((event.clientY - rect.top) / rect.height) * 2 - 1;
    if (!motion.hovering) {
      motion.hovering = true;
      motion.bounceVelocity = 0.03;
    }
  };

  const onHoverLeave = () => {
    motion.hovering = false;
  };

  const onWheel = (event: WheelEvent) => {
    event.preventDefault();
    motion.distance = clamp(motion.distance + event.deltaY * ZOOM_SENSITIVITY, ZOOM_MIN, ZOOM_MAX);
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onDragMove);
  canvas.addEventListener('pointermove', onHoverMove);
  canvas.addEventListener('pointerleave', onHoverLeave);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  let frameId = 0;
  const render = (time: number) => {
    frameId = requestAnimationFrame(render);

    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const pixelRatio = renderer.getPixelRatio();
    if (
      width > 0 &&
      height > 0 &&
      (canvas.width !== Math.floor(width * pixelRatio) || canvas.height !== Math.floor(height * pixelRatio))
    ) {
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    }

    if (!motion.dragging) {
      motion.rotationY += motion.velocityY;
      motion.rotationX += motion.velocityX;
      motion.velocityY *= 0.94;
      motion.velocityX *= 0.92;
      motion.rotationY = wrapAngle(motion.rotationY);
      motion.rotationY += ((motion.hovering ? motion.hoverX * 0.15 : 0) - motion.rotationY) * 0.03;
      motion.rotationX += (0.1 + (motion.hovering ? motion.hoverY * 0.1 : 0) - motion.rotationX) * 0.03;
    }
    motion.rotationX = clamp(motion.rotationX, -TILT_LIMIT, TILT_LIMIT);

    const fit = Math.max(1, FIT_ASPECT / camera.aspect);
    camera.position.z += (motion.distance * fit - camera.position.z) * 0.15;
    motion.scale += ((motion.hovering ? 1.03 : 1) - motion.scale) * 0.06;

    const elapsed = motion.lastTime === null ? 0 : Math.min(50, time - motion.lastTime);
    motion.lastTime = time;
    motion.phase += elapsed * (motion.hovering ? 0.0014 : 0.0024);
    motion.amplitude += ((motion.hovering ? 0.1 : 0.2) - motion.amplitude) * 0.05;
    motion.bounceVelocity += -motion.bounce * 0.12;
    motion.bounceVelocity *= 0.88;
    motion.bounce += motion.bounceVelocity;

    group.rotation.set(motion.rotationX, motion.rotationY, 0);
    group.scale.setScalar(motion.scale);
    group.position.set(
      motion.panX,
      motion.panY + (reduceMotion ? 0 : Math.sin(motion.phase) * motion.amplitude) + motion.bounce,
      0,
    );
    renderer.render(scene, camera);
  };
  frameId = requestAnimationFrame(render);

  return () => {
    cancelAnimationFrame(frameId);
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointermove', onDragMove);
    canvas.removeEventListener('pointermove', onHoverMove);
    canvas.removeEventListener('pointerleave', onHoverLeave);
    canvas.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('pointercancel', onPointerUp);
    canvas.removeEventListener('wheel', onWheel);
    numberGeometry.dispose();
    silver.dispose();
    renderer.dispose();
  };
}
