
import React, { useRef, useEffect, useState, useCallback, useMemo } from 'react';
import { Character, ToolMode, Wall, MapShape, MapLayer } from '../types';
import { Scroll, scrollText } from './Scroll';
import { Nome } from './Nome';
import { woodPattern, drawOrnateName, onFontsReady } from './mesaVisual';
import type { ConditionDef } from '../lib/conditions';
import { MARKER_ICON_BY_KEY } from '../lib/markerIcons';
import { orderedMaps } from '../lib/mapLayers';
import { SHAPE_COLORS, shapeColorOf, withAlpha } from '../lib/shapeColors';
import { METERS_PER_CELL } from '../lib/limits';
import { anchorOf, nearestToken } from '../lib/groups';
import { drawGoldRing } from './goldRing';
import { Undo2, X, CopyCheck, Check } from 'lucide-react';
import { TokenConditionMenu, toggleCondition, conditionDefs, type ConditionTools } from './Conditions';

interface MapCanvasProps {
  /**
   * Arrastar da lista para o mapa: o mapa preenche esta função, que diz em que ponto do mundo (em casas,
   * com fração) fica um ponto da tela, ou null se ali não é o mapa (fora dele ou coberto por um painel).
   */
  dropRef?: React.MutableRefObject<((clientX: number, clientY: number) => { x: number; y: number; cellPx: number } | null) | null>;
  characters: Character[];
  walls: Wall[];
  shapes: MapShape[];
  onCharacterMove: (id: string, x: number, y: number) => void;
  onShapeMove: (id: string, updates: Partial<MapShape>) => void;
  onUpdateCharacter?: (id: string, updates: Partial<Character>) => void;
  /** Tokens soltos em cima da barra lateral: vão juntos para a bancada (e saem do grupo de quem fica). */
  onStoreTokens?: (ids: string[]) => void;
  /** Preenchido pelo mapa: o centro do que está na tela agora, em casas (onde "Colocar no mapa" põe o token). */
  viewCenterRef?: React.MutableRefObject<(() => { x: number; y: number } | null) | null>;
  onAddWall: (wall: Wall) => void;
  onDeleteWall: (wallId: string) => void;
  onAddShape: (shape: MapShape) => void;
  onDeleteShape: (shapeId: string) => void;
  toolMode: ToolMode;
  /** Mestre edita tudo; jogador só as próprias áreas (e não toca nas paredes). */
  isGM: boolean;
  /** Mestre: mostrar (ou não) o alcance de visão dos próprios tokens. Jogadores não são afetados. */
  showGMVision?: boolean;
  userId: string;
  /** Noite: a visão de cada personagem vai até o alcance dele. Dia: vai longe, mas paredes ainda bloqueiam. */
  nightMode: boolean;
  /** Penumbra da mesa (configuração do mestre no hub). Desligada: todo mundo vê o mapa inteiro. */
  visionEnabled: boolean;
  /** Token em destaque (hover na party). */
  highlightTokenId?: string | null;
  /** Mapas da mesa, de baixo para cima (jogador não vê os escondidos). */
  maps: MapLayer[];
  onUpdateMap: (id: string, updates: Partial<MapLayer>) => void;
  /** Mapa escolhido na ferramenta Mapas (contorno e arraste). */
  selectedMapId: string | null;
  onSelectMap: (id: string | null) => void;
  gridSize: number;
  shapeType: 'circle' | 'rectangle';
  /** Cor das áreas novas (a escolhida no menu de Áreas). */
  shapeColor: string;
  /** Marcadores da mesa e as ações de criar/apagar (menu do botão direito). */
  conditionTools: ConditionTools;
  /** Mestre: duplica tokens (botão direito → duplicar, ou Ctrl+C / Ctrl+V). `at` = casa onde colar. */
  onClone?: (sources: Character[], at?: { x: number; y: number }) => void;
  /** Cor de cada jogador (id da conta → cor): fundo dos tokens dele que não têm foto. */
  ownerColors?: Record<string, string>;
  /** Pings na tela agora (meus e dos outros). */
  pings?: MapPing[];
  /** Fiz um ping (segurar o clique ou Alt+clique). Em casas; `pull` = Shift (só vale para o mestre). */
  onPing?: (x: number, y: number, pull: boolean) => void;
  /** Levar a câmera até este ponto (em casas): o mestre deu Shift + ping. */
  cameraTo?: { x: number; y: number; n: number } | null;
}

/** Quanto tempo um ping fica na tela. */
export const PING_MS = 2200;
/** Intervalo mínimo entre dois pings meus. */
export const PING_GAP_MS = 1000;
/** Ping: "olhem aqui". x/y em casas; `gm` = do mestre (dourado, seta ornamentada). */
export interface MapPing { id: string; x: number; y: number; color: string; name: string; gm: boolean; at: number }
/** Segurar o clique parado por este tempo vira ping. */
const LONG_PRESS_MS = 500;
/** Mexer mais que isto (px na tela) antes do tempo: é arraste, não ping. */
const PRESS_SLOP = 5;
/** No dedo a mão treme mais: só conta como arrasto depois de andar isto (px). */
const TOUCH_SLOP = 10;

/** Ponto dentro do polígono (visão). */
function pointInPoly(x: number, y: number, poly: { x: number; y: number }[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/**
 * Desenha os pings em coordenadas de tela: ondas de sonar saindo do ponto (3 ondas em ~2 s) e o
 * nome de quem pingou. Ping fora da tela vira uma seta na borda apontando para ele, na cor da
 * pessoa; a do mestre é preta com borda dourada.
 */
function drawPings(ctx: CanvasRenderingContext2D, pings: MapPing[], now: number, toScreen: (x: number, y: number) => { x: number; y: number }, cellPx: number, w: number, h: number) {
  const WAVES = 3, WAVE_MS = 1100, GAP_MS = 380;
  for (const p of pings) {
    const age = now - p.at;
    if (age < 0 || age > PING_MS) continue;
    const fade = age > PING_MS - 350 ? (PING_MS - age) / 350 : 1;
    const c = toScreen(p.x, p.y);
    const margin = 24;
    const onScreen = c.x >= 80 && c.x <= w - margin && c.y >= margin && c.y <= h - margin;
    ctx.save();
    if (onScreen) {
      const maxR = Math.max(36, Math.min(160, cellPx * 1.6));
      for (let k = 0; k < WAVES; k++) {
        const t = (age - k * GAP_MS) / WAVE_MS;
        if (t < 0 || t > 1) continue;
        const r = 6 + t * maxR, a = Math.pow(1 - t, 1.4) * fade;
        ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
        // Contorno escuro por baixo: a onda aparece sobre mapa claro também.
        ctx.strokeStyle = `rgba(0,0,0,${0.55 * a})`; ctx.lineWidth = p.gm ? 6 : 5; ctx.stroke();
        ctx.globalAlpha = a; ctx.strokeStyle = p.color; ctx.lineWidth = p.gm ? 3 : 2.5; ctx.stroke();
        ctx.globalAlpha = 1;
      }
      // Centro: ponto na cor da pessoa; o do mestre é um losango dourado com borda preta.
      const pop = Math.min(1, age / 120);
      ctx.globalAlpha = fade;
      ctx.beginPath();
      if (p.gm) { const d = 8 * pop; ctx.moveTo(c.x, c.y - d); ctx.lineTo(c.x + d, c.y); ctx.lineTo(c.x, c.y + d); ctx.lineTo(c.x - d, c.y); ctx.closePath(); }
      else ctx.arc(c.x, c.y, 5 * pop, 0, Math.PI * 2);
      ctx.fillStyle = p.color; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = p.gm ? '#000' : 'rgba(0,0,0,0.7)'; ctx.stroke();
      if (p.name) {
        ctx.font = 'bold 13px Alegreya, serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.lineJoin = 'round';
        ctx.strokeText(p.name, c.x + 12, c.y - 12);
        ctx.fillStyle = p.color; ctx.fillText(p.name, c.x + 12, c.y - 12);
      }
    } else {
      // Seta na borda, no caminho entre o centro da tela e o ping.
      // Na esquerda fica a barra de ferramentas: a seta para mais para dentro, para não sumir atrás dela.
      const left = 100, right = w - 34, top = 34, bottom = h - 34;
      const cx = (left + right) / 2, cy = (top + bottom) / 2, dx = c.x - cx, dy = c.y - cy;
      const k = Math.min((right - left) / 2 / Math.max(1e-6, Math.abs(dx)), (bottom - top) / 2 / Math.max(1e-6, Math.abs(dy)));
      const ax = cx + dx * k, ay = cy + dy * k, ang = Math.atan2(dy, dx);
      const pulse = 1 + 0.12 * Math.sin(age / 110);
      ctx.translate(ax, ay); ctx.rotate(ang); ctx.scale(pulse, pulse);
      ctx.globalAlpha = fade;
      ctx.beginPath();
      if (p.gm) {
        // Mestre: a mesma seta dos jogadores, maior, preta, com moldura de ouro (bronze por fora,
        // ouro com reflexo no meio, filete fino por dentro) e um cravo dourado no centro.
        const arrow = (k: number) => { ctx.beginPath(); ctx.moveTo(19 * k, 0); ctx.lineTo(-8 * k, -14 * k); ctx.lineTo(-3 * k, 0); ctx.lineTo(-8 * k, 14 * k); ctx.closePath(); };
        ctx.lineJoin = 'miter'; ctx.miterLimit = 6;
        arrow(1);
        ctx.fillStyle = '#0d0b08'; ctx.fill();
        ctx.lineWidth = 6; ctx.strokeStyle = '#4a3418'; ctx.stroke();
        const gold = ctx.createLinearGradient(-8, -14, 12, 10);
        gold.addColorStop(0, '#f7e4a8'); gold.addColorStop(0.35, '#c99a45'); gold.addColorStop(0.6, '#f1d58c'); gold.addColorStop(1, '#9c7530');
        ctx.lineWidth = 3.5; ctx.strokeStyle = gold; ctx.stroke();
        ctx.lineWidth = 0.8; ctx.strokeStyle = 'rgba(255,244,210,0.55)'; ctx.stroke();
        ctx.translate(2, 0);
        arrow(0.52);
        ctx.lineWidth = 1; ctx.strokeStyle = '#b8914a'; ctx.stroke();
        ctx.beginPath(); ctx.arc(1, 0, 1.8, 0, Math.PI * 2); ctx.fillStyle = '#f1d58c'; ctx.fill();
      } else {
        ctx.moveTo(16, 0); ctx.lineTo(-6, -11); ctx.lineTo(-2, 0); ctx.lineTo(-6, 11); ctx.closePath();
        ctx.fillStyle = p.color; ctx.fill();
        ctx.lineJoin = 'round'; ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(0,0,0,0.8)'; ctx.stroke();
      }
    }
    ctx.restore();
  }
}

/** Alt (Option, no Mac) segurado: mexe livre, sem encaixar na grade (como no Roll20). */
const isFree = (e: { altKey: boolean }) => e.altKey;

interface Point {
  x: number;
  y: number;
}

const distToSegment = (p: Point, v: Point, w: Point) => {
  const l2 = (v.x - w.x) ** 2 + (v.y - w.y) ** 2;
  if (l2 === 0) return Math.hypot(p.x - v.x, p.y - v.y);
  let t = ((p.x - v.x) * (w.x - v.x) + (p.y - v.y) * (w.y - v.y)) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (v.x + t * (w.x - v.x)), p.y - (v.y + t * (w.y - v.y)));
};

/** De dia a visão "não tem fim" (só as paredes cortam): um raio bem maior que qualquer mapa. */
const DAY_VISION_CELLS = 1000;

/** Parede em pixels do mapa (calculada uma vez por mudança de paredes/grade, não a cada quadro). */
interface Seg { ax: number; ay: number; bx: number; by: number }
const wallSegments = (walls: Wall[], g: number): Seg[] => walls.map(w => ({ ax: w.x1 * g, ay: w.y1 * g, bx: w.x2 * g, by: w.y2 * g }));

/**
 * Polígono do que se enxerga a partir de `origin`: um raio para cada ponta de parede (e um leque de
 * 72 raios, mais os pontos onde o alcance cruza uma parede), cada um parando na parede mais perto ou no alcance. Paredes fora do alcance são
 * ignoradas de saída (de noite, quase todas).
 */
const calculateVisibilityPolygon = (origin: Point, radius: number, allSegs: Seg[]): Point[] => {
  const ox = origin.x, oy = origin.y;
  const segs = allSegs.filter(sg => distToSegment(origin, { x: sg.ax, y: sg.ay }, { x: sg.bx, y: sg.by }) < radius);
  const angles: number[] = [];
  for (const sg of segs) {
    const a1 = Math.atan2(sg.ay - oy, sg.ax - ox), a2 = Math.atan2(sg.by - oy, sg.bx - ox);
    angles.push(a1 - 0.0001, a1, a1 + 0.0001, a2 - 0.0001, a2, a2 + 0.0001);
    // Onde o alcance corta a parede: sem um raio ali, a borda do polígono ligaria a parede ao raio
    // seguinte em linha reta e "comeria" um triângulo de luz (corredores compridos).
    const sdx = sg.bx - sg.ax, sdy = sg.by - sg.ay;
    const qa = sdx * sdx + sdy * sdy, qb = 2 * ((sg.ax - ox) * sdx + (sg.ay - oy) * sdy);
    const qc = (sg.ax - ox) ** 2 + (sg.ay - oy) ** 2 - radius * radius;
    const disc = qb * qb - 4 * qa * qc;
    if (qa > 0 && disc >= 0) {
      for (const sign of [-1, 1]) {
        const t = (-qb + sign * Math.sqrt(disc)) / (2 * qa);
        if (t < 0 || t > 1) continue;
        const a = Math.atan2(sg.ay + t * sdy - oy, sg.ax + t * sdx - ox);
        angles.push(a - 0.0001, a, a + 0.0001);
      }
    }
  }
  const step = (Math.PI * 2) / 72; // leque mais fino: a borda do alcance fica redonda
  for (let a = -Math.PI; a < Math.PI; a += step) angles.push(a);
  angles.sort((x, y) => x - y);
  const points: Point[] = [];
  for (const angle of angles) {
    const dx = Math.cos(angle), dy = Math.sin(angle);
    let best = radius;
    for (const sg of segs) {
      const sdx = sg.bx - sg.ax, sdy = sg.by - sg.ay;
      const det = dx * sdy - dy * sdx;
      if (det === 0) continue;
      const qx = sg.ax - ox, qy = sg.ay - oy;
      const t = (qx * sdy - qy * sdx) / det;
      if (t <= 0 || t >= best) continue;
      const u = (qx * dy - qy * dx) / det;
      if (u >= 0 && u <= 1) best = t;
    }
    points.push({ x: ox + dx * best, y: oy + dy * best });
  }
  return points;
};

type HpBtn = 'minus' | 'plus' | 'tminus' | 'tplus';

/** Posição da barra de PV, da barra temporária (logo acima, sempre do mesmo tamanho) e dos botões. */
/** Ícones das condições como Path2D (24×24, só traço, igual ao lucide), montados uma vez. */
const iconPaths = new Map<string, Path2D>();
function conditionPath(def: ConditionDef): Path2D {
  let p = iconPaths.get(def.key);
  if (p) return p;
  p = new Path2D();
  for (const [tag, a] of def.nodes) {
    const n = (k: string) => parseFloat(a[k] ?? '0');
    if (tag === 'path') p.addPath(new Path2D(a.d));
    else if (tag === 'circle') { p.moveTo(n('cx') + n('r'), n('cy')); p.arc(n('cx'), n('cy'), n('r'), 0, Math.PI * 2); }
    else if (tag === 'line') { p.moveTo(n('x1'), n('y1')); p.lineTo(n('x2'), n('y2')); }
    else if (tag === 'rect') p.addPath(new Path2D(`M${n('x')} ${n('y')}h${n('width')}v${n('height')}h${-n('width')}Z`));
    else if (tag === 'polygon' || tag === 'polyline') p.addPath(new Path2D(`M${a.points}${tag === 'polygon' ? 'Z' : ''}`));
  }
  iconPaths.set(def.key, p);
  return p;
}

/**
 * Selos das condições na borda do token: primeiro o lado direito (de cima para baixo),
 * depois o esquerdo. Se não couber, o último vira "+n".
 */
function drawConditions(ctx: CanvasRenderingContext2D, keys: string[], lookup: Map<string, ConditionDef>, cx: number, cy: number, r: number, grid: number) {
  const defs = keys.map(k => lookup.get(k)).filter((d): d is ConditionDef => !!d);
  if (!defs.length) return;
  const b = Math.max(7, Math.min(grid * 0.15, r * 0.42));
  // Metade para fora da borda: marca o token sem tapar o rosto.
  const dist = Math.max(r, b) + b * 0.55;
  const step = (2 * b + 1.5) / dist;
  const slots: number[] = [];
  // Começa um pouco abaixo do topo para não encostar na barra de PV.
  for (let a = -Math.PI * 0.26; a <= Math.PI * 0.4 + 1e-6; a += step) slots.push(a);
  const right = slots.length;
  for (let i = 0; i < right; i++) slots.push(Math.PI - slots[i]);
  const shown = defs.length > slots.length ? slots.length - 1 : defs.length;
  const badge = (i: number) => ({ x: cx + Math.cos(slots[i]) * dist, y: cy + Math.sin(slots[i]) * dist });
  ctx.save();
  for (let i = 0; i < shown; i++) {
    const d = defs[i], { x, y } = badge(i);
    ctx.beginPath(); ctx.arc(x, y, b, 0, Math.PI * 2);
    ctx.fillStyle = '#17130f'; ctx.fill();
    ctx.lineWidth = 1.5; ctx.strokeStyle = d.color; ctx.stroke();
    const s = b * 1.25;
    ctx.save(); ctx.translate(x - s / 2, y - s / 2); ctx.scale(s / 24, s / 24);
    ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = d.color;
    ctx.stroke(conditionPath(d)); ctx.restore();
  }
  if (shown < defs.length) {
    const { x, y } = badge(shown);
    ctx.beginPath(); ctx.arc(x, y, b, 0, Math.PI * 2); ctx.fillStyle = '#17130f'; ctx.fill();
    ctx.lineWidth = 1.5; ctx.strokeStyle = '#8c7a52'; ctx.stroke();
    ctx.fillStyle = '#ddd4c4'; ctx.font = `600 ${b}px Alegreya, serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(`+${defs.length - shown}`, x, y + b * 0.05);
  }
  ctx.restore();
}

/** Caveira do token morto (mesmo traço dos ícones). */
const SKULL: ConditionDef = { key: '__skull', name: 'Morto', desc: '', color: '#d8cfc0', Icon: MARKER_ICON_BY_KEY.get('skull')!.Icon, nodes: MARKER_ICON_BY_KEY.get('skull')!.nodes };

/** Recuo do raio do token: um respiro entre o token e a linha da casa. */
const TOKEN_INSET = 4;

function hpBarBox(char: Character, grid: number) {
  const r = (char.size * grid) / 2 - TOKEN_INSET;
  const cx = char.x * grid + grid / 2, cy = char.y * grid + grid / 2;
  const barWidth = grid * 0.8 * char.size, barHeight = Math.max(10, grid * 0.15);
  const barX = cx - barWidth / 2, barY = cy - Math.max(0, r) - (barHeight + 6);
  const btn = barHeight, gap = 4;
  return { barX, barY, barWidth, barHeight, tempY: barY - barHeight - 2, btn, minusX: barX - btn - gap, plusX: barX + barWidth + gap };
}

export const MapCanvas: React.FC<MapCanvasProps> = ({
  characters: allCharacters, walls = [], shapes: allShapes = [], onCharacterMove, onShapeMove, onUpdateCharacter, onStoreTokens, viewCenterRef,
  onAddWall, onDeleteWall, onAddShape, onDeleteShape,
  toolMode, isGM, showGMVision = true, userId, nightMode, visionEnabled, highlightTokenId, maps, onUpdateMap, selectedMapId, onSelectMap, gridSize, shapeType, shapeColor, conditionTools, onClone, ownerColors, pings = [], onPing, cameraTo, dropRef
}) => {
  /**
   * Tokens levados até a bancada (ainda com o mouse/dedo apertado): somem do mapa já aqui, para a luz
   * deles não revelar nada. Ao soltar, vão para a bancada de verdade.
   */
  const [benchHide, setBenchHide] = useState<string[] | null>(null);
  const characters = useMemo(
    () => (benchHide ? allCharacters.map(c => (benchHide.includes(c.id) ? { ...c, isOnBoard: false } : c)) : allCharacters),
    [allCharacters, benchHide],
  );
  // Aura (área presa a um token) só aparece com o token dono dela no mapa: com ele na bancada, some.
  const shapes = useMemo(() => {
    if (!characters.some(c => c.groupId && c.isOnBoard === false)) return allShapes;
    return allShapes.filter(sh => anchorOf(sh, characters)?.isOnBoard !== false);
  }, [allShapes, characters]);

  // Destaque do token ao passar o mouse na party: um halo discreto que acende e apaga devagar.
  const glowId = useRef<string | null>(null);
  const glowRef = useRef(0);
  const [glow, setGlow] = useState(0);
  useEffect(() => {
    if (highlightTokenId) glowId.current = highlightTokenId;
    const target = highlightTokenId ? 1 : 0, from = glowRef.current, t0 = performance.now(), dur = 260;
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / dur), eased = k * (2 - k);
      glowRef.current = from + (target - from) * eased;
      setGlow(glowRef.current);
      if (k < 1) raf = requestAnimationFrame(step);
      else if (!target) glowId.current = null;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [highlightTokenId]);

  const canEditShape = (s: MapShape) => isGM || s.ownerId === userId;
  /** Mestre mexe em qualquer token; jogador só nos próprios (fichas que o mestre deu a ele). */
  const canControl = (c: Character) => isGM || c.ownerId === userId;
  /** Menu de condições aberto pelo botão direito num token (posição na tela). */
  const [conditionMenu, setConditionMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const closeConditionMenu = useCallback(() => setConditionMenu(null), []);
  /** "Ocultar nome/HP" esconde dos outros jogadores; o dono e o mestre continuam vendo (mais apagado). */
  // "Ocultar nome/PV" deixa o token limpo para todo mundo, mestre incluído (a ficha continua mostrando).
  // Inimigo oculto: nome e PV só para quem controla o token, nunca para os jogadores.
  const nameVisible = (c: Character) => !c.hideNameOnToken && (!c.hidden || canControl(c));
  // Morto não mostra vida (nem os botões de vida).
  const hpVisible = (c: Character) => !c.dead && !c.hideHPOnToken && (!c.hidden || canControl(c));
  const defsLookup = useMemo(() => conditionDefs(conditionTools.markers), [conditionTools.markers]);

  /** Botão de PV (ou de PV temporário) do token embaixo do ponto do mundo, se houver. */
  const hpButtonAt = (pos: { x: number; y: number }): { id: string, type: HpBtn } | null => {
    const g = Math.max(1, gridSize || 50);
    let hit: { id: string, type: HpBtn } | null = null;
    // Na ordem de desenho: o token de cima ganha.
    for (const char of drawOrder) {
      if (char.isOnBoard === false || !hpVisible(char) || !canControl(char)) continue;
      const b = hpBarBox(char, g);
      const inBtn = (x: number, y: number) => pos.x >= x && pos.x <= x + b.btn && pos.y >= y && pos.y <= y + b.btn;
      if (inBtn(b.minusX, b.barY)) hit = { id: char.id, type: 'minus' };
      if (inBtn(b.plusX, b.barY)) hit = { id: char.id, type: 'plus' };
      if ((char.hpTemp || 0) > 0) {
        if (inBtn(b.minusX, b.tempY)) hit = { id: char.id, type: 'tminus' };
        if (inBtn(b.plusX, b.tempY)) hit = { id: char.id, type: 'tplus' };
      }
    }
    return hit;
  };
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const fogCanvasRef = useRef<HTMLCanvasElement | null>(null);
  if (!fogCanvasRef.current) fogCanvasRef.current = document.createElement('canvas');
  /** Névoa do mestre, desenhada à parte para os mapas acima das paredes "furarem" ela (mesma camada das paredes). */
  const fogAreaCanvasRef = useRef<HTMLCanvasElement | null>(null);
  if (!fogAreaCanvasRef.current) fogAreaCanvasRef.current = document.createElement('canvas');

  const [scale, setScale] = useState(1);
  /**
   * Tamanho da área do mapa. Acompanha o container (não só a janela): ao abrir/fechar a barra
   * lateral a área muda de largura durante a animação, e o canvas precisa redesenhar junto,
   * senão sobra uma faixa sem mapa onde a barra estava.
   */
  const [viewport, setViewport] = useState({ w: 0, h: 0 });
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  /** Ao entrar na mesa, a câmera já abre no personagem da pessoa (o mesmo da prévia no hub). Só uma vez. */
  const openedRef = useRef(false);
  useEffect(() => {
    const el = containerRef.current; if (!el) return;
    const measure = () => {
      const w = el.clientWidth, h = el.clientHeight;
      setViewport(v => (v.w === w && v.h === h ? v : { w, h }));
      if (openedRef.current || !w || !h) return;
      openedRef.current = true;
      const mine = allCharacters.filter(c => c.ownerId === userId && c.isOnBoard !== false);
      const me = mine.find(c => !c.hidden) ?? mine[0];
      if (!me) return;
      const g = Math.max(1, gridSize || 50);
      setOffset({ x: w / 2 - (me.x + 0.5) * g * scale, y: h / 2 - (me.y + 0.5) * g * scale });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [cursor, setCursor] = useState('default');

  /** Imagens dos mapas já carregadas, por endereço. */
  const [mapImages, setMapImages] = useState<Record<string, HTMLImageElement>>({});
  const requestedMapsRef = useRef<Set<string>>(new Set());
  const [tokenImages, setTokenImages] = useState<Record<string, HTMLImageElement>>({});
  const requestedAvatarsRef = useRef<Record<string, string>>({});

  useEffect(() => {
    maps.forEach(m => {
      if (requestedMapsRef.current.has(m.image)) return;
      requestedMapsRef.current.add(m.image);
      const img = new Image(); img.src = m.image;
      img.onload = () => setMapImages(prev => ({ ...prev, [m.image]: img }));
      img.onerror = () => { requestedMapsRef.current.delete(m.image); };
    });
  }, [maps]);
  // Mapa que ainda não sabe o próprio tamanho (mesa antiga): o mestre grava assim que a imagem carrega.
  useEffect(() => {
    if (!isGM) return;
    maps.forEach(m => {
      const img = mapImages[m.image];
      if (img && (!m.w || !m.h)) onUpdateMap(m.id, { w: img.naturalWidth, h: img.naturalHeight });
    });
  }, [maps, mapImages, isGM, onUpdateMap]);

  /** Retângulo do mapa em pixels do mundo (null se o tamanho ainda não é conhecido). */
  const mapRect = (m: MapLayer, g: number) => {
    const img = mapImages[m.image];
    const w = m.w || img?.naturalWidth || 0, h = m.h || img?.naturalHeight || 0;
    if (!w || !h) return null;
    const k = g / m.cellPx;
    return { x: m.x * g, y: m.y * g, w: w * k, h: h * k };
  };
  /** Mapas que esta pessoa enxerga: o jogador não vê os escondidos. */
  // Em ordem de desenho: os de baixo das paredes primeiro (lib/mapLayers.ts).
  const shownMaps = orderedMaps(isGM ? maps : maps.filter(m => !m.hidden));
  /** Mapa de cima sob o ponto (ferramenta Mapas). */
  const mapAt = (wx: number, wy: number) => {
    const g = Math.max(1, gridSize || 50);
    for (let i = shownMaps.length - 1; i >= 0; i--) {
      const r = mapRect(shownMaps[i], g);
      if (r && wx >= r.x && wx <= r.x + r.w && wy >= r.y && wy <= r.y + r.h) return shownMaps[i];
    }
    return undefined;
  };
  /**
   * Arraste de um mapa. Mover: de onde saiu (em casas) e onde o mouse apertou. Redimensionar:
   * o canto oposto fica parado (âncora) e a proporção da imagem se mantém.
   */
  const mapDrag = useRef<
    | { mode: 'move'; id: string; startX: number; startY: number; ox: number; oy: number }
    | { mode: 'resize'; id: string; ax: number; ay: number; sx: 1 | -1; sy: 1 | -1; imgW: number; ratio: number }
    | null
  >(null);
  /** Alça (canto) do mapa escolhido sob o ponto, para redimensionar. */
  const handleAt = (wx: number, wy: number) => {
    if (!isGM || toolMode !== ToolMode.MAP || !selectedMapId) return null;
    const m = shownMaps.find(x => x.id === selectedMapId);
    const g = Math.max(1, gridSize || 50);
    const r = m && mapRect(m, g);
    if (!m || !r) return null;
    const tol = 9 / scale;
    const corners: { cx: number; cy: number; sx: 1 | -1; sy: 1 | -1 }[] = [
      { cx: r.x, cy: r.y, sx: -1, sy: -1 }, { cx: r.x + r.w, cy: r.y, sx: 1, sy: -1 },
      { cx: r.x, cy: r.y + r.h, sx: -1, sy: 1 }, { cx: r.x + r.w, cy: r.y + r.h, sx: 1, sy: 1 },
    ];
    const c = corners.find(k => Math.abs(wx - k.cx) <= tol && Math.abs(wy - k.cy) <= tol);
    return c ? { m, r, ...c } : null;
  };

  useEffect(() => {
    characters.forEach(char => {
      if (char.avatar && requestedAvatarsRef.current[char.id] !== char.avatar) {
        requestedAvatarsRef.current[char.id] = char.avatar;
        const img = new Image();
        img.crossOrigin = "Anonymous";
        img.src = char.avatar;
        img.onload = () => setTokenImages(prev => ({ ...prev, [char.id]: img }));
        img.onerror = () => {
          console.error("Avatar loading failed for", char.name);
          requestedAvatarsRef.current[char.id] = ""; // Allow retry
        };
      }
    });
  }, [characters]);

  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  /** Seleção (ferramenta Selecionar): vários tokens e áreas ao mesmo tempo. */
  const [selTokens, setSelTokens] = useState<string[]>([]);
  const [selShapes, setSelShapes] = useState<string[]>([]);
  /** Último token clicado: fica por cima de todos (com nome e barra de vida). */
  const [topTokenId, setTopTokenId] = useState<string | null>(null);
  /**
   * Ordem de desenho, de baixo para cima: mortos, inimigos/NPCs, tokens dos jogadores,
   * o próprio token (de quem está jogando), os selecionados e, por último, o clicado.
   * Empate mantém a ordem da mesa. O clique e os botões de PV seguem a mesma ordem (o de cima ganha).
   */
  const drawOrder = useMemo(() => {
    const rank = (c: Character) => c.id === topTokenId ? 5
      : selTokens.includes(c.id) ? 4
      : c.dead ? 0
      : !isGM && c.ownerId === userId ? 3
      : c.ownerId ? 2 : 1;
    return characters.map((c, i) => ({ c, i, k: rank(c) })).sort((a, b) => a.k - b.k || a.i - b.i).map(x => x.c);
  }, [characters, topTokenId, selTokens, isGM, userId]);
  /** Caixa de seleção (arrastar no vazio), em coordenadas do mundo. */
  /** tapClears: caixa aberta pelo dedo no modo "Vários"; um toque sem arrastar limpa a seleção. */
  const [marquee, setMarquee] = useState<{ x1: number; y1: number; x2: number; y2: number; additive: boolean; erase?: boolean; tapClears?: boolean } | null>(null);
  /** Arraste do grupo: posições de origem de tudo que está selecionado. */
  const groupDrag = useRef<{
    startX: number; startY: number; byCell: boolean; free: boolean;
    tokens: { id: string; x: number; y: number }[];
    shapes: { id: string; x1: number; y1: number; x2: number; y2: number }[];
    /** Deslocamento atual (em casas) e o quadro já agendado para aplicá-lo. */
    dx: number; dy: number; frame: number;
  } | null>(null);
  const applyGroupDrag = (g: NonNullable<typeof groupDrag.current>) => {
    g.frame = 0;
    // Sem Alt, token fora da grade (movido livre antes) volta a encaixar. A área anda casas inteiras
    // e mantém o próprio encaixe: círculo no meio de uma casa continua no meio (aura junto do token).
    const snap = (v: number) => (g.free ? v : Math.round(v));
    g.tokens.forEach(t => onCharacterMove(t.id, snap(t.x + g.dx), snap(t.y + g.dy)));
    g.shapes.forEach(sh => {
      const x1 = sh.x1 + g.dx, y1 = sh.y1 + g.dy;
      onShapeMove(sh.id, { x1, y1, x2: x1 + (sh.x2 - sh.x1), y2: y1 + (sh.y2 - sh.y1) });
    });
  };
  const endGroupDrag = () => {
    const g = groupDrag.current;
    if (g?.frame) { cancelAnimationFrame(g.frame); applyGroupDrag(g); }
    groupDrag.current = null;
  };
  const [hoveredWallId, setHoveredWallId] = useState<string | null>(null);
  const [hoveredShapeId, setHoveredShapeId] = useState<string | null>(null);
  const [hoveredHPBtn, setHoveredHPBtn] = useState<{ id: string, type: HpBtn } | null>(null);

  const [measurePoints, setMeasurePoints] = useState<Point[]>([]);
  const [measureGhostPoint, setMeasureGhostPoint] = useState<Point | null>(null);

  const [isDrawingWall, setIsDrawingWall] = useState(false);
  const [wallStart, setWallStart] = useState({ x: 0, y: 0 });
  const [wallCurrent, setWallCurrent] = useState({ x: 0, y: 0 });

  const [isDrawingShape, setIsDrawingShape] = useState(false);
  const [shapeStart, setShapeStart] = useState({ x: 0, y: 0 });
  const [shapeCurrent, setShapeCurrent] = useState({ x: 0, y: 0 });

  /** Tela de toque (sem mouse): barras com o que no computador é botão direito e Shift. */
  const [coarse, setCoarse] = useState(() => typeof window !== 'undefined' && window.matchMedia('(hover: none)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(hover: none)');
    const on = () => setCoarse(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  /** Toque: "Selecionar vários" ligado (vale como o Shift: toque soma/tira; arrastar no vazio faz a caixa). */
  const [multiSelect, setMultiSelect] = useState(false);

  useEffect(() => {
    if (toolMode !== ToolMode.MEASURE) {
      setMeasurePoints([]);
      setMeasureGhostPoint(null);
    }
    if (toolMode !== ToolMode.SELECT) setMultiSelect(false);
    // Trocar de ferramenta larga a parede ou a área que estava sendo mirada (senão a linha tracejada
    // ficava presa na tela e travava a régua e o arrasto do mapa).
    if (toolMode !== ToolMode.WALL) setIsDrawingWall(false);
    if (toolMode !== ToolMode.SHAPE && toolMode !== ToolMode.FOG) setIsDrawingShape(false);
    setMarquee(null);
  }, [toolMode]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isDrawingWall) setIsDrawingWall(false);
        if (isDrawingShape) setIsDrawingShape(false);
        if (measurePoints.length > 0) setMeasurePoints([]);
        setMarquee(null);
        setSelTokens([]); setSelShapes([]);
        setCursor('default');
      }
    };
    // Soltar o Alt sozinho no Windows ativa o menu do navegador: segura isso enquanto a mesa está aberta
    // (o Alt aqui é para mover livre). Em campos de texto continua normal.
    const handleAltUp = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.key === 'Alt' && !(el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)))) e.preventDefault();
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleAltUp);
    return () => { window.removeEventListener('keydown', handleKeyDown); window.removeEventListener('keyup', handleAltUp); };
  }, [isDrawingWall, isDrawingShape, measurePoints]);

  /** Casa sob o mouse (null fora do mapa): onde o Ctrl+V cola. */
  const mouseCell = useRef<{ x: number; y: number } | null>(null);
  /** Tokens copiados com Ctrl+C (como estavam na hora da cópia). */
  const clipboard = useRef<Character[]>([]);
  const copyPaste = useRef({ characters, selTokens, onClone });
  copyPaste.current = { characters, selTokens, onClone };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      const k = e.key.toLowerCase();
      if (k !== 'c' && k !== 'v') return;
      const { characters: chars, selTokens: sel, onClone: clone } = copyPaste.current;
      if (!clone) return;
      // Em campo de texto (ou com texto marcado na tela), é o copiar/colar normal.
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      if (k === 'c') {
        if (window.getSelection()?.toString()) return;
        const picked = chars.filter(c => sel.includes(c.id) && c.isOnBoard !== false);
        if (!picked.length) return;
        clipboard.current = picked;
        e.preventDefault();
      } else {
        if (!clipboard.current.length) return;
        e.preventDefault();
        clone(clipboard.current, mouseCell.current ?? undefined);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  const screenToWorld = useCallback((sx: number, sy: number) => ({
    x: (sx - offset.x) / scale,
    y: (sy - offset.y) / scale
  }), [offset, scale]);

  if (dropRef) dropRef.current = (cx, cy) => {
    const canvas = canvasRef.current;
    if (!canvas || document.elementFromPoint(cx, cy) !== canvas) return null;
    const rect = canvas.getBoundingClientRect(), g = Math.max(1, gridSize);
    const w = screenToWorld(cx - rect.left, cy - rect.top);
    return { x: w.x / g, y: w.y / g, cellPx: g * scale };
  };

  if (viewCenterRef) viewCenterRef.current = () => {
    const canvas = canvasRef.current;
    if (!canvas || !canvas.width) return null;
    const g = Math.max(1, gridSize), w = screenToWorld(canvas.width / 2, canvas.height / 2);
    return { x: w.x / g, y: w.y / g };
  };

  /** Onde o dedo/mouse está agora (tela): soltar um token em cima da barra lateral guarda ele na bancada. */
  const lastClient = useRef({ x: 0, y: 0 });
  const overBancada = (cx: number, cy: number) => {
    const el = document.elementFromPoint(cx, cy) as HTMLElement | null;
    return !!el?.closest('[data-bancada]');
  };
  const markBancada = (on: boolean) => {
    const el = document.querySelector('[data-bancada]');
    if (el && el.hasAttribute('data-drop-over') !== on) el.toggleAttribute('data-drop-over', on);
  };

  const getMouseWorldPos = useCallback((e: React.MouseEvent) => {
    const canvas = canvasRef.current; if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
  }, [screenToWorld]);

  const getSmartSnapPoint = useCallback((wx: number, wy: number, free = false) => {
    // Com Alt: exatamente onde está o mouse, sem puxar para a grade nem para a ponta de outra parede
    // (senão paredes bem curtas, uma colada na outra, ficam impossíveis).
    if (free) return { x: wx, y: wy };
    const safeGrid = Math.max(1, gridSize || 50);
    const snapDist = 15;
    let bestPoint = { x: wx, y: wy };
    let minD = Infinity;
    let foundSnap = false;

    walls.forEach(w => {
        const p1 = { x: w.x1 * safeGrid, y: w.y1 * safeGrid };
        const p2 = { x: w.x2 * safeGrid, y: w.y2 * safeGrid };
        const d1 = Math.hypot(p1.x - wx, p1.y - wy);
        const d2 = Math.hypot(p2.x - wx, p2.y - wy);
        if (d1 < snapDist && d1 < minD) { minD = d1; bestPoint = p1; foundSnap = true; }
        if (d2 < snapDist && d2 < minD) { minD = d2; bestPoint = p2; foundSnap = true; }
    });
    if (foundSnap) return bestPoint;
    return { x: Math.round(wx / safeGrid) * safeGrid, y: Math.round(wy / safeGrid) * safeGrid };
  }, [gridSize, walls]);

  // Token sob o ponteiro: a célula do token ou o círculo desenhado (tokens grandes passam da célula).
  const findTokenAt = useCallback((wx: number, wy: number) => {
    const safeGrid = Math.max(1, gridSize || 50);
    const gx = Math.floor(wx / safeGrid), gy = Math.floor(wy / safeGrid);
    // De cima para baixo, na mesma ordem em que os tokens são desenhados.
    for (let i = drawOrder.length - 1; i >= 0; i--) {
      const c = drawOrder[i];
      if (c.isOnBoard === false) continue;
      if (c.x === gx && c.y === gy) return c;
      const cx = c.x * safeGrid + safeGrid / 2, cy = c.y * safeGrid + safeGrid / 2;
      if (Math.hypot(wx - cx, wy - cy) <= ((c.size || 1) * safeGrid) / 2) return c;
    }
    return undefined;
  }, [drawOrder, gridSize]);

  /** Centro de círculo: o vértice ou o meio de casa mais perto (aura de token começa no meio dele). */
  const circleCenterSnap = (wx: number, wy: number, free: boolean) => {
    if (free) return { x: wx, y: wy };
    const g = Math.max(1, gridSize || 50);
    const v = { x: Math.round(wx / g) * g, y: Math.round(wy / g) * g };
    const c = { x: Math.floor(wx / g) * g + g / 2, y: Math.floor(wy / g) * g + g / 2 };
    return Math.hypot(wx - v.x, wy - v.y) <= Math.hypot(wx - c.x, wy - c.y) ? v : c;
  };
  /** Borda do círculo: o raio fecha em casas inteiras (1,5 m), na direção do mouse. */
  const circleEdgeSnap = (center: { x: number; y: number }, wx: number, wy: number, free: boolean) => {
    if (free) return { x: wx, y: wy };
    const g = Math.max(1, gridSize || 50);
    const d = Math.hypot(wx - center.x, wy - center.y);
    const r = Math.max(1, Math.round(d / g)) * g;
    return d < 1 ? { x: center.x + r, y: center.y } : { x: center.x + ((wx - center.x) / d) * r, y: center.y + ((wy - center.y) / d) * r };
  };

  const getGridCenter = useCallback((wx: number, wy: number) => {
    const safeGrid = Math.max(1, gridSize || 50);
    return { x: Math.floor(wx / safeGrid) * safeGrid + safeGrid / 2, y: Math.floor(wy / safeGrid) * safeGrid + safeGrid / 2 };
  }, [gridSize]);

  const segments = useMemo(() => wallSegments(walls, Math.max(1, gridSize || 50)), [walls, gridSize]);
  /**
   * Quem "enxerga" no mapa: os tokens dos jogadores. O mestre vê também a visão dos tokens dele
   * (para saber o que os inimigos enxergam); os jogadores nunca recebem essa área.
   */
  const isViewer = (c: Character) => c.isOnBoard !== false && (!!c.ownerId || (isGM && showGMVision && !c.dead));
  const viewerKey = visionEnabled
    ? characters.filter(isViewer).map(c => `${c.x},${c.y},${c.visionRange ?? 9}`).join('|')
    : '';
  const visionAreas = useMemo(() => {
    if (!visionEnabled) return [];
    const safeGrid = Math.max(1, gridSize || 50);
    return characters.filter(isViewer).map(char => {
      // Centro da casa do token (é onde ele é desenhado, de qualquer tamanho).
      const cx = (char.x * safeGrid) + (safeGrid / 2), cy = (char.y * safeGrid) + (safeGrid / 2);
      const r = nightMode ? Math.max(10, ((char.visionRange ?? 9) / 1.5) * safeGrid) : DAY_VISION_CELLS * safeGrid;
      let poly: Point[] = [];
      try { poly = calculateVisibilityPolygon({ x: cx, y: cy }, r, segments); } catch { poly = []; }
      return { poly, cx, cy, r };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewerKey, segments, nightMode, visionEnabled, gridSize, isGM, showGMVision]);

  /**
   * O desenho roda no máximo uma vez por quadro da tela: várias mudanças seguidas (mouse rápido,
   * roda do mouse) viram um desenho só.
   */
  const drawRef = useRef<() => void>(() => {});
  const frameRef = useRef(0);
  useEffect(() => () => { cancelAnimationFrame(frameRef.current); frameRef.current = 0; }, []);
  const pingsRef = useRef(pings);
  pingsRef.current = pings;
  // Ping novo: começa a animar (o desenho segue sozinho enquanto houver ping).
  useEffect(() => {
    if (pings.length && !frameRef.current) frameRef.current = requestAnimationFrame(() => { frameRef.current = 0; drawRef.current(); });
  }, [pings]);
  const offsetRef = useRef(offset);
  offsetRef.current = offset;
  // Shift + ping do mestre: a câmera desliza até o ponto (o zoom fica como está).
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!cameraTo || !canvas) return;
    const g = Math.max(1, gridSize || 50);
    const target = { x: canvas.width / 2 - cameraTo.x * g * scale, y: canvas.height / 2 - cameraTo.y * g * scale };
    const from = offsetRef.current, t0 = performance.now();
    let raf = 0;
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / 450), e = 1 - Math.pow(1 - k, 3);
      setOffset({ x: from.x + (target.x - from.x) * e, y: from.y + (target.y - from.y) * e });
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraTo]);
  // Fontes do canvas (Grenze Gotisch, Alegreya) e a madeira chegam depois: redesenha quando chegarem.
  useEffect(() => onFontsReady(() => { if (!frameRef.current) frameRef.current = requestAnimationFrame(() => { frameRef.current = 0; drawRef.current(); }); }), []);

  useEffect(() => {
   drawRef.current = () => {
    const canvas = canvasRef.current; if (!canvas || canvas.width === 0 || canvas.height === 0) return;
    const ctx = canvas.getContext('2d'); if (!ctx) return;

    const resize = () => {
      if (containerRef.current) {
        const cw = containerRef.current.clientWidth, ch = containerRef.current.clientHeight;
        if (cw > 0 && ch > 0) {
          if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
          const fog = fogCanvasRef.current; if (fog && (fog.width !== cw || fog.height !== ch)) { fog.width = cw; fog.height = ch; }
        }
      }
    };
    resize();
    const safeGrid = Math.max(1, gridSize || 50);

    ctx.fillStyle = '#1c1814'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.save(); ctx.translate(offset.x, offset.y); ctx.scale(scale, scale);
    // Mesa de madeira: o padrão acompanha o mundo (anda e dá zoom junto com o mapa).
    const wood = woodPattern(ctx);
    if (wood) { const a = screenToWorld(0, 0), b = screenToWorld(canvas.width, canvas.height); ctx.fillStyle = wood; ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y); }

    const drawMap = (m: MapLayer) => {
      const img = mapImages[m.image], r = mapRect(m, safeGrid);
      if (!img || !r) return;
      // Escondido: só o mestre vê, e apagado, para lembrar que os jogadores não veem.
      ctx.globalAlpha = m.hidden ? 0.4 : 1;
      try { ctx.drawImage(img, r.x, r.y, r.w, r.h); } catch (e) {}
      ctx.globalAlpha = 1;
    };
    // Mapas abaixo das paredes, as paredes, e por cima os mapas acima delas (cobrem as paredes).
    shownMaps.filter(m => !m.aboveWalls).forEach(drawMap);
    if (walls && walls.length > 0) {
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      walls.forEach(w => {
        const x1 = w.x1 * safeGrid, y1 = w.y1 * safeGrid, x2 = w.x2 * safeGrid, y2 = w.y2 * safeGrid;
        const isHovered = toolMode === ToolMode.ERASER && w.id === hoveredWallId;
        ctx.beginPath(); ctx.strokeStyle = isHovered ? '#ef4444' : '#f97316'; ctx.lineWidth = isHovered ? 6 : 3;
        ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        ctx.fillStyle = isHovered ? '#ef4444' : '#f97316'; ctx.beginPath(); ctx.arc(x1, y1, isHovered ? 5 : 3, 0, Math.PI * 2); ctx.arc(x2, y2, isHovered ? 5 : 3, 0, Math.PI * 2); ctx.fill();
      });
    }

    shownMaps.filter(m => m.aboveWalls).forEach(drawMap);

    ctx.beginPath(); ctx.strokeStyle = 'rgba(176, 154, 106, 0.16)'; ctx.lineWidth = 1 / scale;
    const tl = screenToWorld(0, 0), br = screenToWorld(canvas.width, canvas.height);
    for (let x = Math.floor(tl.x / safeGrid) * safeGrid; x <= Math.ceil(br.x / safeGrid) * safeGrid; x += safeGrid) { ctx.moveTo(x, tl.y); ctx.lineTo(x, br.y); }
    for (let y = Math.floor(tl.y / safeGrid) * safeGrid; y <= Math.ceil(br.y / safeGrid) * safeGrid; y += safeGrid) { ctx.moveTo(tl.x, y); ctx.lineTo(br.x, y); }
    ctx.stroke();

    if (isGM && toolMode === ToolMode.MAP) {
      for (const m of shownMaps) {
        const r = mapRect(m, safeGrid);
        if (!r) continue;
        const sel = m.id === selectedMapId;
        ctx.save();
        ctx.strokeStyle = sel ? 'rgba(176, 154, 106, 0.95)' : 'rgba(221, 212, 196, 0.25)';
        ctx.lineWidth = (sel ? 2 : 1) / scale;
        if (!sel) ctx.setLineDash([6 / scale, 4 / scale]);
        ctx.strokeRect(r.x, r.y, r.w, r.h);
        if (sel) {
          const wc = Math.round((r.w / safeGrid) * 10) / 10, hc = Math.round((r.h / safeGrid) * 10) / 10;
          const label = `${m.name || 'Mapa'} · ${wc} × ${hc} casas${m.hidden ? ' · escondido' : ''}`;
          ctx.font = `${13 / scale}px Alegreya, serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
          const tw = ctx.measureText(label).width, pad = 4 / scale;
          // Embaixo do mapa (em cima fica o pergaminho com o nome).
          const ly = r.y + r.h + 8 / scale;
          ctx.fillStyle = 'rgba(19, 17, 14, 0.88)'; ctx.fillRect(r.x, ly, tw + pad * 2, 18 / scale);
          ctx.fillStyle = 'rgba(176, 154, 106, 1)'; ctx.fillText(label, r.x + pad, ly + 14 / scale);
          // Alças nos cantos: arrastar redimensiona.
          const hs = 10 / scale;
          ctx.setLineDash([]); ctx.lineWidth = 1.5 / scale; ctx.strokeStyle = 'rgba(19, 17, 14, 0.9)'; ctx.fillStyle = 'rgba(176, 154, 106, 1)';
          for (const [hx, hy] of [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]]) {
            ctx.fillRect(hx - hs / 2, hy - hs / 2, hs, hs); ctx.strokeRect(hx - hs / 2, hy - hs / 2, hs, hs);
          }
        }
        ctx.restore();
      }
    }

    shapes.filter(sh => !sh.fog).forEach(shape => {
      const isDraggingShape = selShapes.includes(shape.id);
      const isHovered = toolMode === ToolMode.ERASER && shape.id === hoveredShapeId;
      ctx.beginPath();
      const col = shapeColorOf(shape);
      ctx.fillStyle = isHovered ? 'rgba(165, 72, 58, 0.4)' : withAlpha(col, isDraggingShape ? 0.4 : 0.16);
      ctx.strokeStyle = isHovered ? '#a5483a' : col;
      ctx.lineWidth = (isHovered || isDraggingShape) ? 4 : 2;
      const x1 = shape.x1 * safeGrid, y1 = shape.y1 * safeGrid, x2 = shape.x2 * safeGrid, y2 = shape.y2 * safeGrid;
      if (shape.type === 'circle') { const r = Math.hypot(x2 - x1, y2 - y1); ctx.arc(x1, y1, r, 0, Math.PI * 2); }
      else { ctx.rect(x1, y1, x2 - x1, y2 - y1); }
      ctx.fill(); ctx.stroke();
    });

    /*
     * Visão do grupo: o que os personagens dos jogadores enxergam juntos (paredes bloqueiam).
     * Noite: até o alcance de visão de cada um, com borda suave. Dia: até as paredes.
     * Jogador vê só isso; o mestre vê o mapa todo, com uma sombra leve onde o grupo não enxerga.
     */
    /**
     * Inimigo oculto (token do mestre): para o jogador ele é desenhado ANTES da penumbra, então fica
     * escuro como o resto do mapa, e só a parte que o grupo enxerga aparece clara (uma fresta mostra
     * só a fresta). Os outros tokens vão por cima da penumbra, como sempre.
     */
    const underFog = (c: Character) => !isGM && visionEnabled && !c.ownerId && !!c.hidden;
    // Fora do que o grupo enxerga, o inimigo oculto não aparece nem no escuro: só dentro da visão
    // (ou de um mapa acima das paredes, que fica sem penumbra) é que ele é desenhado.
    const hiddenOnes = drawOrder.filter(underFog);
    /** Clicado ou selecionado: vem inteiro (corpo, nome e barras) por cima. */
    const isFront = (c: Character) => c.id === topTokenId || selTokens.includes(c.id);
    /** Recorta no que o grupo enxerga (e nos mapas acima das paredes): o inimigo oculto só aparece ali. */
    const clipToVision = () => {
      ctx.beginPath();
      visionAreas.forEach(({ poly, cx, cy, r }) => {
        if (poly.length > 0) { ctx.moveTo(poly[0].x, poly[0].y); for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y); ctx.closePath(); }
        else { ctx.moveTo(cx + r, cy); ctx.arc(cx, cy, r, 0, Math.PI * 2); }
      });
      for (const m of shownMaps) { const mr = m.aboveWalls ? mapRect(m, safeGrid) : null; if (mr) ctx.rect(mr.x, mr.y, mr.w, mr.h); }
      ctx.clip('nonzero');
    };
    if (hiddenOnes.length) {
      ctx.save();
      clipToVision();
      drawTokens(hiddenOnes);
      ctx.restore();
    }

    if (visionEnabled && fogCanvasRef.current && fogCanvasRef.current.width > 0) {
      const fogCanvas = fogCanvasRef.current, fCtx = fogCanvas.getContext('2d');
      if (fCtx) {
          fCtx.setTransform(1, 0, 0, 1, 0, 0);
          fCtx.globalCompositeOperation = 'copy';
          fCtx.fillStyle = isGM ? 'rgba(5, 5, 5, 0.5)' : nightMode ? 'rgba(5, 5, 5, 0.94)' : 'rgba(8, 8, 10, 0.9)';
          fCtx.fillRect(0, 0, fogCanvas.width, fogCanvas.height);
          fCtx.translate(offset.x, offset.y); fCtx.scale(scale, scale);
          fCtx.globalCompositeOperation = 'destination-out';
          visionAreas.forEach(({ poly, cx, cy, r }) => {
            if (poly.length > 0) {
              fCtx.beginPath(); fCtx.moveTo(poly[0].x, poly[0].y);
              for (let i = 1; i < poly.length; i++) fCtx.lineTo(poly[i].x, poly[i].y);
              fCtx.closePath();
            } else { fCtx.beginPath(); fCtx.arc(cx, cy, r, 0, Math.PI * 2); }
            if (nightMode) {
              // Penumbra: luz plena até 30% do alcance, depois escurece aos poucos até a borda.
              const gradient = fCtx.createRadialGradient(cx, cy, r * 0.3, cx, cy, r);
              [[0, 1], [0.25, 0.86], [0.5, 0.6], [0.75, 0.3], [0.9, 0.12], [1, 0]].forEach(([at, a]) => gradient.addColorStop(at, `rgba(0, 0, 0, ${a})`));
              fCtx.fillStyle = gradient;
            } else fCtx.fillStyle = 'rgba(0, 0, 0, 1)';
            fCtx.fill();
          });
          // Mapa acima das paredes aparece limpo, sem penumbra (imagem para mostrar, ou o mapa revelado).
          fCtx.fillStyle = 'rgba(0, 0, 0, 1)';
          for (const m of shownMaps) {
            const r = m.aboveWalls ? mapRect(m, safeGrid) : null;
            if (r) fCtx.fillRect(r.x, r.y, r.w, r.h);
          }
          fCtx.setTransform(1, 0, 0, 1, 0, 0); ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); try { ctx.drawImage(fogCanvas, 0, 0); } catch (e) {} ctx.restore();
      }
    }

    if (isDrawingShape) {
       const MIN_DRAW = 6 / scale; // arraste mínimo (6 px de tela) para contar como desenho
       const dx = Math.abs(shapeCurrent.x - shapeStart.x);
       const dy = Math.abs(shapeCurrent.y - shapeStart.y);
       const isValid = shapeType === 'circle' ? (dx > MIN_DRAW || dy > MIN_DRAW) : (dx > MIN_DRAW && dy > MIN_DRAW);
       // Prévia na cor escolhida (dourado da mesa por padrão); névoa em preto; vermelho = pequena demais.
       const fogDraw = toolMode === ToolMode.FOG;
       const col = fogDraw ? '#000000' : shapeColor;
       ctx.beginPath();
       ctx.fillStyle = isValid ? withAlpha(col, fogDraw ? 0.6 : 0.3) : 'rgba(165, 72, 58, 0.3)';
       ctx.strokeStyle = isValid ? (fogDraw ? '#b09a6a' : col) : '#a5483a';
       ctx.lineWidth = 2;
       const r = Math.hypot(shapeCurrent.x - shapeStart.x, shapeCurrent.y - shapeStart.y);
       if (shapeType === 'circle') ctx.arc(shapeStart.x, shapeStart.y, r, 0, Math.PI * 2);
       else ctx.rect(shapeStart.x, shapeStart.y, shapeCurrent.x - shapeStart.x, shapeCurrent.y - shapeStart.y);
       ctx.fill(); ctx.stroke();
       // Medida enquanto desenha: raio do círculo, ou largura × altura do retângulo (em metros).
       const m = (px: number) => (Math.round((px / safeGrid) * METERS_PER_CELL * 10) / 10).toLocaleString('pt-BR');
       const label = shapeType === 'circle' ? `raio ${m(r)} m` : `${m(Math.abs(shapeCurrent.x - shapeStart.x))} × ${m(Math.abs(shapeCurrent.y - shapeStart.y))} m`;
       if (isValid) {
         ctx.save();
         ctx.font = `${14 / scale}px "Alegreya SC", serif`;
         const tw = ctx.measureText(label).width, pad = 5 / scale;
         const lx = shapeCurrent.x + 12 / scale, ly = shapeCurrent.y - 12 / scale;
         ctx.fillStyle = 'rgba(20, 16, 12, 0.85)'; ctx.fillRect(lx - pad, ly - 14 / scale, tw + pad * 2, 19 / scale);
         ctx.fillStyle = '#ddd4c4'; ctx.fillText(label, lx, ly);
         ctx.restore();
       }
       if (shapeType === 'circle' && isValid) {
         // Marca o centro (ajuda a ver se está no meio da casa).
         ctx.beginPath(); ctx.arc(shapeStart.x, shapeStart.y, 3 / scale, 0, Math.PI * 2); ctx.fillStyle = isValid ? (fogDraw ? '#b09a6a' : col) : '#a5483a'; ctx.fill();
       }
    }

    if (isDrawingWall) {
      const dist = Math.hypot(wallCurrent.x - wallStart.x, wallCurrent.y - wallStart.y);
      let isEndpoint = false;
      for (const w of walls) {
        if (Math.hypot(w.x1 * safeGrid - wallCurrent.x, w.y1 * safeGrid - wallCurrent.y) < 1 || Math.hypot(w.x2 * safeGrid - wallCurrent.x, w.y2 * safeGrid - wallCurrent.y) < 1) { isEndpoint = true; break; }
      }
      const color = (dist >= 25 || isEndpoint) ? '#4ade80' : '#ef4444';
      ctx.beginPath(); ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.setLineDash([10, 5]); ctx.moveTo(wallStart.x, wallStart.y); ctx.lineTo(wallCurrent.x, wallCurrent.y); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = color; ctx.beginPath(); ctx.arc(wallStart.x, wallStart.y, 4, 0, Math.PI*2); ctx.arc(wallCurrent.x, wallCurrent.y, 4, 0, Math.PI*2); ctx.fill();
    }

    /*
     * Névoa do mestre (áreas com fog). Jogador: pano preto por cima de tudo, só o próprio token
     * aparece em cima dele. Mestre: bem mais escuro que a penumbra, mas ainda dá para ver embaixo.
     * Ela é da camada das paredes: mapa acima das paredes cobre a névoa também (some ali).
     */
    const fogAreas = shapes.filter(sh => sh.fog);
    /** O centro do token está debaixo de uma névoa do mestre? */
    const inFogArea = (c: Character) => {
      const px = c.x * safeGrid + safeGrid / 2, py = c.y * safeGrid + safeGrid / 2;
      return fogAreas.some(sh => {
        const x1 = sh.x1 * safeGrid, y1 = sh.y1 * safeGrid, x2 = sh.x2 * safeGrid, y2 = sh.y2 * safeGrid;
        return sh.type === 'circle'
          ? Math.hypot(px - x1, py - y1) < Math.hypot(x2 - x1, y2 - y1)
          : px >= Math.min(x1, x2) && px <= Math.max(x1, x2) && py >= Math.min(y1, y2) && py <= Math.max(y1, y2);
      });
    };
    // Jogador dentro da névoa do mestre: o próprio token vai por cima dela (ele sempre se vê, até
    // clicado ou sendo arrastado). Só o token: a névoa continua escondendo o que há em volta.
    const mineInFog = (c: Character) => !isGM && c.ownerId === userId && inFogArea(c);
    const mineOnTop = (c: Character) => mineInFog(c) && !isFront(c);
    // O clicado vai por último, acima de tudo. Dentro da névoa, só se for o meu: o de outro fica
    // embaixo dela, para não aparecer onde os jogadores não podem ver.
    const frontLate = (c: Character) => isFront(c) && (!inFogArea(c) || mineInFog(c));
    drawTokens(drawOrder.filter(c => !underFog(c) && !mineOnTop(c) && !frontLate(c)));
    const fa = fogAreaCanvasRef.current, fx = fa?.getContext('2d');
    if (fogAreas.length && fa && fx) {
      if (fa.width !== canvas.width || fa.height !== canvas.height) { fa.width = canvas.width; fa.height = canvas.height; }
      fx.setTransform(1, 0, 0, 1, 0, 0); fx.clearRect(0, 0, fa.width, fa.height);
      fx.setTransform(ctx.getTransform());
      for (const sh of fogAreas) {
        const x1 = sh.x1 * safeGrid, y1 = sh.y1 * safeGrid, x2 = sh.x2 * safeGrid, y2 = sh.y2 * safeGrid;
        fx.beginPath();
        if (sh.type === 'circle') fx.arc(x1, y1, Math.hypot(x2 - x1, y2 - y1), 0, Math.PI * 2);
        else fx.rect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
        const hovered = toolMode === ToolMode.ERASER && sh.id === hoveredShapeId;
        if (isGM) {
          fx.fillStyle = hovered ? 'rgba(70, 18, 12, 0.8)' : 'rgba(0, 0, 0, 0.78)'; fx.fill();
          fx.save(); fx.setLineDash([8 / scale, 6 / scale]); fx.lineWidth = (hovered ? 3 : 1.5) / scale;
          fx.strokeStyle = hovered ? '#a5483a' : 'rgba(150, 138, 120, 0.7)'; fx.stroke(); fx.restore();
        } else { fx.fillStyle = '#000'; fx.fill(); }
      }
      fx.globalCompositeOperation = 'destination-out';
      fx.fillStyle = '#000';
      for (const m of shownMaps) { const mr = m.aboveWalls ? mapRect(m, safeGrid) : null; if (mr) fx.fillRect(mr.x, mr.y, mr.w, mr.h); }
      fx.globalCompositeOperation = 'source-over';
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(fa, 0, 0); ctx.restore();
      // Nome e barra de vida de token que está fora da névoa não somem nela (não revelam nada lá dentro):
      // redesenhados só onde a névoa os cobriu, o resto da ordem das camadas fica igual.
      const outside = drawOrder.filter(c => !underFog(c) && !mineOnTop(c) && !frontLate(c) && !inFogArea(c));
      if (outside.length) {
        ctx.save(); ctx.beginPath();
        for (const sh of fogAreas) {
          const x1 = sh.x1 * safeGrid, y1 = sh.y1 * safeGrid, x2 = sh.x2 * safeGrid, y2 = sh.y2 * safeGrid;
          if (sh.type === 'circle') { const rr = Math.hypot(x2 - x1, y2 - y1); ctx.moveTo(x1 + rr, y1); ctx.arc(x1, y1, rr, 0, Math.PI * 2); }
          else ctx.rect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
        }
        ctx.clip(); outside.forEach(drawLabels); ctx.restore();
      }
    }
    drawTokens(drawOrder.filter(mineOnTop));
    for (const c of drawOrder.filter(frontLate)) {
      // Inimigo oculto clicado: continua recortado no que o grupo enxerga.
      if (underFog(c)) { ctx.save(); clipToVision(); drawToken(c); drawLabels(c); ctx.restore(); }
      else { drawToken(c); drawLabels(c); }
    }

    /**
     * Nomes e barras de vida ficam atrás dos tokens (o que importa é ver os tokens).
     * O token clicado/selecionado vem por último e inteiro (corpo, nome e barras), acima do resto.
     */
    function drawTokens(list: Character[]) {
      const base = list.filter(c => !isFront(c));
      base.forEach(drawLabels);
      base.forEach(drawToken);
      list.filter(isFront).forEach(c => { drawToken(c); drawLabels(c); });
    }

    /** Texto branco com contorno preto (no lugar da sombra desfocada, que pesa muito). */
    function outlinedText(text: string, x: number, y: number, width: number) {
      ctx!.lineJoin = 'round'; ctx!.lineWidth = width; ctx!.strokeStyle = 'rgba(0,0,0,0.85)'; ctx!.strokeText(text, x, y);
      ctx!.fillStyle = '#efe7d7'; ctx!.fillText(text, x, y);
    }

    function drawToken(char: Character) {
      if (char.isOnBoard === false) return;
      const cx = (char.x * safeGrid) + (safeGrid / 2), cy = (char.y * safeGrid) + (safeGrid / 2), r = (char.size * safeGrid) / 2 - TOKEN_INSET, isSelected = selTokens.includes(char.id), img = tokenImages[char.id];
      if (char.id === glowId.current && glow > 0.01) {
        ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, Math.max(0, r) + 2.5, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255,255,255,${0.12 * glow})`; ctx.lineWidth = 6; ctx.stroke();
        ctx.strokeStyle = `rgba(255,255,255,${0.55 * glow})`; ctx.lineWidth = 1.5; ctx.stroke(); ctx.restore();
      }
      ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, Math.max(0, r), 0, Math.PI * 2); ctx.clip();
      // Morto: o token fica cinza e escuro (a caveira vem depois).
      if (char.dead) ctx.filter = 'grayscale(1) brightness(0.6)';
      if (img) {
        // Foto que não é quadrada (antiga ou GIF): usa o meio dela em vez de esticar.
        const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, side = Math.min(iw, ih);
        if (side > 0) ctx.drawImage(img, (iw - side) / 2, (ih - side) / 2, side, side, cx - r, cy - r, r * 2, r * 2);
      } else {
        ctx.fillStyle = (char.ownerId && ownerColors?.[char.ownerId]) || char.color; ctx.fill();
        // Nome oculto: um "?" na mesma fonte no lugar da inicial.
        const letter = nameVisible(char) ? (Array.from(char.name.trim())[0] || '') : '?';
        if (!char.dead) { ctx.fillStyle = 'rgba(239,229,208,0.9)'; ctx.font = `500 ${Math.max(12, r * 1.15)}px "Grenze Gotisch", serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(letter, cx, cy + r * 0.06); }
      }
      ctx.filter = 'none';
      if (char.dead) {
        // Véu escuro (funciona mesmo onde o filtro de cinza não existe) e a caveira no meio.
        ctx.fillStyle = 'rgba(12,10,8,0.45)'; ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
        const s = r * 1.25;
        ctx.save(); ctx.translate(cx - s / 2, cy - s / 2); ctx.scale(s / 24, s / 24);
        ctx.lineWidth = 1.8; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#d8cfc0';
        ctx.stroke(conditionPath(SKULL)); ctx.restore();
      }
      ctx.restore();
      // Anel de ouro envelhecido em volta (igual ao das listas); mais claro quando selecionado.
      drawGoldRing(ctx, cx, cy, Math.max(0, r), { selected: isSelected, dead: char.dead });
      if (isSelected) { ctx.beginPath(); ctx.arc(cx, cy, Math.max(0, r) + 4, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(176,154,106,0.35)'; ctx.lineWidth = 3; ctx.stroke(); }
      if (!char.dead && char.conditions?.length) drawConditions(ctx, char.conditions, defsLookup, cx, cy, Math.max(0, r), safeGrid);
    }

    /** Nome e barra de vida do token (camada acima dos tokens). */
    function drawLabels(char: Character) {
      if (char.isOnBoard === false) return;
      const cx = (char.x * safeGrid) + (safeGrid / 2), cy = (char.y * safeGrid) + (safeGrid / 2), r = (char.size * safeGrid) / 2 - TOKEN_INSET;
      if (nameVisible(char)) drawOrnateName(ctx, char.name, cx, cy + Math.max(0, r) + (safeGrid * 0.3), Math.max(10, safeGrid / 4));
      if (hpVisible(char)) {
        ctx.save();
        const hpPct = Math.max(0, Math.min(1, (char.hpCurrent || 0) / (char.hpMax || 1))), barWidth = safeGrid * 0.8 * char.size, barHeight = Math.max(10, safeGrid * 0.15), barX = cx - barWidth / 2, barY = cy - Math.max(0, r) - (barHeight + 6);
        if (char.hpTemp && char.hpTemp > 0) {
           const tempBarY = barY - barHeight - 2; ctx.fillStyle = '#26323a'; ctx.fillRect(barX, tempBarY, barWidth, barHeight); ctx.fillStyle = '#4a6470'; ctx.fillRect(barX, tempBarY, barWidth, barHeight); ctx.strokeStyle = 'black'; ctx.lineWidth = 1; ctx.strokeRect(barX, tempBarY, barWidth, barHeight); ctx.fillStyle = 'white'; ctx.font = `bold ${Math.max(8, barHeight * 0.7)}px Alegreya, serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; outlinedText(`+${char.hpTemp}`, barX + barWidth / 2, tempBarY + barHeight / 2, 2);
        }
        ctx.fillStyle = '#2a1712'; ctx.fillRect(barX, barY, barWidth, barHeight); ctx.fillStyle = hpPct < 0.25 ? '#a5483a' : (hpPct < 0.5 ? '#a8893a' : '#6f7d45'); ctx.fillRect(barX, barY, barWidth * hpPct, barHeight); ctx.strokeStyle = 'black'; ctx.lineWidth = 1; ctx.strokeRect(barX, barY, barWidth, barHeight);
        const hpText = `${char.hpCurrent || 0}/${char.hpMax || 1}`;
        ctx.fillStyle = 'white'; ctx.font = `bold ${Math.max(8, barHeight * 0.7)}px Alegreya, serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; outlinedText(hpText, barX + barWidth / 2, barY + barHeight / 2, 2);

        // Botões quadrados de − e + (só para quem controla o token); a barra temporária ganha os seus.
        if (canControl(char)) {
          const box = hpBarBox(char, safeGrid);
          const btn = (x: number, y: number, label: string, type: HpBtn) => {
            const hov = hoveredHPBtn?.id === char.id && hoveredHPBtn?.type === type;
            ctx.fillStyle = hov ? '#4d4337' : '#2a241d'; ctx.fillRect(x, y, box.btn, box.btn);
            ctx.strokeStyle = hov ? '#b09a6a' : '#4d4337'; ctx.lineWidth = 1; ctx.strokeRect(x, y, box.btn, box.btn);
            ctx.fillStyle = hov ? '#efe7d7' : '#ddd4c4'; ctx.font = `bold ${box.btn * 0.8}px Alegreya, serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(label, x + box.btn / 2, y + box.btn / 2);
          };
          btn(box.minusX, box.barY, '-', 'minus'); btn(box.plusX, box.barY, '+', 'plus');
          if ((char.hpTemp || 0) > 0) { btn(box.minusX, box.tempY, '-', 'tminus'); btn(box.plusX, box.tempY, '+', 'tplus'); }
        }
        ctx.restore();
      }
    }

    if (marquee) {
      const mx = Math.min(marquee.x1, marquee.x2), my = Math.min(marquee.y1, marquee.y2);
      const mw = Math.abs(marquee.x2 - marquee.x1), mh = Math.abs(marquee.y2 - marquee.y1);
      ctx.save();
      ctx.fillStyle = marquee.erase ? 'rgba(165, 72, 58, 0.12)' : 'rgba(176, 154, 106, 0.06)'; ctx.fillRect(mx, my, mw, mh);
      ctx.strokeStyle = marquee.erase ? 'rgba(192, 112, 94, 0.9)' : 'rgba(176, 154, 106, 0.75)'; ctx.lineWidth = 1 / scale; ctx.setLineDash([6 / scale, 4 / scale]);
      ctx.strokeRect(mx, my, mw, mh);
      ctx.restore();
    }

    if (measurePoints.length > 0) {
      ctx.save();
      ctx.strokeStyle = '#b09a6a';
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 5]);
      ctx.beginPath();
      ctx.moveTo(measurePoints[0].x, measurePoints[0].y);
      for (let i = 1; i < measurePoints.length; i++) {
        ctx.lineTo(measurePoints[i].x, measurePoints[i].y);
      }
      if (measureGhostPoint) {
        ctx.lineTo(measureGhostPoint.x, measureGhostPoint.y);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#b09a6a';
      measurePoints.forEach(p => {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
        ctx.fill();
      });

      // D&D Measurement Logic: Diagonal = 1 unit
      let totalGridDist = 0;
      for (let i = 0; i < measurePoints.length - 1; i++) {
        const dx = Math.abs(measurePoints[i+1].x - measurePoints[i].x);
        const dy = Math.abs(measurePoints[i+1].y - measurePoints[i].y);
        totalGridDist += Math.max(dx, dy) / safeGrid;
      }
      if (measureGhostPoint) {
        const dx = Math.abs(measureGhostPoint.x - measurePoints[measurePoints.length - 1].x);
        const dy = Math.abs(measureGhostPoint.y - measurePoints[measurePoints.length - 1].y);
        totalGridDist += Math.max(dx, dy) / safeGrid;
      }

      const distMeters = (totalGridDist * 1.5).toFixed(1);
      const labelPos = measureGhostPoint || measurePoints[measurePoints.length - 1];
      const labelText = `${distMeters} m`;
      ctx.font = 'bold 14px Alegreya, serif';
      const textWidth = ctx.measureText(labelText).width;
      const padding = 10;
      const rectW = textWidth + padding * 2;
      const rectH = 26;
      const bx = labelPos.x - rectW / 2;
      const by = labelPos.y - rectH - 15;
      ctx.fillStyle = 'rgba(19,17,14,0.88)';
      ctx.beginPath();
      if (ctx.roundRect) { ctx.roundRect(bx, by, rectW, rectH, 6); } else { ctx.rect(bx, by, rectW, rectH); }
      ctx.fill();
      ctx.strokeStyle = '#b09a6a';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = 'white';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(labelText, labelPos.x, by + rectH / 2);
      ctx.restore();
    }
    ctx.restore();
    // Pings por cima de tudo (até da névoa): só mostram um ponto, não revelam nada embaixo.
    const live = pingsRef.current;
    if (live.length) {
      drawPings(ctx, live, performance.now(), (x, y) => ({ x: offset.x + x * safeGrid * scale, y: offset.y + y * safeGrid * scale }), safeGrid * scale, canvas.width, canvas.height);
      // Enquanto houver ping, anima quadro a quadro.
      if (!frameRef.current) frameRef.current = requestAnimationFrame(() => { frameRef.current = 0; drawRef.current(); });
    }
   };
    if (!frameRef.current) frameRef.current = requestAnimationFrame(() => { frameRef.current = 0; drawRef.current(); });
  }, [visionAreas, viewport, isGM, userId, visionEnabled, glow, characters, offset, scale, nightMode, selTokens, selShapes, marquee, measurePoints, measureGhostPoint, maps, mapImages, selectedMapId, gridSize, tokenImages, walls, shapes, isDrawingWall, wallStart, wallCurrent, isDrawingShape, shapeStart, shapeCurrent, hoveredWallId, hoveredShapeId, toolMode, shapeType, shapeColor, hoveredHPBtn, defsLookup, drawOrder]);

  /** O que a borracha pega neste ponto: parede perto (só mestre) ou a área de cima que a pessoa pode editar. */
  const findEraserTarget = (worldPos: { x: number; y: number }): { wallId: string | null; shapeId: string | null } => {
    const safeGrid = Math.max(1, gridSize);
    let minWallD = Infinity, closestWallId: string | null = null;
    (isGM ? walls : []).forEach(w => { const d = distToSegment(worldPos, {x:w.x1*safeGrid,y:w.y1*safeGrid}, {x:w.x2*safeGrid,y:w.y2*safeGrid}); if (d < minWallD) { minWallD = d; closestWallId = w.id; } });
    if (closestWallId && minWallD < 20 / scale) return { wallId: closestWallId, shapeId: null };
    const shape = [...shapes].reverse().filter(canEditShape).find(s => {
      const sx1 = s.x1 * safeGrid, sy1 = s.y1 * safeGrid, sx2 = s.x2 * safeGrid, sy2 = s.y2 * safeGrid;
      return s.type === 'circle' ? Math.hypot(worldPos.x - sx1, worldPos.y - sy1) < Math.hypot(sx2 - sx1, sy2 - sy1) : worldPos.x >= Math.min(sx1, sx2) && worldPos.x <= Math.max(sx1, sx2) && worldPos.y >= Math.min(sy1, sy2) && worldPos.y <= Math.max(sy1, sy2);
    });
    return { wallId: null, shapeId: shape?.id ?? null };
  };

  /** Grupos que têm um token no mapa: a área desses grupos (aura) só anda pelo token. */
  const tokenGroups = useMemo(() => new Set(characters.filter(c => c.groupId && c.isOnBoard !== false).map(c => c.groupId!)), [characters]);

  /** Área (editável por quem clicou) sob o ponto, que dá para pegar com o clique; a de cima primeiro. */
  const shapeAt = (wx: number, wy: number) => {
    const safeGrid = Math.max(1, gridSize);
    // A névoa não se pega com a seleção (senão clicar no escuro arrastaria ela): só a borracha apaga.
    // Aura presa a um token também não: o grupo anda pelo token, e clicar no chão dentro da aura não
    // arrasta nada sem querer. Para mexer só nela, desagrupa (ou pega com a caixa de seleção).
    return [...shapes].reverse().filter(sh => !sh.fog && canEditShape(sh) && !(sh.groupId && tokenGroups.has(sh.groupId))).find(s => {
      const sx1 = s.x1 * safeGrid, sy1 = s.y1 * safeGrid, sx2 = s.x2 * safeGrid, sy2 = s.y2 * safeGrid;
      if (s.type === 'circle') return Math.hypot(wx - sx1, wy - sy1) < Math.hypot(sx2 - sx1, sy2 - sy1);
      return wx >= Math.min(sx1, sx2) && wx <= Math.max(sx1, sx2) && wy >= Math.min(sy1, sy2) && wy <= Math.max(sy1, sy2);
    });
  };

  /**
   * Grupos (horda, aura...): pegar um item pega o grupo inteiro — só o que esta pessoa pode mexer.
   */
  const withGroups = (tokenIds: string[], shapeIds: string[]) => {
    const gids = new Set<string>();
    characters.forEach(c => { if (c.groupId && tokenIds.includes(c.id)) gids.add(c.groupId); });
    shapes.forEach(sh => { if (sh.groupId && shapeIds.includes(sh.id)) gids.add(sh.groupId); });
    if (!gids.size) return { tokenIds, shapeIds };
    const t = new Set(tokenIds), sh = new Set(shapeIds);
    characters.forEach(c => { if (c.groupId && gids.has(c.groupId) && c.isOnBoard !== false && canControl(c)) t.add(c.id); });
    shapes.forEach(x => { if (x.groupId && gids.has(x.groupId) && !x.fog && canEditShape(x)) sh.add(x.id); });
    return { tokenIds: [...t], shapeIds: [...sh] };
  };

  /** Borracha arrastada: apaga tudo que encosta na caixa (paredes só o mestre; áreas e névoa que a pessoa pode editar). */
  const eraseArea = (x1: number, y1: number, x2: number, y2: number) => {
    const g = Math.max(1, gridSize || 50);
    const inBox = (x: number, y: number) => x >= x1 && x <= x2 && y >= y1 && y <= y2;
    // Dois segmentos se cruzam?
    const cross = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number) => {
      const d = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx);
      if (d === 0) return false;
      const t = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / d, u = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / d;
      return t >= 0 && t <= 1 && u >= 0 && u <= 1;
    };
    const wallHit = (w: Wall) => {
      const ax = w.x1 * g, ay = w.y1 * g, bx = w.x2 * g, by = w.y2 * g;
      return inBox(ax, ay) || inBox(bx, by)
        || cross(ax, ay, bx, by, x1, y1, x2, y1) || cross(ax, ay, bx, by, x2, y1, x2, y2)
        || cross(ax, ay, bx, by, x2, y2, x1, y2) || cross(ax, ay, bx, by, x1, y2, x1, y1);
    };
    const shapeHit = (sh: MapShape) => {
      const ax = sh.x1 * g, ay = sh.y1 * g, bx = sh.x2 * g, by = sh.y2 * g;
      if (sh.type === 'circle') {
        const r = Math.hypot(bx - ax, by - ay);
        const nx = Math.max(x1, Math.min(ax, x2)), ny = Math.max(y1, Math.min(ay, y2));
        return Math.hypot(ax - nx, ay - ny) <= r;
      }
      return Math.min(ax, bx) <= x2 && Math.max(ax, bx) >= x1 && Math.min(ay, by) <= y2 && Math.max(ay, by) >= y1;
    };
    if (isGM) walls.filter(wallHit).forEach(w => onDeleteWall(w.id));
    shapes.filter(sh => canEditShape(sh) && shapeHit(sh)).forEach(sh => onDeleteShape(sh.id));
  };

  /** Guarda de onde cada coisa selecionada saiu, para mover o grupo junto. */
  const startGroupDrag = (wx: number, wy: number, tokenIds: string[], shapeIds: string[]) => {
    const tokens = characters.filter(c => tokenIds.includes(c.id) && c.isOnBoard !== false && canControl(c)).map(c => ({ id: c.id, x: c.x, y: c.y }));
    // Áreas do grupo dos tokens arrastados vão junto, mesmo as do mestre (aura que ele prendeu no
    // token do jogador). Tokens de outros e névoa, não. O servidor só aceita a área mudar de lugar.
    // Aura vai junto só com o token dono dela (o jogador que arrasta o próprio token não leva a aura do outro).
    const moving = new Set(tokens.map(t => t.id));
    const picked = shapes
      .filter(sh => (shapeIds.includes(sh.id) && canEditShape(sh)) || moving.has(anchorOf(sh, characters)?.id ?? ''))
      .map(sh => ({ id: sh.id, x1: sh.x1, y1: sh.y1, x2: sh.x2, y2: sh.y2 }));
    // Com token no grupo, tudo anda de casa em casa (o token fica sempre encaixado na grade).
    groupDrag.current = { startX: wx, startY: wy, byCell: tokens.length > 0, free: false, tokens, shapes: picked, dx: NaN, dy: NaN, frame: 0 };
  };

  /** Arrastando a tela com Ctrl + botão esquerdo. */
  const ctrlPan = useRef(false);

  /**
   * Clique em andamento, para o ping: segurar parado ~0,5 s (qualquer ferramenta) ou Alt+clique sem
   * arrastar (seleção e mão, onde o clique não cria nada). Arrastar antes disso é o movimento normal.
   */
  const press = useRef<{ sx: number; sy: number; wx: number; wy: number; alt: boolean; shift: boolean; moved: boolean; fired: boolean; timer: number; startedWall: boolean; addedMeasure: boolean;
    /** Começou com o dedo (segurar num token seu abre o menu dele, em vez do ping). */
    touch: boolean;
    /** Trecho de parede deste clique (parede em andamento): só entra ao soltar, se não virou ping. */
    pendingWall?: { wall: Wall; to: { x: number; y: number } } } | null>(null);
  /**
   * Parede no dedo: encostar mira (a linha vai até o dedo), arrastar ajusta e o trecho só entra ao
   * soltar, onde o dedo saiu (como a régua). `start` é o começo do trecho; `cur`, onde o dedo está.
   */
  const touchWall = useRef<{ start: { x: number; y: number }; cur: { x: number; y: number } } | null>(null);
  /** Régua no dedo: com a régua já começada, encostar só mira; o ponto entra ao soltar, onde o dedo saiu. */
  const touchAim = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => () => { if (press.current) clearTimeout(press.current.timer); }, []);

  /** Manda o ping. Em cima de um token que a pessoa enxerga, centra nele ("esse aqui"). */
  const firePing = (wx: number, wy: number, pull: boolean) => {
    if (!onPing) return;
    const g = Math.max(1, gridSize || 50);
    const t = findTokenAt(wx, wy);
    const seen = (c: Character) => {
      if (isGM || !visionEnabled || c.ownerId || !c.hidden) return true;
      const cx = c.x * g + g / 2, cy = c.y * g + g / 2;
      return visionAreas.some(v => v.poly.length > 2 && pointInPoly(cx, cy, v.poly));
    };
    if (t && seen(t)) onPing(t.x + 0.5, t.y + 0.5, pull);
    else onPing(wx / g, wy / g, pull);
  };

  /** Desfaz o que o clique começou (caixa, parede, medida, arraste do token, da tela). */
  const undoPress = (p: NonNullable<typeof press.current>) => {
    p.fired = true;
    setMarquee(null);
    if (p.startedWall) setIsDrawingWall(false);
    touchWall.current = null;
    touchAim.current = null;
    if (p.addedMeasure) setMeasurePoints(prev => prev.slice(0, -1));
    setIsDrawingShape(false);
    mapDrag.current = null;
    // Token arrastado volta exatamente para onde estava.
    const g = groupDrag.current;
    if (g) { g.dx = 0; g.dy = 0; g.free = true; }
    endGroupDrag();
    ctrlPan.current = false;
    setIsDragging(false);
  };

  /**
   * Segurou parado: desfaz o que o clique começou e pinga. No dedo, segurar num token seu (com a
   * seleção) abre o menu dele, que no computador é o botão direito.
   */
  const longPress = (p: NonNullable<typeof press.current>) => {
    if (press.current !== p || p.moved) return;
    // Parede e régua no dedo: segurar parado é só mirar com calma, não ping.
    if (p.touch && (toolMode === ToolMode.WALL || toolMode === ToolMode.MEASURE)) return;
    undoPress(p);
    if (p.touch && toolMode === ToolMode.SELECT && !multiSelect) {
      const t = findTokenAt(p.wx, p.wy);
      if (t && canControl(t)) {
        setCursor('default');
        setConditionMenu({ id: t.id, x: p.sx + 6, y: p.sy + 6 });
        return;
      }
    }
    setCursor(toolMode === ToolMode.PAN ? 'grab' : 'default');
    firePing(p.wx, p.wy, p.shift);
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    const worldPos = getMouseWorldPos(e), safeGrid = Math.max(1, gridSize), snapped = getSmartSnapPoint(worldPos.x, worldPos.y, isFree(e));
    if (e.button === 1) e.preventDefault(); // botão do meio: arrasta a tela (sem a rolagem automática do navegador)
    // Ctrl + botão esquerdo: arrasta a tela com qualquer ferramenta (como o botão do meio).
    if (e.button === 0 && e.ctrlKey) {
      e.preventDefault();
      ctrlPan.current = true;
      setIsDragging(true); setDragStart({ x: e.clientX, y: e.clientY }); setCursor('grabbing');
      return;
    }
    if (e.button === 0 && onPing) {
      if (press.current) clearTimeout(press.current.timer);
      const p = {
        sx: e.clientX, sy: e.clientY, wx: worldPos.x, wy: worldPos.y, alt: e.altKey, shift: e.shiftKey, moved: false, fired: false, timer: 0, touch: pointerKind.current === 'touch',
        startedWall: toolMode === ToolMode.WALL && !isDrawingWall, addedMeasure: toolMode === ToolMode.MEASURE && !(pointerKind.current === 'touch' && measurePoints.length > 0),
      };
      p.timer = window.setTimeout(() => longPress(p), LONG_PRESS_MS);
      press.current = p;
    }
    if (toolMode === ToolMode.ERASER && e.button === 0) {
      // Clique apaga o que está embaixo; arrastar abre uma caixa e apaga tudo dentro (ao soltar).
      setMarquee({ x1: worldPos.x, y1: worldPos.y, x2: worldPos.x, y2: worldPos.y, additive: false, erase: true });
      return;
    }
    if (toolMode === ToolMode.MAP && e.button === 0 && isGM) {
      const h = handleAt(worldPos.x, worldPos.y);
      if (h) {
        const imgW = h.m.w || mapImages[h.m.image]?.naturalWidth || 0;
        mapDrag.current = { mode: 'resize', id: h.m.id, ax: h.sx > 0 ? h.r.x : h.r.x + h.r.w, ay: h.sy > 0 ? h.r.y : h.r.y + h.r.h, sx: h.sx, sy: h.sy, imgW, ratio: h.r.w / h.r.h };
        setIsDragging(true);
        return;
      }
      const m = mapAt(worldPos.x, worldPos.y);
      onSelectMap(m?.id ?? null);
      if (m) {
        mapDrag.current = { mode: 'move', id: m.id, startX: worldPos.x, startY: worldPos.y, ox: m.x, oy: m.y };
        setIsDragging(true);
        setCursor('grabbing');
      }
      return;
    }
    if (toolMode === ToolMode.MEASURE && e.button === 0 && pointerKind.current === 'touch' && measurePoints.length > 0) {
      const center = isFree(e) ? worldPos : getGridCenter(worldPos.x, worldPos.y);
      touchAim.current = center;
      setMeasureGhostPoint(center);
    }
    else if (toolMode === ToolMode.MEASURE && e.button === 0) {
      const center = isFree(e) ? worldPos : getGridCenter(worldPos.x, worldPos.y);
      setMeasurePoints(prev => [...prev, center]);
      setMeasureGhostPoint(center);
      setCursor('crosshair');
    }
    else if ((toolMode === ToolMode.SHAPE || (toolMode === ToolMode.FOG && isGM)) && e.button === 0) {
      const start = shapeType === 'circle' ? circleCenterSnap(worldPos.x, worldPos.y, isFree(e)) : snapped;
      setIsDrawingShape(true); setShapeStart(start); setShapeCurrent(start); setCursor('crosshair');
    }
    else if (toolMode === ToolMode.WALL && e.button === 0 && pointerKind.current === 'touch') {
      if (!isDrawingWall) { setIsDrawingWall(true); setWallStart(snapped); }
      touchWall.current = { start: isDrawingWall ? wallStart : snapped, cur: snapped };
      setWallCurrent(snapped);
    }
    else if (toolMode === ToolMode.WALL && e.button === 0) {
      if (!isDrawingWall) { setIsDrawingWall(true); setWallStart(snapped); setWallCurrent(snapped); setCursor('crosshair'); }
      else {
        let isEndpoint = false;
        for (const w of walls) { if (Math.hypot(w.x1 * safeGrid - snapped.x, w.y1 * safeGrid - snapped.y) < 1 || Math.hypot(w.x2 * safeGrid - snapped.x, w.y2 * safeGrid - snapped.y) < 1) { isEndpoint = true; break; } }
        // Parede curta demais costuma ser clique sem querer; com Alt (ajuste fino) aceita bem curtinha.
        const len = Math.hypot(snapped.x - wallStart.x, snapped.y - wallStart.y);
        if (len > 1 && (len >= (isFree(e) ? 3 : 25) || isEndpoint)) {
          const wall = { id: Date.now().toString(), x1: wallStart.x / safeGrid, y1: wallStart.y / safeGrid, x2: snapped.x / safeGrid, y2: snapped.y / safeGrid };
          // Segurar o clique é ping: o trecho só entra ao soltar (finishMouse), e nem entra se virou ping.
          if (press.current) press.current.pendingWall = { wall, to: snapped };
          else { onAddWall(wall); setWallStart(snapped); }
        }
      }
    } else if (e.button === 1 || toolMode === ToolMode.PAN) { setIsDragging(true); setDragStart({ x: e.clientX, y: e.clientY }); setCursor('grabbing'); }
    else if (e.button === 0 && toolMode === ToolMode.SELECT) {
      // Botões de PV e de PV temporário primeiro
      const hpHit = onUpdateCharacter ? hpButtonAt(worldPos) : null;
      const hpChar = hpHit && characters.find(c => c.id === hpHit.id);
      if (hpHit && hpChar && onUpdateCharacter) {
        const hp = hpChar.hpCurrent || 0, temp = hpChar.hpTemp || 0;
        if (hpHit.type === 'minus') onUpdateCharacter(hpChar.id, { hpCurrent: Math.max(0, hp - 1) });
        else if (hpHit.type === 'plus') onUpdateCharacter(hpChar.id, { hpCurrent: (hpChar.hpMax || 0) > 0 ? Math.max(hp, Math.min(hpChar.hpMax!, hp + 1)) : hp + 1 });
        else if (hpHit.type === 'tminus') onUpdateCharacter(hpChar.id, { hpTemp: Math.max(0, temp - 1) });
        else onUpdateCharacter(hpChar.id, { hpTemp: temp + 1 });
        return;
      }

      const hitChar = findTokenAt(worldPos.x, worldPos.y);
      // Qualquer token clicado vem para frente (até o inimigo, para ler a barra dele no meio do bolo).
      if (!e.shiftKey && !e.metaKey) setTopTokenId(hitChar?.id ?? null);
      const tok = hitChar && canControl(hitChar) ? hitChar : null;
      const shp = tok ? undefined : shapeAt(worldPos.x, worldPos.y);
      // Shift (ou Cmd no Mac) + clique soma ou tira da seleção. Ctrl ficou para arrastar a tela.
      // No dedo, o "Selecionar vários" faz o papel do Shift.
      const additive = e.shiftKey || e.metaKey || (multiSelect && pointerKind.current === 'touch');
      if (tok || shp) {
        const id = (tok ?? shp)!.id;
        const inSel = tok ? selTokens.includes(id) : selShapes.includes(id);
        const grp = withGroups(tok ? [id] : [], tok ? [] : [id]);
        if (additive) {
          setSelTokens(prev => inSel ? prev.filter(x => !grp.tokenIds.includes(x)) : [...new Set([...prev, ...grp.tokenIds])]);
          setSelShapes(prev => inSel ? prev.filter(x => !grp.shapeIds.includes(x)) : [...new Set([...prev, ...grp.shapeIds])]);
          return;
        }
        // Clicar em algo já selecionado arrasta a seleção toda; em outra coisa, seleciona ela (e o grupo dela).
        let tokenIds = selTokens, shapeIds = selShapes;
        if (!inSel) { tokenIds = grp.tokenIds; shapeIds = grp.shapeIds; setSelTokens(tokenIds); setSelShapes(shapeIds); }
        startGroupDrag(worldPos.x, worldPos.y, tokenIds, shapeIds);
        setIsDragging(true);
        setCursor('grabbing');
      } else {
        // No vazio: caixa de seleção. No dedo, arrasta a tela (como nos apps de mapa).
        if (!additive) { setSelTokens([]); setSelShapes([]); }
        if (pointerKind.current === 'touch' && !multiSelect) {
          ctrlPan.current = true;
          setIsDragging(true); setDragStart({ x: e.clientX, y: e.clientY });
          return;
        }
        setMarquee({ x1: worldPos.x, y1: worldPos.y, x2: worldPos.x, y2: worldPos.y, additive, tapClears: pointerKind.current === 'touch' && multiSelect });
      }
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    const worldPos = getMouseWorldPos(e), safeGrid = Math.max(1, gridSize);
    lastClient.current = { x: e.clientX, y: e.clientY };
    const gdrag = groupDrag.current;
    if (gdrag?.tokens.length) {
      const over = overBancada(e.clientX, e.clientY);
      markBancada(over);
      if (over) {
        // Em cima da bancada: o token volta para onde saiu (para os outros) e some do mapa (aqui).
        if (!benchHide) {
          if (gdrag.frame) cancelAnimationFrame(gdrag.frame);
          gdrag.dx = 0; gdrag.dy = 0; gdrag.free = true;
          applyGroupDrag(gdrag);
          setBenchHide(gdrag.tokens.map(t => t.id));
        }
        return;
      }
      if (benchHide) setBenchHide(null);
    }
    mouseCell.current = { x: Math.floor(worldPos.x / safeGrid), y: Math.floor(worldPos.y / safeGrid) };
    const pr = press.current;
    if (pr && !pr.moved && Math.hypot(e.clientX - pr.sx, e.clientY - pr.sy) > (pr.touch ? TOUCH_SLOP : PRESS_SLOP)) { pr.moved = true; clearTimeout(pr.timer); }

    if (marquee) {
      setMarquee(m => (m ? { ...m, x2: worldPos.x, y2: worldPos.y } : m));
      return;
    }
    if (mapDrag.current?.mode === 'resize') {
      // Redimensiona pelo canto: a largura fecha em casas inteiras (mapas de batalha costumam ter
      // um número inteiro de casas, então a grade encaixa sozinha); com Alt, livre.
      const d = mapDrag.current;
      const along = Math.max((worldPos.x - d.ax) * d.sx, (worldPos.y - d.ay) * d.sy * d.ratio);
      let w = Math.max(safeGrid / 2, along);
      if (!isFree(e)) w = Math.max(1, Math.round(w / safeGrid)) * safeGrid;
      const hgt = w / d.ratio;
      const left = d.sx > 0 ? d.ax : d.ax - w, top = d.sy > 0 ? d.ay : d.ay - hgt;
      if (d.imgW > 0) onUpdateMap(d.id, { cellPx: (d.imgW * safeGrid) / w, x: left / safeGrid, y: top / safeGrid });
      return;
    }
    if (mapDrag.current) {
      // Anda de casa em casa; com Alt, livre.
      const d = mapDrag.current;
      const dx = (worldPos.x - d.startX) / safeGrid, dy = (worldPos.y - d.startY) / safeGrid;
      const nx = d.ox + (isFree(e) ? dx : Math.round(dx)), ny = d.oy + (isFree(e) ? dy : Math.round(dy));
      const cur = maps.find(m => m.id === d.id);
      if (cur && (cur.x !== nx || cur.y !== ny)) onUpdateMap(d.id, { x: nx, y: ny });
      return;
    }
    if (toolMode === ToolMode.MAP && !isDragging) {
      const h = handleAt(worldPos.x, worldPos.y);
      if (h) { setCursor(h.sx === h.sy ? 'nwse-resize' : 'nesw-resize'); return; }
      setCursor(isGM && mapAt(worldPos.x, worldPos.y) ? 'move' : 'default');
      return;
    }

    if (isDragging) {
      const g = groupDrag.current;
      if (g) {
        // Token: anda de casa em casa (a casa sob o mouse); área sozinha: arredonda para a casa mais perto.
        const free = isFree(e);
        const rawX = (worldPos.x - g.startX) / safeGrid, rawY = (worldPos.y - g.startY) / safeGrid;
        const dx = free ? rawX : g.byCell ? Math.floor(worldPos.x / safeGrid) - Math.floor(g.startX / safeGrid) : Math.round(rawX);
        const dy = free ? rawY : g.byCell ? Math.floor(worldPos.y / safeGrid) - Math.floor(g.startY / safeGrid) : Math.round(rawY);
        if (dx !== g.dx || dy !== g.dy || free !== g.free) {
          g.dx = dx; g.dy = dy; g.free = free;
          if (!g.frame) g.frame = requestAnimationFrame(() => applyGroupDrag(g));
        }
      } else if (toolMode === ToolMode.PAN || e.buttons === 4 || ctrlPan.current) {
        setOffset(prev => ({ x: prev.x + (e.clientX - dragStart.x), y: prev.y + (e.clientY - dragStart.y) }));
        setDragStart({ x: e.clientX, y: e.clientY });
      }
      return;
    }

    if (isDrawingShape) {
      setShapeCurrent(shapeType === 'circle' ? circleEdgeSnap(shapeStart, worldPos.x, worldPos.y, isFree(e)) : getSmartSnapPoint(worldPos.x, worldPos.y, isFree(e)));
      return;
    }
    if (isDrawingWall || touchWall.current) {
      const pt = getSmartSnapPoint(worldPos.x, worldPos.y, isFree(e));
      setWallCurrent(pt);
      if (touchWall.current) touchWall.current.cur = pt;
      return;
    }

    if (toolMode === ToolMode.ERASER) {
       const target = findEraserTarget(worldPos);
       setHoveredWallId(target.wallId); setHoveredShapeId(target.shapeId);
       setCursor(target.wallId || target.shapeId ? 'pointer' : 'default');
       return;
    }

    if (toolMode === ToolMode.MEASURE) {
      const ghost = isFree(e) ? worldPos : getGridCenter(worldPos.x, worldPos.y);
      setMeasureGhostPoint(prev => (prev && prev.x === ghost.x && prev.y === ghost.y ? prev : ghost));
      if (touchAim.current) touchAim.current = ghost;
    }

    // Selection hovers and HP button hovers
    const tokenUnder = findTokenAt(worldPos.x, worldPos.y);
    const hoveredToken = !!tokenUnder && canControl(tokenUnder);
    // Mãozinha só onde o clique pega a área (não na névoa nem na aura presa a um token).
    const hoveredShape = !!shapeAt(worldPos.x, worldPos.y);

    const hpBtnMatch = toolMode === ToolMode.SELECT ? hpButtonAt(worldPos) : null;

    setHoveredHPBtn(prev => (prev?.id === hpBtnMatch?.id && prev?.type === hpBtnMatch?.type ? prev : hpBtnMatch));

    if (hpBtnMatch) {
      setCursor('pointer');
    } else if (toolMode === ToolMode.MEASURE || toolMode === ToolMode.WALL || toolMode === ToolMode.SHAPE || toolMode === ToolMode.FOG) {
      setCursor('crosshair');
    } else if (hoveredToken && toolMode === ToolMode.SELECT) {
      setCursor('grab');
    } else if (hoveredShape && toolMode === ToolMode.SELECT) {
      setCursor('grab');
    } else {
      setCursor(toolMode === ToolMode.PAN ? 'grab' : 'default');
    }
  };

  const handleMouseUp = () => finishMouse(false);
  // Ao sair do canvas: igual a soltar o mouse, mas a caixa da borracha por área é cancelada sem apagar.
  const handleMouseLeave = () => { mouseCell.current = null; finishMouse(true); };
  const finishMouse = (leaving: boolean) => {
    const pr = press.current;
    press.current = null;
    if (pr) {
      clearTimeout(pr.timer);
      // Alt+clique sem arrastar: ping (só onde o clique não cria nada; nas outras, Alt é "livre").
      if (!leaving && pr.alt && !pr.moved && !pr.fired && (toolMode === ToolMode.SELECT || toolMode === ToolMode.PAN)) firePing(pr.wx, pr.wy, pr.shift);
      // Trecho de parede do clique: entra agora, a não ser que o clique tenha virado ping.
      if (pr.pendingWall && !pr.fired) { onAddWall(pr.pendingWall.wall); setWallStart(pr.pendingWall.to); }
      // Parede no dedo: o trecho vai do começo até onde o dedo saiu. Só encostar (sem arrastar) no
      // começo apenas marca o ponto inicial.
      const tw = touchWall.current;
      touchWall.current = null;
      if (tw && !leaving && !pr.fired) {
        const g = Math.max(1, gridSize), d = Math.hypot(tw.cur.x - tw.start.x, tw.cur.y - tw.start.y);
        const onEnd = walls.some(w => Math.hypot(w.x1 * g - tw.cur.x, w.y1 * g - tw.cur.y) < 1 || Math.hypot(w.x2 * g - tw.cur.x, w.y2 * g - tw.cur.y) < 1);
        if (d > 1 && (d >= 25 || onEnd)) {
          onAddWall({ id: Date.now().toString(), x1: tw.start.x / g, y1: tw.start.y / g, x2: tw.cur.x / g, y2: tw.cur.y / g });
          setWallStart(tw.cur);
        }
        setWallCurrent(tw.cur);
      }
      // Régua no dedo: o ponto entra ao soltar, onde o dedo saiu (no mouse, o ponto é o clique).
      // Com a régua já começada, encostar só mirou; no primeiro toque, o começo já entrou ao encostar
      // e arrastar marca também o fim.
      const aim = touchAim.current;
      touchAim.current = null;
      const gp = aim ?? (pr.moved ? measureGhostPoint : null);
      if (!leaving && pr.touch && !pr.fired && toolMode === ToolMode.MEASURE && gp) {
        setMeasurePoints(prev => (prev.length && prev[prev.length - 1].x === gp.x && prev[prev.length - 1].y === gp.y ? prev : [...prev, gp]));
      }
    }
    mapDrag.current = null;
    if (ctrlPan.current) { ctrlPan.current = false; setIsDragging(false); setCursor('default'); return; }
    if (marquee?.erase && leaving) {
      setHoveredWallId(null); setHoveredShapeId(null); setMarquee(null);
    } else if (marquee?.erase) {
      const x1 = Math.min(marquee.x1, marquee.x2), x2 = Math.max(marquee.x1, marquee.x2);
      const y1 = Math.min(marquee.y1, marquee.y2), y2 = Math.max(marquee.y1, marquee.y2);
      if (x2 - x1 > 4 / scale || y2 - y1 > 4 / scale) eraseArea(x1, y1, x2, y2);
      else {
        // Clique simples: o alvo é calculado no próprio clique (no toque não existe "hover" antes).
        const target = findEraserTarget({ x: marquee.x1, y: marquee.y1 });
        if (target.wallId) onDeleteWall(target.wallId); else if (target.shapeId) onDeleteShape(target.shapeId);
      }
      setHoveredWallId(null); setHoveredShapeId(null);
      setMarquee(null);
    } else if (marquee) {
      const safeGrid = Math.max(1, gridSize || 50);
      const x1 = Math.min(marquee.x1, marquee.x2), x2 = Math.max(marquee.x1, marquee.x2);
      const y1 = Math.min(marquee.y1, marquee.y2), y2 = Math.max(marquee.y1, marquee.y2);
      // Um clique sem arrastar só limpou a seleção (feito ao apertar).
      if (x2 - x1 > 4 / scale || y2 - y1 > 4 / scale) {
        // Token entra se o centro estiver na caixa; área, se encostar nela.
        const tokens = characters.filter(c => {
          if (c.isOnBoard === false || !canControl(c)) return false;
          const cx = c.x * safeGrid + safeGrid / 2, cy = c.y * safeGrid + safeGrid / 2;
          return cx >= x1 && cx <= x2 && cy >= y1 && cy <= y2;
        }).map(c => c.id);
        const picked = shapes.filter(sh => !sh.fog && canEditShape(sh)).filter(sh => {
          const ax = sh.x1 * safeGrid, ay = sh.y1 * safeGrid, bx = sh.x2 * safeGrid, by = sh.y2 * safeGrid;
          const r = Math.hypot(bx - ax, by - ay);
          const [l, rt, t, b] = sh.type === 'circle' ? [ax - r, ax + r, ay - r, ay + r] : [Math.min(ax, bx), Math.max(ax, bx), Math.min(ay, by), Math.max(ay, by)];
          return l <= x2 && rt >= x1 && t <= y2 && b >= y1;
        }).map(sh => sh.id);
        const all = withGroups(tokens, picked);
        if (marquee.additive) {
          setSelTokens(prev => [...new Set([...prev, ...all.tokenIds])]);
          setSelShapes(prev => [...new Set([...prev, ...all.shapeIds])]);
        } else { setSelTokens(all.tokenIds); setSelShapes(all.shapeIds); }
      } else if (marquee.tapClears) {
        // Dedo no modo "Vários": tocar no vazio (sem arrastar) solta tudo e desliga o modo.
        setSelTokens([]); setSelShapes([]); setMultiSelect(false);
      }
      setMarquee(null);
    }
    // Token arrastado e solto em cima da barra lateral: vai para a bancada (as áreas presas voltam ao lugar).
    const gd = groupDrag.current;
    if (gd && !leaving && gd.tokens.length && onUpdateCharacter && overBancada(lastClient.current.x, lastClient.current.y)) {
      if (gd.frame) cancelAnimationFrame(gd.frame);
      gd.dx = 0; gd.dy = 0; gd.free = true;
      applyGroupDrag(gd);
      if (onStoreTokens) onStoreTokens(gd.tokens.map(t => t.id));
      else gd.tokens.forEach(t => onUpdateCharacter(t.id, { isOnBoard: false }));
      groupDrag.current = null;
      setSelTokens([]);
    }
    markBancada(false);
    setBenchHide(null);
    endGroupDrag();
    if (isDrawingShape) {
      const MIN_DRAW = 6 / scale; // clique com tremida não cria forma
      const dx = Math.abs(shapeCurrent.x - shapeStart.x);
      const dy = Math.abs(shapeCurrent.y - shapeStart.y);
      const isValid = shapeType === 'circle' ? (dx > MIN_DRAW || dy > MIN_DRAW) : (dx > MIN_DRAW && dy > MIN_DRAW);
      if (isValid) {
        const safeGrid = Math.max(1, gridSize || 50);
        onAddShape({ id: Date.now().toString(), type: shapeType, x1: shapeStart.x / safeGrid, y1: shapeStart.y / safeGrid, x2: shapeCurrent.x / safeGrid, y2: shapeCurrent.y / safeGrid, color: shapeColor, ownerId: userId, ...(toolMode === ToolMode.FOG ? { fog: true } : {}) });
      }
      setIsDrawingShape(false);
    }
    setIsDragging(false);
    setCursor(toolMode === ToolMode.PAN ? 'grab' : (isDrawingWall || isDrawingShape || toolMode === ToolMode.MEASURE ? 'crosshair' : 'default'));
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault(); const worldPos = getMouseWorldPos(e), newScale = Math.max(0.2, Math.min(5, scale - e.deltaY * 0.001));
    const rect = canvasRef.current!.getBoundingClientRect();
    setOffset({ x: (e.clientX - rect.left) - worldPos.x * newScale, y: (e.clientY - rect.top) - worldPos.y * newScale }); setScale(newScale);
  };

  /**
   * Botão direito: primeiro cancela o que estiver desenhando/medindo; se não havia nada,
   * num token que a pessoa controla abre o menu de condições.
   */
  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    // Segurar o dedo também gera "botão direito" no celular: ali quem decide é o longPress (ping ou menu).
    if (pointerKind.current === 'touch') return;
    // No Mac, Ctrl + clique também gera "clique direito": ali ele é o arrasto da tela, não o menu.
    if (e.ctrlKey && e.button === 0) return;
    const busy = isDrawingWall || isDrawingShape || measurePoints.length > 0;
    if (isDrawingWall) setIsDrawingWall(false);
    if (isDrawingShape) setIsDrawingShape(false);
    if (measurePoints.length > 0) setMeasurePoints([]);
    if (busy) return;
    const pos = getMouseWorldPos(e);
    const hit = findTokenAt(pos.x, pos.y);
    if (hit && canControl(hit)) setConditionMenu({ id: hit.id, x: e.clientX + 6, y: e.clientY + 6 });
  };
  const menuChar = conditionMenu ? characters.find(c => c.id === conditionMenu.id) : undefined;

  /*
   * Toque: o mapa escuta "ponteiros" (mouse, dedo ou caneta) e repassa para os mesmos tratadores do
   * mouse. Um dedo faz o que o clique faz (no vazio, com a seleção, arrasta a tela); dois dedos dão
   * zoom e arrastam a tela, e cancelam o que o primeiro dedo tinha começado.
   */
  const pointerKind = useRef<string>('mouse');
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; midX: number; midY: number; scale: number; ox: number; oy: number } | null>(null);
  /** Depois de uma pinça, o dedo que sobrou não faz nada até todos saírem da tela. */
  const pinchCooldown = useRef(false);

  const startPinch = () => {
    const [a, b] = [...fingers.current.values()];
    const rect = canvasRef.current!.getBoundingClientRect();
    pinch.current = {
      dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      midX: (a.x + b.x) / 2 - rect.left, midY: (a.y + b.y) / 2 - rect.top,
      scale, ox: offset.x, oy: offset.y,
    };
  };
  const movePinch = () => {
    const pz = pinch.current;
    if (!pz || fingers.current.size < 2) return;
    const [a, b] = [...fingers.current.values()];
    const rect = canvasRef.current!.getBoundingClientRect();
    const midX = (a.x + b.x) / 2 - rect.left, midY = (a.y + b.y) / 2 - rect.top;
    const newScale = Math.max(0.2, Math.min(5, pz.scale * Math.hypot(a.x - b.x, a.y - b.y) / pz.dist));
    // O ponto do mundo que estava entre os dedos continua entre os dedos.
    const wx = (pz.midX - pz.ox) / pz.scale, wy = (pz.midY - pz.oy) / pz.scale;
    setScale(newScale);
    setOffset({ x: midX - wx * newScale, y: midY - wy * newScale });
  };

  const onPointerDown = (e: React.PointerEvent) => {
    pointerKind.current = e.pointerType;
    lastClient.current = { x: e.clientX, y: e.clientY };
    if (e.pointerType !== 'touch') {
      handleMouseDown(e);
      // Pegou um token: o mapa segura o mouse mesmo fora dele (para levar o token até a bancada).
      if (groupDrag.current?.tokens.length) { try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* sem captura: só não sai do mapa */ } }
      return;
    }
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.current.size === 2) {
      // Segundo dedo: vira pinça; o que o primeiro começou é desfeito (sem ping).
      const pr = press.current;
      if (pr) { clearTimeout(pr.timer); undoPress(pr); press.current = null; }
      else { setMarquee(null); ctrlPan.current = false; setIsDragging(false); }
      pinchCooldown.current = true;
      startPinch();
      return;
    }
    if (fingers.current.size > 2 || pinchCooldown.current) return;
    handleMouseDown(e);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (e.pointerType !== 'touch') { handleMouseMove(e); return; }
    if (!fingers.current.has(e.pointerId)) return;
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current) { movePinch(); return; }
    if (pinchCooldown.current) return;
    handleMouseMove(e);
  };
  const endFinger = (e: React.PointerEvent, leaving: boolean) => {
    fingers.current.delete(e.pointerId);
    if (fingers.current.size < 2) pinch.current = null;
    if (pinchCooldown.current) { if (!fingers.current.size) pinchCooldown.current = false; return; }
    if (leaving) handleMouseLeave(); else handleMouseUp();
  };
  const onPointerUp = (e: React.PointerEvent) => {
    if (e.pointerType !== 'touch') { handleMouseUp(); return; }
    if (fingers.current.has(e.pointerId)) endFinger(e, false);
  };
  const onPointerLeave = (e: React.PointerEvent) => {
    if (e.pointerType !== 'touch') handleMouseLeave();
  };
  const onPointerCancel = (e: React.PointerEvent) => {
    if (e.pointerType !== 'touch') { handleMouseLeave(); return; }
    if (fingers.current.has(e.pointerId)) endFinger(e, true);
  };

  // Barra da seleção: agrupar/desagrupar e cor das áreas escolhidas.
  const pickedTokens = toolMode === ToolMode.SELECT ? characters.filter(c => selTokens.includes(c.id) && canControl(c)) : [];
  const pickedShapes = toolMode === ToolMode.SELECT ? shapes.filter(sh => selShapes.includes(sh.id) && canEditShape(sh)) : [];
  const pickedCount = pickedTokens.length + pickedShapes.length;
  const pickedGroups = new Set([...pickedTokens, ...pickedShapes].map(x => x.groupId).filter(Boolean));
  // "Agrupar" quando há mais de um item e eles ainda não são exatamente um grupo só.
  // Também não oferece se algum item escolhido está num grupo com peças que a pessoa não pode editar (aura do mestre).
  const groupsAllMine = characters.every(c => !c.groupId || !pickedGroups.has(c.groupId) || canControl(c))
    && shapes.every(sh => !sh.groupId || !pickedGroups.has(sh.groupId) || canEditShape(sh));
  const canGroup = pickedCount > 1 && groupsAllMine && !(pickedGroups.size === 1 && [...pickedTokens, ...pickedShapes].every(x => x.groupId));
  // Desagrupar só quem pode mexer em tudo do grupo (o jogador não desfaz a aura que o mestre prendeu nele).
  const canUngroup = pickedGroups.size > 0
    && characters.every(c => !c.groupId || !pickedGroups.has(c.groupId) || canControl(c))
    && shapes.every(sh => !sh.groupId || !pickedGroups.has(sh.groupId) || canEditShape(sh));
  const setGroup = (gid: string | undefined) => {
    pickedTokens.forEach(c => onUpdateCharacter?.(c.id, { groupId: gid }));
    // A área guarda o token que ela segue: o que ela já seguia, se ele entrou no grupo; senão o token
    // mais perto do centro dela (o que está dentro da aura). Juntar depois outro jogador não "rouba" a aura.
    pickedShapes.forEach(sh => {
      if (!gid) { onShapeMove(sh.id, { groupId: undefined, anchorId: undefined }); return; }
      const had = sh.groupId ? anchorOf(sh, characters) : undefined;
      const anchor = (had && pickedTokens.some(t => t.id === had.id) ? had : undefined) ?? nearestToken(sh, pickedTokens);
      onShapeMove(sh.id, { groupId: gid, anchorId: anchor?.id });
    });
  };

  return (
    <div ref={containerRef} className="flex-1 w-full h-full relative overflow-hidden bg-[#1c1814]" style={{ cursor }}>
      {conditionMenu && menuChar && (
        <TokenConditionMenu
          x={conditionMenu.x}
          y={conditionMenu.y}
          name={menuChar.name}
          value={menuChar.conditions ?? []}
          onToggle={(k) => onUpdateCharacter(menuChar.id, { conditions: toggleCondition(menuChar.conditions ?? [], k) })}
          tools={conditionTools}
          dead={!!menuChar.dead}
          onToggleDead={() => onUpdateCharacter(menuChar.id, { dead: !menuChar.dead })}
          onDuplicate={onClone ? () => onClone([menuChar]) : undefined}
          onClose={closeConditionMenu}
        />
      )}
      {/* Toque: a régua não tem botão direito; estes botões desfazem o último ponto e limpam. */}
      {coarse && toolMode === ToolMode.MEASURE && measurePoints.length > 0 && (
        <div className="madeira absolute bottom-16 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1 p-1 border border-fantasy-600 rounded-sm shadow-[0_12px_32px_rgba(0,0,0,0.6)] text-[14px] phone:text-[13px] text-[#ddd4c4]">
          <button onClick={() => { const next = measurePoints.slice(0, -1); setMeasurePoints(next); setMeasureGhostPoint(next.length ? next[next.length - 1] : null); }} className="h-9 px-3 inline-flex items-center gap-1.5 rounded-sm active:bg-black/30" aria-label="Desfazer o último ponto"><Undo2 size={15} /> Desfazer</button>
          <button onClick={() => { setMeasurePoints([]); setMeasureGhostPoint(null); }} className="h-9 px-3 inline-flex items-center gap-1.5 rounded-sm text-[#c0705e] active:bg-black/30"><X size={15} /> Limpar</button>
        </div>
      )}
      {/* Toque: no PC a parede termina com Esc ou botão direito; no dedo, por este botão. */}
      {coarse && toolMode === ToolMode.WALL && isDrawingWall && (
        <button
          onClick={() => { setIsDrawingWall(false); setCursor('default'); }}
          className="madeira absolute top-2 right-2 z-20 h-9 px-3 inline-flex items-center gap-1.5 border border-fantasy-600 rounded-sm shadow-[0_12px_32px_rgba(0,0,0,0.6)] text-[13.5px] text-[#ddd4c4] active:bg-black/30"
        >
          <Check size={15} /> Terminar parede
        </button>
      )}
      {/* Toque: sem Shift, este botão liga a seleção de vários (para agrupar, mudar cor etc.).
          Só aparece depois de escolher um token ou uma área (ou enquanto estiver ligado).
          Fica no canto de cima à direita: embaixo ele tapava o nome Penumbra e brigava com o dado. */}
      {coarse && toolMode === ToolMode.SELECT && (pickedCount > 0 || multiSelect) && (
        <button
          onClick={() => setMultiSelect(m => !m)}
          aria-pressed={multiSelect}
          aria-label="Selecionar vários"
          title="Selecionar vários: cada toque soma ou tira da seleção; arrastar no vazio faz a caixa"
          className={`madeira absolute top-2 right-2 z-20 h-9 px-2.5 inline-flex items-center gap-1.5 border rounded-sm shadow-[0_12px_32px_rgba(0,0,0,0.6)] text-[13.5px] phone:text-[12.5px] ${multiSelect ? 'border-fantasy-accent text-fantasy-accent' : 'border-fantasy-600 text-[#ddd4c4]'}`}
        >
          <CopyCheck size={15} /> Vários
        </button>
      )}
      {pickedCount > 0 && (canGroup || canUngroup || pickedShapes.length > 0) && (
        <div className="madeira absolute bottom-16 left-1/2 -translate-x-1/2 z-20 flex flex-wrap justify-center items-center gap-3 px-3 py-2 w-max max-w-[calc(100%-1rem)] border border-fantasy-600 rounded-sm shadow-[0_12px_32px_rgba(0,0,0,0.6)] text-[14px] phone:text-[13px] text-[#ddd4c4]" onMouseDown={(e) => e.stopPropagation()}>
          <span className="text-[#968a78]">{pickedCount} {pickedCount === 1 ? 'item' : 'itens'}</span>
          {canGroup && <button onClick={() => setGroup(`g${Date.now()}`)} className="px-2 py-0.5 rounded-sm border border-[#4d4337] hover:border-[#b09a6a] hover:text-[#c6b07e] transition-colors" title="Junta a seleção num grupo: clicar num item pega todos, e eles andam juntos">Agrupar</button>}
          {canUngroup && <button onClick={() => setGroup(undefined)} className="px-2 py-0.5 rounded-sm border border-[#4d4337] hover:border-[#b09a6a] hover:text-[#c6b07e] transition-colors" title="Separa os itens do grupo">Desagrupar</button>}
          {pickedShapes.length > 0 && (
            <div className="flex items-center gap-1.5 pl-1" title="Cor das áreas selecionadas">
              {SHAPE_COLORS.map(c => (
                <button key={c.hex} onClick={() => pickedShapes.forEach(sh => onShapeMove(sh.id, { color: c.hex }))} aria-label={c.name} title={c.name}
                  className={`w-5 h-5 rounded-full border transition-transform hover:scale-110 ${pickedShapes.every(sh => shapeColorOf(sh) === c.hex) ? 'border-[#ddd4c4] ring-1 ring-[#ddd4c4]/50' : 'border-black/40'}`}
                  style={{ background: c.hex }} />
              ))}
            </div>
          )}
        </div>
      )}
      {/* Nome de cada mapa num pergaminho, em cima dele (todos veem; o mestre vê o dos escondidos apagado). */}
      {shownMaps.map(m => {
        const r = mapRect(m, Math.max(1, gridSize || 50));
        if (!r || !m.name.trim()) return null;
        return (
          <Scroll
            key={m.id}
            small
            className={`absolute z-[5] max-w-[280px] ${m.hidden ? 'opacity-40' : ''}`}
            style={{ left: offset.x + (r.x + r.w / 2) * scale, top: offset.y + r.y * scale - 8, transform: 'translate(-50%, -100%)' }}
          >
            <div className={`${scrollText} text-[13px] phone:text-[12px]`}><Nome texto={m.name} /></div>
          </Scroll>
        );
      })}
      <canvas ref={canvasRef} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerLeave={onPointerLeave} onPointerCancel={onPointerCancel} onMouseDown={e => { if (e.button === 1) e.preventDefault(); /* sem a rolagem automática do botão do meio */ }} onContextMenu={handleContextMenu} onWheel={handleWheel} className="block touch-none select-none" />
    </div>
  );
}
