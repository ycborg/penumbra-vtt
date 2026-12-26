import { useEffect, useState } from 'react';
import type { ChatMessage } from '../types';

/**
 * Chat que "zera" para quem ficou um bom tempo fora da mesa. Um F5 ou uma queda rápida mantém o
 * chat; quem volta depois de AWAY_MS (ou abre a mesa pela primeira vez neste navegador) começa com
 * ele limpo. Nada é apagado: a mesa continua guardando as últimas mensagens, só esta tela esconde
 * as anteriores à volta.
 *
 * O corte é pela última mensagem que já existia ao voltar (e não pelo relógio): o horário de cada
 * mensagem vem do computador de quem mandou, e um relógio atrasado esconderia mensagens novas.
 */
const AWAY_MS = 60 * 60 * 1000;
/** De quanto em quanto tempo esta aba avisa que continua aberta. */
const BEAT_MS = 30 * 1000;

/** Como a pessoa chegou quando o chat foi limpo: primeira vez nesta mesa (neste navegador) ou de volta. */
export type Welcome = { kind: 'first' | 'back'; at: number };

interface Saved { cutoffId: string | null; seen: number; welcome?: Welcome }
interface Cut { cutoffId: string | null; welcome: Welcome | null }

const keyFor = (tableId: string, userId: string) => `penumbra:chat:${tableId}:${userId}`;

function read(key: string): Saved | null {
  try {
    const v = JSON.parse(localStorage.getItem(key) || 'null');
    if (!v || typeof v.seen !== 'number') return null;
    const w = v.welcome;
    const welcome = w && (w.kind === 'first' || w.kind === 'back') && typeof w.at === 'number' ? { kind: w.kind, at: w.at } as Welcome : undefined;
    return { cutoffId: typeof v.cutoffId === 'string' ? v.cutoffId : null, seen: v.seen, welcome };
  } catch { return null; }
}

/**
 * Corte do chat desta pessoa: id da última mensagem escondida (null = mostra tudo) e as
 * boas-vindas do narrador, que ficam no topo do chat limpo (só nesta tela, nada vai para a mesa).
 */
export function useChatCutoff(tableId: string, userId: string, logs: ChatMessage[]): Cut {
  const key = keyFor(tableId, userId);
  const compute = (): Cut => {
    const saved = read(key);
    if (saved && Date.now() - saved.seen < AWAY_MS) return { cutoffId: saved.cutoffId, welcome: saved.welcome ?? null };
    return { cutoffId: logs.length ? logs[logs.length - 1].id : null, welcome: { kind: saved ? 'back' : 'first', at: Date.now() } };
  };
  // Calculado ao abrir a mesa (e de novo se a conta mudar, como no "ver como" do mestre).
  const [state, setState] = useState(() => ({ key, cut: compute() }));
  let cut = state.cut;
  if (state.key !== key) { cut = compute(); setState({ key, cut }); }
  const { cutoffId, welcome } = cut;

  useEffect(() => {
    const beat = () => {
      try { localStorage.setItem(key, JSON.stringify({ cutoffId, seen: Date.now(), ...(welcome ? { welcome } : {}) } satisfies Saved)); }
      catch { /* sem espaço: tudo bem */ }
    };
    beat();
    const timer = window.setInterval(beat, BEAT_MS);
    window.addEventListener('pagehide', beat);
    document.addEventListener('visibilitychange', beat);
    return () => { beat(); window.clearInterval(timer); window.removeEventListener('pagehide', beat); document.removeEventListener('visibilitychange', beat); };
  }, [key, cutoffId, welcome]);

  return cut;
}

/** Texto das boas-vindas do narrador (sem gênero: "boas-vindas", "te ver de volta"). */
export function welcomeText(w: Welcome, name: string): string {
  return w.kind === 'first'
    ? `Boas-vindas à mesa, ${name}. Puxe uma cadeira: as sombras já sabem o seu nome.`
    : `Que bom te ver de volta, ${name}. As sombras guardaram o seu lugar.`;
}

/** As mensagens depois do corte (se o corte já saiu da lista da mesa, todas são novas). */
export function afterCutoff<T extends { id: string }>(logs: T[], cutoffId: string | null): T[] {
  if (!cutoffId) return logs;
  const i = logs.findIndex(l => l.id === cutoffId);
  return i < 0 ? logs : logs.slice(i + 1);
}
