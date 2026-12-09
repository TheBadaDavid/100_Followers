import * as THREE from 'three';
import { clamp } from './math';
import { createSeededRandom } from './random';

export type ConfettiScene = {
  start: () => void;
  dispose: () => void;
};

type Motion = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  sp: number;
  sf: number;
  sw: number;
  term: number;
  delay: number;
  burst: boolean;
};

type Piece = Motion & {
  mesh: THREE.InstancedMesh;
  index: number;
  base: THREE.Color;
  w: number;
  h: number;
  rx: number;
  rz: number;
  wx: number;
  wz: number;
};

type Streamer = Motion & {
  mesh: THREE.Mesh;
  positions: Float32Array;
  colors: Float32Array;
  base: THREE.Color;
  len: number;
  hw: number;
  amplitude: number;
  kk: number;
  spin: number;
  ph: number;
  lean: number;
};

const PALETTE = [0xffd84d, 0xff4f8b, 0x2f5bff, 0xffffff, 0x19f0b0, 0xff3b4e];
const STREAMER_COUNT = 18;
const STREAMER_SEGMENTS = 24;
const STREAMER_BURST_COUNT = 9;
const DEFAULT_WIDTH = 1280;
const DEFAULT_HEIGHT = 800;
const REFERENCE_HEIGHT = 800;
const SETTLE_RATE = 1.6;
const MAX_STEP_SECONDS = 0.05;
const REDUCED_TIME_SCALE = 0.35;
const SPAWN_SPREAD_SECONDS = 3.5;
const OFFSCREEN_MARGIN = 200;
const FLOOR_MARGIN = -60;

function createMotion(burst: boolean, term: number, swing: number, swingRate: number, phase: number): Motion {
  return { x: 0, y: 0, vx: 0, vy: 0, sp: phase, sf: swingRate, sw: swing, term, delay: 0, burst };
}

export function createConfettiScene(canvas: HTMLCanvasElement): ConfettiScene | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(0, DEFAULT_WIDTH, DEFAULT_HEIGHT, 0, -1000, 1000);
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const timeScale = reduceMotion ? REDUCED_TIME_SCALE : 1;
  const random = createSeededRandom(99);
  const pickColor = () => PALETTE[Math.floor(random() * PALETTE.length)];
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  let width = DEFAULT_WIDTH;
  let height = DEFAULT_HEIGHT;
  let time = 0;
  let running = false;
  let lastFrameTime = 0;
  let frameId = 0;

  const pieces: Piece[] = [];
  const pieceMeshes: THREE.InstancedMesh[] = [];
  const streamers: Streamer[] = [];

  const pieceKinds = [
    { kind: 'rect', geometry: new THREE.PlaneGeometry(1, 1), count: 130 },
    { kind: 'dot', geometry: new THREE.CircleGeometry(0.5, 16), count: 50 },
    { kind: 'triangle', geometry: new THREE.CircleGeometry(0.6, 3), count: 36 },
  ] as const;

  for (const group of pieceKinds) {
    const mesh = new THREE.InstancedMesh(
      group.geometry,
      new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, depthTest: false, depthWrite: false }),
      group.count,
    );
    mesh.frustumCulled = false;
    scene.add(mesh);
    pieceMeshes.push(mesh);

    for (let index = 0; index < group.count; index++) {
      const base = new THREE.Color(pickColor());
      const size = group.kind === 'rect' ? 8 + random() * 10 : 7 + random() * 8;
      const aspect = group.kind === 'rect' ? 1.3 + random() * 1.4 : 1;
      mesh.setColorAt(index, base);
      pieces.push({
        ...createMotion(random() < 0.55, 70 + random() * 140, 10 + random() * 40, 1.2 + random() * 2.6, random() * 6.28),
        mesh,
        index,
        base,
        w: size * aspect,
        h: size,
        rx: random() * 6.28,
        rz: random() * 6.28,
        wx: (3 + random() * 8) * (random() < 0.5 ? -1 : 1),
        wz: (random() - 0.5) * 6,
      });
    }
  }

  for (let k = 0; k < STREAMER_COUNT; k++) {
    const positions = new Float32Array((STREAMER_SEGMENTS + 1) * 6);
    const colors = new Float32Array((STREAMER_SEGMENTS + 1) * 6);
    const indices: number[] = [];
    for (let i = 0; i < STREAMER_SEGMENTS; i++) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, depthTest: false, depthWrite: false, vertexColors: true }),
    );
    mesh.frustumCulled = false;
    scene.add(mesh);

    const tight = k % 3 === 0;
    streamers.push({
      ...createMotion(k < STREAMER_BURST_COUNT, 80 + random() * 90, 15 + random() * 35, 0.8 + random() * 1.4, random() * 6.28),
      mesh,
      positions,
      colors,
      base: new THREE.Color(PALETTE[k % PALETTE.length]),
      len: 130 + random() * 150,
      hw: 4 + random() * 4,
      amplitude: tight ? 8 + random() * 10 : 18 + random() * 30,
      kk: tight ? 0.9 + random() * 0.5 : 0.3 + random() * 0.35,
      spin: (2 + random() * 4) * (random() < 0.5 ? -1 : 1),
      ph: random() * 6.28,
      lean: (random() - 0.5) * 0.35,
    });
  }

  const spawn = (particle: Motion, first: boolean) => {
    const scale = clamp(height / REFERENCE_HEIGHT, 0.6, 1.5);
    if (first && particle.burst) {
      const fromLeft = random() < 0.5;
      const angle = ((52 + random() * 30) * Math.PI) / 180;
      const speed = (700 + random() * 900) * scale;
      particle.x = fromLeft ? -10 : width + 10;
      particle.y = random() * height * 0.12;
      particle.vx = (fromLeft ? 1 : -1) * Math.cos(angle) * speed * (0.7 + random() * 0.5);
      particle.vy = Math.sin(angle) * speed;
      particle.delay = random() * 0.35;
    } else {
      particle.x = random() * width;
      particle.y = height + 20 + random() * 80;
      particle.vx = (random() - 0.5) * 60;
      particle.vy = -random() * 60;
      particle.delay = first ? random() * SPAWN_SPREAD_SECONDS : 0;
    }
  };

  const advance = (particle: Motion, dt: number, settle: number): boolean => {
    if (particle.delay > 0) {
      particle.delay -= dt;
      return false;
    }
    const wind = Math.sin(time * 0.4 + particle.sp) * 25;
    particle.vy += (-particle.term * (height / REFERENCE_HEIGHT) - particle.vy) * settle;
    particle.vx += (wind - particle.vx) * settle;
    particle.sp += particle.sf * dt;
    particle.x += (particle.vx + Math.cos(particle.sp) * particle.sw * particle.sf) * dt;
    particle.y += particle.vy * dt;
    if (particle.y < FLOOR_MARGIN || particle.x < -OFFSCREEN_MARGIN || particle.x > width + OFFSCREEN_MARGIN) {
      spawn(particle, false);
    }
    return true;
  };

  const frame = (dt: number) => {
    const settle = 1 - Math.exp(-dt * SETTLE_RATE);

    for (const piece of pieces) {
      if (advance(piece, dt, settle)) {
        piece.rx += piece.wx * dt;
        piece.rz += piece.wz * dt;
        dummy.position.set(piece.x, piece.y, 0);
        dummy.rotation.set(piece.rx, 0, piece.rz);
        dummy.scale.set(piece.w, piece.h, 1);
        const brightness = 0.55 + 0.45 * Math.abs(Math.cos(piece.rx));
        tint.copy(piece.base).multiplyScalar(brightness);
        piece.mesh.setColorAt(piece.index, tint);
      } else {
        dummy.position.set(0, 0, 0);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(0, 0, 0);
      }
      dummy.updateMatrix();
      piece.mesh.setMatrixAt(piece.index, dummy.matrix);
    }
    for (const mesh of pieceMeshes) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }

    for (const streamer of streamers) {
      const alive = advance(streamer, dt, settle);
      streamer.mesh.visible = alive;
      if (!alive) continue;

      streamer.ph += streamer.spin * dt;
      for (let i = 0; i <= STREAMER_SEGMENTS; i++) {
        const t = i / STREAMER_SEGMENTS;
        const theta = streamer.ph + i * streamer.kk * 1.6;
        const offset =
          streamer.amplitude * Math.pow(t, 0.6) * Math.sin(streamer.ph * 0.6 + i * streamer.kk) +
          Math.sin(time * 1.3 + streamer.sp + i * 0.3) * 6 * t;
        const centerY = streamer.y + t * streamer.len;
        const centerX = streamer.x + offset + (centerY - streamer.y) * streamer.lean;
        const halfWidth = streamer.hw * (1 - 0.45 * t);
        const dx = Math.cos(theta) * halfWidth;
        const a = i * 6;
        streamer.positions[a] = centerX - dx;
        streamer.positions[a + 1] = centerY;
        streamer.positions[a + 2] = 0;
        streamer.positions[a + 3] = centerX + dx;
        streamer.positions[a + 4] = centerY;
        streamer.positions[a + 5] = 0;
        const brightness = 0.5 + 0.5 * Math.abs(Math.cos(theta));
        streamer.colors[a] = streamer.colors[a + 3] = streamer.base.r * brightness;
        streamer.colors[a + 1] = streamer.colors[a + 4] = streamer.base.g * brightness;
        streamer.colors[a + 2] = streamer.colors[a + 5] = streamer.base.b * brightness;
      }
      streamer.mesh.geometry.getAttribute('position').needsUpdate = true;
      streamer.mesh.geometry.getAttribute('color').needsUpdate = true;
    }
  };

  const resize = (nextWidth: number, nextHeight: number) => {
    width = nextWidth;
    height = nextHeight;
    renderer.setSize(width, height, false);
    camera.right = width;
    camera.top = height;
    camera.updateProjectionMatrix();
  };

  const loop = (now: number) => {
    frameId = requestAnimationFrame(loop);
    const dt = Math.min(MAX_STEP_SECONDS, (now - lastFrameTime) / 1000) * timeScale;
    lastFrameTime = now;
    time += dt;

    const nextWidth = canvas.clientWidth || DEFAULT_WIDTH;
    const nextHeight = canvas.clientHeight || DEFAULT_HEIGHT;
    if (nextWidth !== width || nextHeight !== height) resize(nextWidth, nextHeight);

    frame(dt);
    renderer.render(scene, camera);
  };

  const start = () => {
    if (running) return;
    running = true;
    resize(canvas.clientWidth || DEFAULT_WIDTH, canvas.clientHeight || DEFAULT_HEIGHT);
    for (const piece of pieces) spawn(piece, true);
    for (const streamer of streamers) spawn(streamer, true);
    lastFrameTime = performance.now();
    frameId = requestAnimationFrame(loop);
  };

  const dispose = () => {
    cancelAnimationFrame(frameId);
    scene.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach((material) => material.dispose());
      }
    });
    renderer.dispose();
  };

  return { start, dispose };
}
