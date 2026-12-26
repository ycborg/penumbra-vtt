/** Chamadas à API do Penumbra (mesmo endereço do site, em /api). */

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/**
 * MODO DE TESTE: quando o mestre está "vendo como" um jogador, as chamadas vão como esse jogador
 * (o servidor só aceita com o login de teste ligado e se for um jogador de uma mesa do mestre).
 * `asSelf` força a chamada como a conta de verdade (ex.: o mestre salvando o mapa).
 */
let devActAs: string | null = null;
export const setDevActAs = (userId: string | null) => { devActAs = userId; };
export const getDevActAs = () => devActAs;

export async function api<T = unknown>(path: string, init: { method?: string; body?: unknown; asSelf?: boolean } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';
  if (devActAs && !init.asSelf) headers['X-Penumbra-Dev-As'] = devActAs;
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: init.method ?? 'GET',
      credentials: 'same-origin',
      headers,
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    // Sem internet ou servidor fora do ar: o navegador só diz "Failed to fetch", em inglês.
    throw new ApiError(0, 'Não foi possível falar com o servidor. Confira sua internet.');
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data?.error ?? 'Não foi possível falar com o servidor.');
  return data as T;
}

/** Máximo de dados numa rolagem (o servidor recusa acima disso). Vantagem conta o d20 em dobro. */
export const MAX_DICE = 30;

/** Um grupo de dados iguais para o servidor sortear (ex.: 2d6 = { sides: 6, count: 2 }). */
export interface DiceGroup {
  sides: number;
  count: number;
  /** Fica só com os `n` maiores (high) ou menores (ex.: 4d6, 3 maiores). */
  keep?: { high: boolean; n: number };
  /** Subtraído do total (ex.: 1d20 - 1d4). */
  sub?: boolean;
}

/** Como rolar: o servidor sorteia, soma e escreve a mensagem no chat (ninguém forja dado). */
export interface RollOptions {
  /** Vantagem/desvantagem: o servidor rola cada d20 duas vezes. */
  mode?: 'normal' | 'advantage' | 'disadvantage';
  bonus?: number;
  label?: string;
  style?: 'quick' | 'tray';
  /** Rolagem de iniciativa deste token (o total entra na ordem do combate). */
  initiativeFor?: string;
  /** Rolagem oculta do mestre. */
  secret?: boolean;
  /** false: os outros não veem os dados caindo. */
  show?: boolean;
  /** false: só sorteia, sem mensagem no chat. */
  announce?: boolean;
}

/**
 * O servidor sorteia os dados; volta um array de valores por grupo, na mesma ordem (com
 * vantagem/desvantagem, cada d20 vem duas vezes) e o id da rolagem, para avisar quando os dados pararem.
 */
export const drawDice = (tableId: string, dice: DiceGroup[], opts: RollOptions = {}) =>
  api<{ rolls: number[][]; id: string }>(`/tables/${tableId}/dice`, { method: 'POST', body: { dice, ...opts } });

// --- Tipos que a API devolve ---

export interface Me {
  id: string;
  displayName: string;
  avatarUrl: string | null;
}

export type TableRole = 'GM' | 'PLAYER';

export interface TableSummary {
  id: string;
  name: string;
  coverImage: string | null;
  /** Imagem do mapa, para a prévia no hub (mestre: sempre; jogador: só com o token dele no mapa). */
  mapPreview: string | null;
  /** Para o jogador: onde está o token dele (pixels do mapa), para a prévia centrar nele. Mestre: null. */
  mapFocus: MapFocus | null;
  role: TableRole;
  ownerName: string;
  memberCount: number;
  hasPassword: boolean;
  /** Penumbra ligada: visão por personagem (paredes, dia/noite). */
  visionEnabled: boolean;
  updatedAt: string;
  lastOpenedAt: string | null;
}

export type TableSort = 'recent' | 'name' | 'role';

export interface MapFocus {
  x: number;
  y: number;
  size: number;
  color: string;
  avatar: string | null;
  /** Escala do mapa na mesa e tamanho do quadrado da grade (px). */
  scale: number;
  grid: number;
}

export interface TablePage {
  items: TableSummary[];
  total: number;
  page: number;
  pageSize: number;
}

export interface TableMember extends Me {
  role: TableRole;
  /** Nome desta pessoa nesta mesa. Nulo = nome da conta. */
  nickname: string | null;
  /** Cor desta pessoa nesta mesa (chave de lib/playerColors.ts). O mestre não tem: é sempre dourado. */
  color?: string | null;
}

/** Nome de quem está na mesa: o apelido dela ali ou, sem apelido, o nome da conta. */
export const memberName = (m: Pick<TableMember, 'nickname' | 'displayName'>) => m.nickname?.trim() || m.displayName;

export interface TableDetail extends TableSummary {
  inviteCode: string | null;
  members: TableMember[];
}

/** Card de uma ficha da biblioteca ("Personagens"). */
export interface LibraryCharacter {
  id: string;
  name: string;
  classLevel: string;
  avatar: string;
  color: string;
  hpCurrent: number | null;
  hpMax: number | null;
  updatedAt: string;
  /** Nome da mesa de onde a cópia foi salva; nulo = ficha original. */
  copiedFrom: string | null;
  tables: { id: string; name: string }[];
}

export interface InvitePreview {
  tableId: string;
  name: string;
  coverImage: string | null;
  ownerName: string;
  memberCount: number;
  hasPassword: boolean;
  alreadyMember: boolean;
}

/** Link de convite completo, para copiar e mandar no Discord. */
export const inviteLink = (code: string) => `${window.location.origin}/convite/${code}`;

/** Aceita o link inteiro ou só o código. */
export function parseInviteCode(input: string): string | null {
  const text = input.trim();
  const match = /(?:\/convite\/)?([\w-]{8,64})\/?$/.exec(text);
  return match ? match[1] : null;
}
