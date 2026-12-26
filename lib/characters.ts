import { Character } from '../types';

/**
 * Fichas: o que é da ficha (vai para a biblioteca do jogador) e o que é do token na mesa.
 * Mesma divisão do servidor (server/src/library.ts).
 */
export const TOKEN_FIELDS = ['id', 'x', 'y', 'isOnBoard', 'hidden', 'ownerId', 'libraryId', 'conditions', 'dead', 'visionRange', 'groupId'] as const;

/** Ficha em branco. */
export function blankCharacter(overrides: Partial<Character> = {}): Character {
  return {
    id: `c${Date.now()}`,
    name: 'Novo personagem',
    classLevel: '',
    avatar: '',
    notes: '',
    sheetUrl: '',
    hpCurrent: 10, hpMax: 10, hpTemp: 0,
    x: 15, y: 15,
    visionRange: 9,
    color: '#f59e0b',
    size: 1,
    isOnBoard: false,
    hideNameOnToken: false,
    hideHPOnToken: false,
    ...overrides,
  };
}

/** Só os dados da ficha (sem os campos do token). */
export function sheetOf(c: Character): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(c)) if (!(TOKEN_FIELDS as readonly string[]).includes(k)) out[k] = v;
  return out;
}

/** Ficha da biblioteca aberta fora de uma mesa. */
export function fromLibrary(id: string, data: unknown): Character {
  return { ...blankCharacter(), ...(data as Partial<Character>), id, libraryId: id };
}

/** A mudança mexe na ficha (e não só no token)? */
export const touchesSheet = (updates: Partial<Character>) =>
  Object.keys(updates).some(k => !(TOKEN_FIELDS as readonly string[]).includes(k));

/**
 * Nome da cópia, como o Windows faz com arquivos: "Besouro" → "Besouro(1)", "Besouro(2)"...
 * Copiar "Besouro(1)" também dá o próximo número livre de "Besouro" (nunca "Besouro(1)(1)").
 * Usa o menor número que ainda não existe na mesa (sem diferenciar maiúsculas).
 */
export function copyName(name: string, taken: Iterable<string>): string {
  const base = name.trim().replace(/\s*\(\d+\)$/, '').trim() || name.trim();
  const key = base.toLocaleLowerCase('pt-BR');
  const used = new Set<number>();
  for (const t of taken) {
    const m = t.trim().toLocaleLowerCase('pt-BR').match(/^(.*?)\s*\((\d+)\)$/);
    if (m && m[1].trim() === key) used.add(Number(m[2]));
  }
  let n = 1;
  while (used.has(n)) n++;
  return `${base}(${n})`;
}

/**
 * Casa livre mais perto de (x, y) para um token do tamanho dado, andando em anéis.
 * `minRing` 1 pula a própria casa (duplicar nasce ao lado); 0 aceita ela (colar no cursor).
 */
export function freeCellNear(x: number, y: number, size: number, tokens: Character[], minRing = 1): { x: number; y: number } {
  const s = Math.max(1, Math.round(size || 1));
  const busy = new Set<string>();
  for (const c of tokens) {
    if (c.isOnBoard === false) continue;
    const cs = Math.max(1, Math.round(c.size || 1));
    for (let i = 0; i < cs; i++) for (let j = 0; j < cs; j++) busy.add(`${c.x + i},${c.y + j}`);
  }
  const fits = (px: number, py: number) => {
    if (px < 0 || py < 0) return false;
    for (let i = 0; i < s; i++) for (let j = 0; j < s; j++) if (busy.has(`${px + i},${py + j}`)) return false;
    return true;
  };
  for (let ring = minRing; ring <= 30; ring++) {
    // Casas do anel: as retas antes das diagonais; direita e baixo primeiro (a cópia aparece "depois" da original).
    const cells: { dx: number; dy: number }[] = [];
    for (let dy = -ring; dy <= ring; dy++) for (let dx = -ring; dx <= ring; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) === ring) cells.push({ dx, dy });
    }
    cells.sort((a, b) => (Math.abs(a.dx) + Math.abs(a.dy)) - (Math.abs(b.dx) + Math.abs(b.dy)) || b.dx - a.dx || b.dy - a.dy);
    for (const { dx, dy } of cells) {
      const px = x + dx * s, py = y + dy * s;
      if (fits(px, py)) return { x: px, y: py };
    }
  }
  return { x: x + s, y };
}
