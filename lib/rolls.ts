import type { AttrKey, Character } from '../types';

/** Modificador de um atributo (D&D): 10 → +0, 17 → +3, 8 → −1. */
export const modOf = (v: number) => Math.floor((v - 10) / 2);

export const attrValue = (c: Character, k: AttrKey) => c.attrs?.[k] ?? 10;

/** Bônus de iniciativa: o que está na ficha ou, se vazio, o modificador de Destreza. */
export const initiativeBonus = (c: Character) => c.initiative ?? modOf(attrValue(c, 'des'));

export const ATTR_NAMES: Record<AttrKey, string> = {
  for: 'Força', des: 'Destreza', con: 'Constituição', int: 'Inteligência', sab: 'Sabedoria', car: 'Carisma',
};

/** O que a ficha pede para rolar: um atributo ou a iniciativa. */
export type SheetRoll = AttrKey | 'init';
