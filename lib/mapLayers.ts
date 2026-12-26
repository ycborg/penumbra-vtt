import { MapLayer } from '../types';

/**
 * Pilha de mapas com as paredes no meio. As paredes são uma "camada" na lista da aba Mestre:
 * os mapas abaixo delas ficam sob as paredes e sob a penumbra (o tabuleiro de sempre); os mapas
 * acima (aboveWalls) cobrem as paredes e aparecem limpos, sem penumbra — para mostrar uma imagem
 * aos jogadores, ou para revelar o mapa inteiro descendo as paredes.
 *
 * No array, de baixo para cima: primeiro os mapas abaixo das paredes, depois os de cima.
 * Padrão (aboveWalls ausente): abaixo, ou seja, as paredes ficam acima de tudo.
 */
export function orderedMaps<T extends MapLayer>(maps: T[]): T[] {
  return [...maps.filter(m => !m.aboveWalls), ...maps.filter(m => m.aboveWalls)];
}

/** Quantos mapas estão abaixo das paredes. */
export function wallsIndex(maps: MapLayer[]): number {
  return maps.filter(m => !m.aboveWalls).length;
}

/** Sobe (+1) ou desce (-1) um mapa. Passar pela linha das paredes troca o lado dele. */
export function reorderMaps(maps: MapLayer[], id: string, dir: 1 | -1): MapLayer[] {
  const list = orderedMaps(maps);
  const i = list.findIndex(m => m.id === id);
  if (i < 0) return maps;
  const b = wallsIndex(list);
  if (dir === 1 && i === b - 1) { list[i] = { ...list[i], aboveWalls: true }; return list; }
  if (dir === -1 && i === b) { list[i] = { ...list[i], aboveWalls: false }; return list; }
  const j = i + dir;
  if (j < 0 || j >= list.length) return maps;
  [list[i], list[j]] = [list[j], list[i]];
  return list;
}

/** Sobe (+1) ou desce (-1) as paredes: o mapa vizinho passa para o outro lado delas. */
export function moveWalls(maps: MapLayer[], dir: 1 | -1): MapLayer[] {
  const list = orderedMaps(maps);
  const b = wallsIndex(list);
  if (dir === 1) {
    if (b >= list.length) return maps;
    list[b] = { ...list[b], aboveWalls: false };
  } else {
    if (b === 0) return maps;
    list[b - 1] = { ...list[b - 1], aboveWalls: true };
  }
  return list;
}
