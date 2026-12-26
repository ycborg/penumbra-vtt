import type { TableMember } from './api';

/**
 * Cores dos jogadores na mesa (as mesmas chaves de server/src/colors.ts). Vivas o bastante para
 * aparecer sobre mapa escuro e diferentes entre si. Cada cor é de uma pessoa só por mesa.
 */
export const PLAYER_COLORS = [
  { key: 'vermelho', hex: '#e0534a', name: 'Vermelho' },
  { key: 'laranja', hex: '#ec8a35', name: 'Laranja' },
  { key: 'lima', hex: '#b5d84a', name: 'Lima' },
  { key: 'verde', hex: '#45b865', name: 'Verde' },
  { key: 'turquesa', hex: '#3cc9b4', name: 'Turquesa' },
  { key: 'ciano', hex: '#4bb8ec', name: 'Ciano' },
  { key: 'azul', hex: '#5b7cf0', name: 'Azul' },
  { key: 'roxo', hex: '#9b6cf0', name: 'Roxo' },
  { key: 'magenta', hex: '#dc5cd0', name: 'Magenta' },
  { key: 'rosa', hex: '#f38db0', name: 'Rosa' },
  { key: 'prata', hex: '#c3ccd6', name: 'Prata' },
] as const;

/** O mestre é sempre dourado (fora da paleta dos jogadores: ninguém se passa por ele). */
export const GM_COLOR = '#d9b25f';
/** Jogador sem cor (paleta esgotada). */
export const NO_COLOR = '#9a9284';

const HEX_BY_KEY = new Map<string, string>(PLAYER_COLORS.map(c => [c.key, c.hex]));

/** Cor de quem está na mesa. */
export function memberColor(m: Pick<TableMember, 'role' | 'color'> | undefined): string {
  if (!m) return NO_COLOR;
  if (m.role === 'GM') return GM_COLOR;
  return (m.color && HEX_BY_KEY.get(m.color)) || NO_COLOR;
}

/** Cores de um jogo de dados (mesmo formato de lib/dice3d.ts, sem carregar o motor 3D aqui). */
export interface DiceColors { body: string; tens: string; ink: string; edge: string }

/** "#rrggbb" escurecido (k < 1). */
function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.round(Math.max(0, Math.min(255, v * k))).toString(16).padStart(2, '0');
  return `#${c((n >> 16) & 255)}${c((n >> 8) & 255)}${c(n & 255)}`;
}

/** Dados do mestre: pretos, com números e arestas douradas. */
export const GM_DICE: DiceColors = { body: '#17130e', tens: '#0d0b08', ink: GM_COLOR, edge: GM_COLOR };

/**
 * Dados de quem está na mesa: na cor da pessoa, um pouco mais escura (o número claro lê bem).
 * Sem cor: undefined (o vermelho de sempre).
 */
export function diceColors(m: Pick<TableMember, 'role' | 'color'> | undefined): DiceColors | undefined {
  if (!m) return undefined;
  if (m.role === 'GM') return GM_DICE;
  const hex = m.color && HEX_BY_KEY.get(m.color);
  if (!hex) return undefined;
  return { body: shade(hex, 0.62), tens: shade(hex, 0.45), ink: '#f4ead6', edge: shade(hex, 0.22) };
}
