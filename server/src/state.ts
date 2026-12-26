import { z } from 'zod';
import { MAX_NAME } from './limits';

/**
 * Estado de uma mesa (o que o mapa precisa para abrir): o mesmo formato do front (lib/campaign.ts).
 * A API confere a estrutura e os limites, mas não cada campo da ficha: a ficha muda muito e
 * vai ganhar validação própria quando virar a biblioteca de personagens.
 */
const MAX_LOGS = 500;

const imageUrl = z.string().max(500).nullable();

export const tableStateSchema = z.object({
  map: z.object({
    image: imageUrl,
    scale: z.number().min(0.05).max(20),
    gridSize: z.number().min(10).max(400),
  }),
  /** Mapas da mesa (de baixo para cima). Mesas antigas não têm: o front converte o mapa único. */
  maps: z.array(z.looseObject({
    id: z.string().max(100),
    // Nomes longos (de antes do limite) chegam cortados em 20 letras.
    name: z.string().max(80).transform((s) => s.slice(0, MAX_NAME)),
    image: z.string().max(500),
    aboveWalls: z.boolean().optional(),
    x: z.number().min(-10_000).max(10_000),
    y: z.number().min(-10_000).max(10_000),
    cellPx: z.number().min(1).max(5_000),
    w: z.number().min(0).max(50_000),
    h: z.number().min(0).max(50_000),
    hidden: z.boolean().optional(),
    locked: z.boolean().optional(),
  })).max(40).optional(),
  fogEnabled: z.boolean(),
  characters: z.array(z.looseObject({ id: z.string().max(100), name: z.string().max(120) })).max(300),
  walls: z.array(z.looseObject({ id: z.string().max(100) })).max(10_000),
  shapes: z.array(z.looseObject({ id: z.string().max(100) })).max(2_000),
  logs: z.array(z.looseObject({ id: z.string().max(100) })).transform((l) => l.slice(-MAX_LOGS)),
  combat: z.object({
    active: z.boolean(),
    currentTurnId: z.string().max(100).nullable(),
    /** Rodada do combate (1, 2, 3…); 0 = ainda não começou. */
    round: z.number().int().min(0).max(100_000).default(0),
    /** Quem rolou iniciativa e quanto tirou (a ordem sai daqui). */
    order: z.array(z.object({ id: z.string().max(100), value: z.number().int().min(-999).max(999) })).max(300).default([]),
  }),
  /** Marcadores que a mesa criou (Fúria, Bênção...): aparecem no menu de condições de todo token. */
  markers: z.array(z.object({
    id: z.string().max(40),
    name: z.string().trim().min(1).max(30),
    icon: z.string().max(30),
    color: z.string().regex(/^#[0-9a-f]{6}$/i),
  })).max(60).default([]),
  /** Fichas só da mesa que viraram fichas da biblioteca: id antigo -> id na biblioteca (só o servidor escreve). */
  adopted: z.record(z.string(), z.string()).optional(),
});

export type TableState = z.infer<typeof tableStateSchema>;

export const emptyTableState = (): TableState => ({
  map: { image: null, scale: 1, gridSize: 50 },
  maps: [],
  fogEnabled: true,
  characters: [],
  walls: [],
  shapes: [],
  logs: [],
  combat: { active: false, currentTurnId: null, round: 0, order: [] },
  markers: [],
});
