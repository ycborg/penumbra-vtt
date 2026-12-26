import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { playDiceHits } from './sound';

/**
 * Dados 3D que caem sobre o tabuleiro.
 *
 * O resultado é decidido antes (como sempre foi: sorteio do app; no futuro, do servidor) e a
 * animação só o mostra: a física simula o arremesso inteiro "nos bastidores", vemos qual face
 * ficou para cima e numeramos o dado para que essa face seja o valor sorteado. Depois a gravação
 * é reproduzida na tela. Assim o resultado é justo e todo mundo poderá ver o mesmo arremesso.
 */

export interface DieRequest {
  /** 4, 6, 8, 10, 12, 20 ou 100 (o d100 vira dois d10: dezenas e unidades). */
  sides: number;
  /** Valor sorteado (1..sides). */
  value: number;
}

export const SUPPORTED_DICE = [4, 6, 8, 10, 12, 20, 100];
const MAX_VISIBLE_DICE = 24;
/** Acima disso (somando todas as rolagens na mesa), as mais antigas somem antes da hora. */
const MAX_ON_TABLE = 40;
const STEP = 1 / 60;
const MAX_SIM_SECONDS = 7;
const HOLD_MS = 2200;
/** Parado o bastante para congelar: não saiu mais que isto do lugar (unidades / radianos)... */
const STILL_MOVE = 0.04;
const STILL_TURN = 0.05;
/** ...por tantos quadros seguidos, deitado numa face. */
const SETTLE_FRAMES = 12;
/** Fora de uma face (apoiado em outro dado, ou equilibrado numa aresta): espera um pouco mais. */
const LEAN_FRAMES = 30;
/** Empurrãozinho no dado equilibrado numa aresta (rad/s). */
const NUDGE_SPIN = 4;
const FADE_MS = 450;

/** Cores de um jogo de dados: corpo, dado das dezenas do d100, números e arestas. */
export interface DiceTheme { body: string; tens: string; ink: string; edge: string }
/** Dados de antes das cores (e de quem não tem cor): vermelho escuro. */
export const DEFAULT_DICE: DiceTheme = { body: '#7a1d1d', tens: '#5b1717', ink: '#f4ead6', edge: '#2a0a0a' };

type Kind = 'face' | 'vertex';

interface Shape {
  vertices: THREE.Vector3[];
  faces: number[][];
  normals: THREE.Vector3[];
}

interface DieModel {
  shape: Shape;
  kind: Kind;
  /** Rótulo de cada face (ou de cada vértice, no d4). */
  labels: string[];
  /** Rótulo que tem de ficar para cima. */
  want: string;
  color: string;
  ink: string;
  fontScale: number;
}

// ---------------------------------------------------------------- geometria

const PHI = (1 + Math.sqrt(5)) / 2;

function rawPoints(sides: number): number[][] {
  switch (sides) {
    case 4: return [[1, 1, 1], [-1, -1, 1], [-1, 1, -1], [1, -1, -1]];
    case 6: {
      const p: number[][] = [];
      for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) p.push([x, y, z]);
      return p;
    }
    case 8: return [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    case 10: {
      // Trapezoedro pentagonal: duas pontas e um anel em ziguezague. A altura do anel (c) é a que
      // deixa cada face (pipa) plana.
      const h = 1;
      const c = h * (1 - Math.cos(Math.PI / 5)) / (1 + Math.cos(Math.PI / 5));
      const p: number[][] = [[0, h, 0], [0, -h, 0]];
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI) / 5;
        p.push([Math.cos(a), i % 2 === 0 ? c : -c, Math.sin(a)]);
      }
      return p;
    }
    case 12: {
      const p: number[][] = [];
      for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) p.push([x, y, z]);
      for (const a of [-1, 1]) for (const b of [-1, 1]) {
        p.push([0, a / PHI, b * PHI]);
        p.push([a / PHI, b * PHI, 0]);
        p.push([a * PHI, 0, b / PHI]);
      }
      return p;
    }
    default: {
      const p: number[][] = [];
      for (const a of [-1, 1]) for (const b of [-1, 1]) {
        p.push([0, a, b * PHI]);
        p.push([a, b * PHI, 0]);
        p.push([a * PHI, 0, b]);
      }
      return p;
    }
  }
}

/** Faces do fecho convexo (os dados são convexos), com os vértices em ordem anti-horária vista de fora. */
function convexShape(points: number[][], size: number): Shape {
  const maxLen = Math.max(...points.map(p => Math.hypot(p[0], p[1], p[2])));
  const P = points.map(p => new THREE.Vector3(p[0], p[1], p[2]).multiplyScalar(size / maxLen));
  const faces: number[][] = [];
  const normals: THREE.Vector3[] = [];
  const planes: { n: THREE.Vector3; d: number }[] = [];
  const eps = 1e-4 * size;
  const ab = new THREE.Vector3(), ac = new THREE.Vector3();
  for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) for (let k = j + 1; k < P.length; k++) {
    const n = ab.subVectors(P[j], P[i]).clone().cross(ac.subVectors(P[k], P[i]));
    if (n.lengthSq() < 1e-12) continue;
    n.normalize();
    let d = n.dot(P[i]);
    let pos = 0, neg = 0;
    for (const q of P) { const s = n.dot(q) - d; if (s > eps) pos++; else if (s < -eps) neg++; }
    if (pos && neg) continue;
    if (pos) { n.negate(); d = -d; }
    if (planes.some(pl => pl.n.dot(n) > 1 - 1e-6 && Math.abs(pl.d - d) < eps)) continue;
    const on = P.map((q, m) => (Math.abs(n.dot(q) - d) < eps ? m : -1)).filter(m => m >= 0);
    const center = on.reduce((acc, m) => acc.add(P[m]), new THREE.Vector3()).divideScalar(on.length);
    const u = P[on[0]].clone().sub(center).normalize();
    const w = n.clone().cross(u);
    on.sort((a, b) => {
      const pa = P[a].clone().sub(center), pb = P[b].clone().sub(center);
      return Math.atan2(pa.dot(w), pa.dot(u)) - Math.atan2(pb.dot(w), pb.dot(u));
    });
    planes.push({ n, d });
    faces.push(on);
    normals.push(n.clone());
  }
  return { vertices: P, faces, normals };
}

const SIZE: Record<number, number> = { 4: 1.3, 6: 1.05, 8: 1.15, 10: 1.1, 12: 1.15, 20: 1.2 };
const FONT: Record<number, number> = { 4: 0.2, 6: 0.48, 8: 0.36, 10: 0.34, 12: 0.36, 20: 0.3 };
const shapeCache = new Map<number, Shape>();
function shapeFor(sides: number): Shape {
  let s = shapeCache.get(sides);
  if (!s) { s = convexShape(rawPoints(sides), SIZE[sides]); shapeCache.set(sides, s); }
  return s;
}

/** Um pedido vira um ou dois dados (o d100 são dois d10). */
export function modelsFor(req: DieRequest, th: DiceTheme): DieModel[] {
  const range = (n: number, f: (i: number) => string) => Array.from({ length: n }, (_, i) => f(i));
  if (req.sides === 100) {
    const v = Math.max(1, Math.min(100, Math.round(req.value)));
    const tens = (Math.floor(v / 10) * 10) % 100;
    return [
      { shape: shapeFor(10), kind: 'face', labels: range(10, i => (i === 0 ? '00' : `${i * 10}`)), want: tens === 0 ? '00' : `${tens}`, color: th.tens, ink: th.ink, fontScale: 0.28 },
      { shape: shapeFor(10), kind: 'face', labels: range(10, i => `${i}`), want: `${v % 10}`, color: th.body, ink: th.ink, fontScale: FONT[10] },
    ];
  }
  const sides = req.sides;
  const v = Math.max(1, Math.min(sides, Math.round(req.value)));
  return [{
    shape: shapeFor(sides),
    kind: sides === 4 ? 'vertex' : 'face',
    labels: range(sides, i => `${i + 1}`),
    want: `${v}`,
    color: th.body,
    ink: th.ink,
    fontScale: FONT[sides],
  }];
}

// ---------------------------------------------------------------- física

interface Recording {
  frames: { p: Float32Array; q: Float32Array }[];
  /** Índice (face ou vértice) que ficou para cima em cada dado. */
  up: number[];
  /** Batidas (para o som): quadro, força, se foi em outro dado e se é a primeira do dado na mesa (a queda). */
  hits: { frame: number; strength: number; onDie: boolean; first: boolean }[];
}

/** Dado de outra rolagem já na mesa: vira um obstáculo parado (esfera) para a nova rolagem não atravessá-lo. */
interface Obstacle { x: number; y: number; z: number; r: number }

export function simulate(models: DieModel[], halfW: number, halfH: number, fromRight: boolean, obstacles: Obstacle[] = []): Recording {
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -60, 0) });
  world.allowSleep = true;
  const dieMat = new CANNON.Material('dado');
  const floorMat = new CANNON.Material('mesa');
  const wallMat = new CANNON.Material('borda');
  world.addContactMaterial(new CANNON.ContactMaterial(dieMat, floorMat, { friction: 0.3, restitution: 0.35 }));
  world.addContactMaterial(new CANNON.ContactMaterial(dieMat, wallMat, { friction: 0.1, restitution: 0.6 }));
  world.addContactMaterial(new CANNON.ContactMaterial(dieMat, dieMat, { friction: 0.15, restitution: 0.4 }));

  const plane = (mat: CANNON.Material, pos: [number, number, number], euler: [number, number, number]) => {
    const b = new CANNON.Body({ mass: 0, material: mat, shape: new CANNON.Plane() });
    b.position.set(...pos);
    b.quaternion.setFromEuler(...euler);
    world.addBody(b);
    return b;
  };
  const floorBody = plane(floorMat, [0, 0, 0], [-Math.PI / 2, 0, 0]);
  plane(wallMat, [-halfW, 0, 0], [0, Math.PI / 2, 0]);
  plane(wallMat, [halfW, 0, 0], [0, -Math.PI / 2, 0]);
  plane(wallMat, [0, 0, -halfH], [0, 0, 0]);
  plane(wallMat, [0, 0, halfH], [0, Math.PI, 0]);
  for (const o of obstacles) {
    const b = new CANNON.Body({ mass: 0, material: wallMat, shape: new CANNON.Sphere(o.r) });
    b.position.set(o.x, o.y, o.z);
    world.addBody(b);
  }

  const rand = (a: number, b: number) => a + Math.random() * (b - a);
  // Arremesso a partir de um canto de baixo (direito ou esquerdo), na direção do centro.
  const dir = fromRight ? -1 : 1;
  const speed = Math.min(halfW, halfH) * 2.2;
  const bodies = models.map((m, i) => {
    const shape = new CANNON.ConvexPolyhedron({
      vertices: m.shape.vertices.map(v => new CANNON.Vec3(v.x, v.y, v.z)),
      faces: m.shape.faces,
    });
    const b = new CANNON.Body({ mass: 1, material: dieMat, shape, linearDamping: 0.12, angularDamping: 0.12 });
    b.sleepSpeedLimit = 0.25;
    b.sleepTimeLimit = 0.35;
    b.position.set(-dir * halfW * rand(0.55, 0.8), rand(2.5, 4) + (i % 4) * 0.6, halfH * rand(0.35, 0.7));
    b.quaternion.setFromEuler(rand(0, Math.PI * 2), rand(0, Math.PI * 2), rand(0, Math.PI * 2));
    b.velocity.set(dir * speed * rand(0.7, 1.1), rand(-1, 2), -speed * rand(0.35, 0.7));
    b.angularVelocity.set(rand(-25, 25), rand(-25, 25), rand(-25, 25));
    world.addBody(b);
    return b;
  });

  const frames: Recording['frames'] = [];
  // Cada batida forte o bastante vira um som, no quadro em que aconteceu.
  const hits: Recording['hits'] = [];
  const landed = new Set<CANNON.Body>();
  bodies.forEach(b => b.addEventListener('collide', (e: { body: CANNON.Body; contact: CANNON.ContactEquation }) => {
    const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
    if (v < 1.2) return;
    const other = e.body;
    // Dois dados batendo disparam o evento nos dois: conta uma vez só.
    if (other.mass > 0 && bodies.indexOf(other) < bodies.indexOf(b)) return;
    const onDie = other.mass > 0 || other.shapes[0] instanceof CANNON.Sphere;
    const first = !onDie && !landed.has(b);
    if (!onDie) landed.add(b);
    hits.push({ frame: frames.length, strength: v, onDie, first });
  }));
  const record = () => {
    const p = new Float32Array(bodies.length * 3), q = new Float32Array(bodies.length * 4);
    bodies.forEach((b, i) => {
      p.set([b.position.x, b.position.y, b.position.z], i * 3);
      q.set([b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w], i * 4);
    });
    frames.push({ p, q });
  };
  record();
  /**
   * Dado deitado numa face e quase parado por um instante: congela ali. Sem isso, o motor às vezes
   * deixa o dado num microquique contra a mesa (tremendo), ele nunca "dorme" e a rolagem só termina
   * no teto de 7 s, atrasando o resultado no chat.
   */
  const calm = bodies.map(() => 0);
  /**
   * Quietude medida pelo quanto o dado SAIU DO LUGAR (posição e giro em relação a um ponto de
   * referência), e não pela velocidade de um instante: um dado vibrando rápido sem sair do lugar
   * conta como parado.
   */
  const anchors = bodies.map(b => ({ p: b.position.clone(), q: b.quaternion.clone() }));
  const down = new CANNON.Vec3();
  const flatOnFace = (m: DieModel, b: CANNON.Body) => m.shape.normals.some(n => {
    b.quaternion.vmult(new CANNON.Vec3(n.x, n.y, n.z), down);
    return down.y < -0.985;
  });
  const freeze = (b: CANNON.Body) => { b.velocity.setZero(); b.angularVelocity.setZero(); b.sleep(); };
  for (let t = 0; t < MAX_SIM_SECONDS / STEP; t++) {
    world.step(STEP);
    // Quem está apoiado em algo além do chão: outro dado, um dado de outra rolagem ou a borda da mesa.
    const touching = new Set<CANNON.Body>();
    for (const c of world.contacts) {
      if (c.bi.mass > 0 && c.bj !== floorBody) touching.add(c.bi);
      if (c.bj.mass > 0 && c.bi !== floorBody) touching.add(c.bj);
    }
    bodies.forEach((b, i) => {
      if (b.sleepState === CANNON.Body.SLEEPING) { calm[i] = 0; return; }
      const a = anchors[i];
      const moved = b.position.distanceTo(a.p);
      const dot = Math.abs(b.quaternion.x * a.q.x + b.quaternion.y * a.q.y + b.quaternion.z * a.q.z + b.quaternion.w * a.q.w);
      const turned = 2 * Math.acos(Math.min(1, dot));
      if (moved > STILL_MOVE || turned > STILL_TURN) { a.p.copy(b.position); a.q.copy(b.quaternion); calm[i] = 0; return; }
      calm[i]++;
      if (flatOnFace(models[i], b)) { if (calm[i] >= SETTLE_FRAMES) freeze(b); return; }
      // Parado sem estar deitado numa face: apoiado em outro dado ou na borda, fica ali; sozinho, está
      // equilibrado numa aresta ou ponta e ganha um empurrãozinho para tombar (como numa mesa de verdade).
      if (calm[i] >= LEAN_FRAMES) {
        calm[i] = 0;
        if (touching.has(b)) freeze(b);
        else { const ang = Math.random() * Math.PI * 2; b.angularVelocity.set(Math.cos(ang) * NUDGE_SPIN, 0, Math.sin(ang) * NUDGE_SPIN); b.wakeUp(); }
      }
    });
    record();
    if (t > 40 && bodies.every(b => b.sleepState === CANNON.Body.SLEEPING)) break;
  }

  const upAxis = new THREE.Vector3(0, 1, 0);
  const up = models.map((m, i) => {
    const b = bodies[i];
    const q = new THREE.Quaternion(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
    let best = 0, bestVal = -Infinity;
    if (m.kind === 'vertex') {
      m.shape.vertices.forEach((v, k) => { const y = v.clone().applyQuaternion(q).y; if (y > bestVal) { bestVal = y; best = k; } });
    } else {
      m.shape.normals.forEach((n, k) => { const y = n.clone().applyQuaternion(q).dot(upAxis); if (y > bestVal) { bestVal = y; best = k; } });
    }
    return best;
  });
  return { frames, up, hits };
}

/** Troca dois rótulos para que o que ficou para cima seja o valor sorteado. */
function relabel(m: DieModel, upIndex: number): string[] {
  const labels = m.labels.slice();
  const at = labels.indexOf(m.want);
  if (at >= 0 && at !== upIndex) [labels[at], labels[upIndex]] = [labels[upIndex], labels[at]];
  return labels;
}

// ---------------------------------------------------------------- malha (visual)

const TEX = 128;

function faceTexture(draw: (ctx: CanvasRenderingContext2D) => void, color: string, ink: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = TEX;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, TEX, TEX);
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  draw(ctx);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function drawLabel(ctx: CanvasRenderingContext2D, label: string, x: number, y: number, size: number, angle = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.font = `700 ${size}px Georgia, 'Times New Roman', serif`;
  ctx.fillText(label, 0, 0);
  if (label === '6' || label === '9') ctx.fillRect(-size * 0.22, size * 0.42, size * 0.44, Math.max(2, size * 0.07));
  ctx.restore();
}

/** Texturas das faces já prontas (ficam enquanto a página estiver aberta; poucas centenas no máximo). */
const textureCache = new Map<string, THREE.CanvasTexture>();
const MAX_CACHED_TEXTURES = 800;

function buildMesh(m: DieModel, labels: string[], edge: string): THREE.Group {
  const { vertices, faces, normals } = m.shape;
  const pos: number[] = [], nor: number[] = [], uv: number[] = [];
  const geo = new THREE.BufferGeometry();
  const materials: THREE.MeshStandardMaterial[] = [];
  let start = 0;

  faces.forEach((face, fi) => {
    const n = normals[fi];
    const center = face.reduce((acc, k) => acc.add(vertices[k]), new THREE.Vector3()).divideScalar(face.length);
    const u = vertices[face[0]].clone().sub(center).normalize();
    const w = n.clone().cross(u);
    const local = face.map(k => { const d = vertices[k].clone().sub(center); return [d.dot(u), d.dot(w)]; });
    const extent = Math.max(...local.map(([a, b]) => Math.max(Math.abs(a), Math.abs(b)))) * 2.1;
    const uvOf = (i: number) => [0.5 + local[i][0] / extent, 0.5 + local[i][1] / extent];

    for (let i = 1; i < face.length - 1; i++) {
      for (const idx of [0, i, i + 1]) {
        const v = vertices[face[idx]];
        pos.push(v.x, v.y, v.z);
        nor.push(n.x, n.y, n.z);
        uv.push(...uvOf(idx));
      }
    }
    const count = (face.length - 2) * 3;
    geo.addGroup(start, count, fi);
    start += count;

    // Mesma face (número, cores) = mesma textura, entre dados e entre rolagens: preparar centenas de
    // texturas novas travava a tela na hora de mostrar muitos dados, e o arremesso passava sem ser visto.
    const key = m.kind === 'vertex'
      ? `v|${m.shape.faces.length}|${fi}|${face.map(k => labels[k]).join(',')}|${m.color}|${m.ink}`
      : `f|${labels[fi]}|${m.fontScale}|${m.color}|${m.ink}`;
    const cached = textureCache.get(key);
    const tex = cached ?? (m.kind === 'vertex'
      // d4: cada face mostra, perto de cada ponta, o número daquela ponta (lê-se o de cima).
      ? faceTexture(ctx => face.forEach((k, i) => {
          const [fu, fv] = uvOf(i);
          const cx = TEX / 2, cy = TEX / 2, tx = fu * TEX, ty = (1 - fv) * TEX;
          const x = cx + (tx - cx) * 0.55, y = cy + (ty - cy) * 0.55;
          drawLabel(ctx, labels[k], x, y, TEX * 0.24, Math.atan2(tx - cx, -(ty - cy)));
        }), m.color, m.ink)
      : faceTexture(ctx => drawLabel(ctx, labels[fi], TEX / 2, TEX / 2, TEX * m.fontScale * (labels[fi].length > 1 ? 0.85 : 1)), m.color, m.ink));
    if (!cached && textureCache.size < MAX_CACHED_TEXTURES) { tex.userData.shared = true; textureCache.set(key, tex); }
    materials.push(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42, metalness: 0.08 }));
  });

  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const mesh = new THREE.Mesh(geo, materials);
  mesh.castShadow = true;
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 1), new THREE.LineBasicMaterial({ color: edge, transparent: true, opacity: 0.55 }));
  const group = new THREE.Group();
  group.add(mesh, edges);
  return group;
}

function disposeGroup(g: THREE.Object3D) {
  g.traverse(o => {
    const mesh = o as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
    for (const m of Array.isArray(mat) ? mat : mat ? [mat] : []) {
      const map = (m as THREE.MeshStandardMaterial).map;
      if (map && !map.userData.shared) map.dispose();
      m.dispose();
    }
  });
}

// ---------------------------------------------------------------- palco

export interface DiceStage {
  /** Rola os dados; resolve quando eles param (o resultado já pode ser anunciado). */
  roll(dice: DieRequest[], theme?: DiceTheme): Promise<void>;
  dispose(): void;
}

/** silent: sem som (vitrine da página inicial, que ninguém pediu para tocar). */
export function createDiceStage(container: HTMLElement, opts: { silent?: boolean } = {}): DiceStage {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const canvas = renderer.domElement;
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;';
  container.appendChild(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 500);
  scene.add(new THREE.AmbientLight(0xffffff, 0.75));
  const sun = new THREE.DirectionalLight(0xfff4e0, 1.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  scene.add(sun, sun.target);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: 0.38 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  /**
   * Cada rolagem é independente: várias podem estar na mesa ao mesmo tempo (todo mundo rolando
   * iniciativa junto). Cada uma tem sua gravação, sua espera e seu sumiço.
   */
  interface Throw {
    groups: THREE.Group[];
    rec: Recording;
    /** Início da animação. NaN até os dados aparecerem de fato na tela (ver tick). */
    t0: number;
    /** Quadros já desenhados antes de o relógio começar. */
    warm: number;
    last: number;
    /** Quando os dados pararam (null enquanto rolam). */
    stoppedAt: number | null;
    /** Quando começou a sumir (null antes disso). */
    fadeAt: number | null;
    resolve: () => void;
    /** Raio de cada dado, para servir de obstáculo às próximas rolagens. */
    radii: number[];
  }
  let throws: Throw[] = [];
  let raf = 0;
  let nextFromRight = Math.random() < 0.5;

  const removeThrow = (t: Throw) => {
    t.resolve();
    for (const g of t.groups) { scene.remove(g); disposeGroup(g); }
    throws = throws.filter(x => x !== t);
  };

  const clear = () => {
    cancelAnimationFrame(raf);
    raf = 0;
    for (const t of throws.slice()) removeThrow(t);
    renderer.clear();
  };

  const startFade = (t: Throw, now: number) => {
    t.fadeAt = now;
    t.groups.forEach(g => g.traverse(o => {
      const mesh = o as THREE.Mesh;
      // A sombra some junto: cada rolagem leva a sua, as outras continuam com a delas.
      if (mesh.isMesh) mesh.castShadow = false;
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
      for (const m of Array.isArray(mat) ? mat : mat ? [mat] : []) m.transparent = true;
    }));
  };

  const frameOf = (t: Throw, now: number) =>
    // O horário do quadro (now) pode vir um pouco antes de t0: nunca usar quadro negativo.
    Math.max(0, Math.min(t.last, Math.floor((now - t.t0) / (STEP * 1000))));

  const tick = (now: number) => {
    raf = 0;
    for (const t of throws.slice()) {
      try {
        // Os dois primeiros quadros mostram o dado no ponto de partida: o primeiro desenho prepara as
        // texturas na placa de vídeo e pode demorar. O relógio só começa depois, para o arremesso
        // aparecer inteiro em vez de pular direto para o fim.
        if (Number.isNaN(t.t0) && ++t.warm >= 2) {
          t.t0 = now;
          if (!opts.silent) playDiceHits(t.rec.hits.map(h => ({ delayMs: h.frame * STEP * 1000, strength: h.strength, onDie: h.onDie, first: h.first })));
        }
        const f = Number.isNaN(t.t0) ? 0 : frameOf(t, now);
        const fr = t.rec.frames[f];
        t.groups.forEach((g, i) => {
          g.position.set(fr.p[i * 3], fr.p[i * 3 + 1], fr.p[i * 3 + 2]);
          g.quaternion.set(fr.q[i * 4], fr.q[i * 4 + 1], fr.q[i * 4 + 2], fr.q[i * 4 + 3]);
        });
        if (f >= t.last && t.stoppedAt === null) { t.stoppedAt = now; t.resolve(); }
        if (t.stoppedAt !== null && t.fadeAt === null && now - t.stoppedAt >= HOLD_MS) startFade(t, now);
        if (t.fadeAt !== null) {
          const k = Math.max(0, Math.min(1, (now - t.fadeAt) / FADE_MS));
          t.groups.forEach(g => g.traverse(o => {
            const mat = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
            for (const m of Array.isArray(mat) ? mat : mat ? [mat] : []) m.opacity = (m instanceof THREE.LineBasicMaterial ? 0.55 : 1) * (1 - k);
          }));
          if (k >= 1) removeThrow(t);
        }
      } catch (err) {
        // Se algo der errado numa rolagem, ela termina mesmo assim (a bandeja nunca trava).
        console.error('Falha na animação dos dados', err);
        removeThrow(t);
      }
    }
    renderer.render(scene, camera);
    if (throws.length) raf = requestAnimationFrame(tick);
    else renderer.clear();
  };

  const kick = () => { if (!raf) raf = requestAnimationFrame(tick); };

  /** Ajusta câmera e mesa ao tamanho da área do mapa. Devolve as metades da mesa em unidades. */
  const fit = () => {
    const w = Math.max(1, container.clientWidth), h = Math.max(1, container.clientHeight);
    renderer.setSize(w, h, false);
    const ppu = Math.max(26, Math.min(46, Math.min(w, h) / 13)); // pixels por unidade: tamanho do dado na tela
    const halfW = w / 2 / ppu, halfH = h / 2 / ppu;
    camera.aspect = w / h;
    camera.position.set(0, halfH / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), 0);
    camera.up.set(0, 0, -1);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    floor.scale.set(halfW * 2, halfH * 2, 1);
    sun.position.set(-halfW * 0.4, 30, -halfH * 0.6);
    const sc = sun.shadow.camera as THREE.OrthographicCamera;
    sc.left = -halfW; sc.right = halfW; sc.top = halfH; sc.bottom = -halfH; sc.near = 1; sc.far = 80;
    sc.updateProjectionMatrix();
    return { halfW, halfH };
  };

  const roll = (requests: DieRequest[], theme: DiceTheme = DEFAULT_DICE) => new Promise<void>(done => {
    let settled = false;
    const resolve = () => { if (!settled) { settled = true; done(); } };
    const models = requests.filter(r => SUPPORTED_DICE.includes(r.sides)).flatMap(r => modelsFor(r, theme)).slice(0, MAX_VISIBLE_DICE);
    if (models.length === 0) { resolve(); return; }
    // Muitos dados na mesa: as rolagens mais antigas começam a sumir antes da hora.
    const now0 = performance.now();
    let onTable = throws.reduce((n, t) => n + (t.fadeAt === null ? t.groups.length : 0), 0);
    for (const t of throws) {
      if (onTable + models.length <= MAX_ON_TABLE) break;
      if (t.fadeAt !== null || t.stoppedAt === null) continue;
      startFade(t, now0);
      onTable -= t.groups.length;
    }
    const { halfW, halfH } = fit();
    // Os dados das outras rolagens (onde vão parar) viram obstáculos: ninguém atravessa ninguém.
    const obstacles: Obstacle[] = [];
    for (const t of throws) {
      if (t.fadeAt !== null) continue;
      const fr = t.rec.frames[t.last];
      t.radii.forEach((r, i) => obstacles.push({ x: fr.p[i * 3], y: fr.p[i * 3 + 1], z: fr.p[i * 3 + 2], r }));
    }
    // Rolagens seguidas saem de cantos alternados.
    const fromRight = nextFromRight;
    nextFromRight = !nextFromRight;
    // Bordas invisíveis um pouco para dentro: nenhum dado para cortado na beirada da tela.
    const rec = simulate(models, halfW - 1.1, halfH - 1.1, fromRight, obstacles);
    const groups = models.map((m, i) => buildMesh(m, relabel(m, rec.up[i]), theme.edge));
    groups.forEach(g => scene.add(g));
    const radii = models.map(m => Math.max(...m.shape.vertices.map(v => v.length())) * 0.8);
    throws.push({ groups, rec, t0: NaN, warm: 0, last: rec.frames.length - 1, stoppedAt: null, fadeAt: null, resolve, radii });
    kick();
  });

  return {
    roll,
    dispose() {
      clear();
      renderer.dispose();
      canvas.remove();
    },
  };
}
