/**
 * Preferências deste navegador que não são de som (essas ficam em sound.ts). Mudam na página
 * do perfil e valem só neste aparelho.
 */

export interface LocalPrefs {
  /** Animação dos dados 3D na mesa. Desligada, a rolagem vai direto para o chat. */
  dice3d: boolean;
}

const KEY = 'penumbra:preferencias';
const DEFAULTS: LocalPrefs = { dice3d: true };

function load(): LocalPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    return { dice3d: typeof raw.dice3d === 'boolean' ? raw.dice3d : DEFAULTS.dice3d };
  } catch { return { ...DEFAULTS }; }
}

let prefs: LocalPrefs = typeof localStorage === 'undefined' ? { ...DEFAULTS } : load();
const listeners = new Set<() => void>();

export const getLocalPrefs = () => prefs;
export function setLocalPrefs(patch: Partial<LocalPrefs>) {
  prefs = { ...prefs, ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* navegador sem espaço: vale só nesta aba */ }
  listeners.forEach(fn => fn());
}
export function onLocalPrefs(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
