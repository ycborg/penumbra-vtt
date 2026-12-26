
/** A ficha (simples, serve para qualquer sistema) e o token do mapa, num objeto só. */
export interface Character {
  id: string;
  name: string;
  /** Grupo (horda, aura...): itens com o mesmo groupId são selecionados e movidos juntos. */
  groupId?: string;
  classLevel: string; // e.g., "Paladin 3"
  avatar: string;
  notes: string;
  /** Link para a ficha completa fora do Penumbra (Notion, Google Docs…). */
  sheetUrl?: string;

  hpCurrent: number;
  hpMax: number;
  hpTemp: number;

  /** Classe de armadura. */
  armor?: number;
  /** Bônus de iniciativa. Vazio = modificador de Destreza. */
  initiative?: number;
  /** Atributos (valor de 1 a 30); o modificador é calculado. */
  attrs?: Partial<Record<AttrKey, number>>;
  inventory?: InventoryItem[];

  /** Condições do token nesta mesa (chaves de lib/conditions.ts). São da mesa, não da ficha. */
  conditions?: string[];
  /** Morto: fica no mapa (loot, cena), cinza e com caveira, sem vida nem condições, fora da iniciativa. */
  dead?: boolean;

  // Map Properties
  x: number; // Grid coordinates
  y: number;
  color: string;
  visionRange: number; // Em metros (m)
  size: number; // In grid cells (1 = medium)
  hideNameOnToken?: boolean;
  hideHPOnToken?: boolean;
  /** Oculto na party: os jogadores não veem o token na lista da party (no mapa ele aparece). */
  hidden?: boolean;
  /** Conta do jogador dono desta ficha. Sem dono = token do mestre. Jogador só vê/edita as próprias. */
  ownerId?: string;
  /** Ficha da biblioteca do jogador (a mesma em todas as mesas). Sem isso = ficha só desta mesa. */
  libraryId?: string;
  isOnBoard?: boolean; // If false, hidden from Map but visible in Sidebar (Bench)
}

export type AttrKey = 'for' | 'des' | 'con' | 'int' | 'sab' | 'car';

export interface InventoryItem {
  id: string;
  name: string;
  qty: number;
}

export interface Wall {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface MapShape {
  id: string;
  type: 'circle' | 'rectangle';
  x1: number; // grid units
  y1: number;
  x2: number;
  y2: number;
  color: string;
  /** Quem desenhou (id da conta). Jogador só apaga/move as próprias; sem dono = do mestre. */
  ownerId?: string;
  /** Névoa do mestre: pano preto para os jogadores (não veem nada embaixo); o mestre vê escurecido. */
  fog?: boolean;
  /** Grupo (horda, aura...): itens com o mesmo groupId são selecionados e movidos juntos. */
  groupId?: string;
  /** Aura: o token do grupo que ela segue (o primeiro a que foi agrupada). Ver lib/groups.ts. */
  anchorId?: string;
}

/**
 * Um mapa (imagem) posicionado na mesa. Uma mesa pode ter vários lado a lado: a cidade, a taberna,
 * o esgoto... O mestre arrasta cada um pela grade e calibra o tamanho para as casas baterem.
 */
export interface MapLayer {
  id: string;
  name: string;
  image: string;
  /** Canto de cima à esquerda, em casas da grade (pode ter fração, para encaixar). */
  x: number;
  y: number;
  /** Quantos pixels da imagem cabem numa casa da grade (é o que a calibração acerta). */
  cellPx: number;
  /** Tamanho da imagem em pixels (0 = ainda não conhecido; preenchido quando a imagem carrega). */
  w: number;
  h: number;
  /** Escondido dos jogadores (o mestre vê apagado). */
  hidden?: boolean;
  /** Acima das paredes: cobre as paredes e aparece sem penumbra (lib/mapLayers.ts). */
  aboveWalls?: boolean;
}

export enum ToolMode {
  SELECT = 'SELECT',
  MAP = 'MAP',
  PAN = 'PAN',
  MEASURE = 'MEASURE',
  WALL = 'WALL',
  ERASER = 'ERASER',
  SHAPE = 'SHAPE',
  /** Névoa do mestre (retângulo ou círculo, como as áreas). */
  FOG = 'FOG'
}

/** Marcador criado pela mesa (ex.: Fúria): ícone genérico + cor + nome. Vai no token como "m:<id>". */
export interface TableMarker {
  id: string;
  name: string;
  icon: string;
  color: string;
}

export interface ChatMessage {
  id: string;
  sender: string;
  text: string;
  type: 'chat' | 'roll' | 'system';
  timestamp: number;
  /** Rolagem oculta do mestre: só o mestre vê (o servidor nem entrega aos jogadores). */
  gmOnly?: boolean;
  /** Aviso só para os jogadores (o mestre não precisa ver: ex. "o mestre rola dados nas sombras"). */
  playersOnly?: boolean;
  /** Aviso só deste navegador (ex.: "os dados não rolaram"): não vai para a mesa. */
  local?: boolean;
}
