import type { MapShape } from '../types';

/** Cores das áreas (círculos e retângulos): foscas, no tom da mesa. A primeira é a padrão. */
export const SHAPE_COLORS = [
  { hex: '#b09a6a', name: 'Dourado' },
  { hex: '#a5483a', name: 'Vermelho' },
  { hex: '#c27a3a', name: 'Laranja' },
  { hex: '#6f8f4e', name: 'Verde' },
  { hex: '#4f9a94', name: 'Turquesa' },
  { hex: '#4f7fa8', name: 'Azul' },
  { hex: '#7d5a9e', name: 'Roxo' },
  { hex: '#d8d0c0', name: 'Branco' },
] as const;

export const DEFAULT_SHAPE_COLOR = SHAPE_COLORS[0].hex;

/** Cor de uma área. As antigas gravavam um ciano fixo que nunca aparecia: viram a padrão. */
export function shapeColorOf(sh: Pick<MapShape, 'color'>): string {
  return /^#[0-9a-f]{6}$/i.test(sh.color) && sh.color.toLowerCase() !== '#22d3ee' ? sh.color : DEFAULT_SHAPE_COLOR;
}

/** "#rrggbb" + transparência → rgba(). */
export function withAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}
