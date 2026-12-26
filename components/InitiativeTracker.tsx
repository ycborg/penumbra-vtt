import React, { useEffect } from 'react';
import { X, ChevronRight, Dices } from 'lucide-react';
import type { Character } from '../types';
import type { Combat } from '../lib/campaign';
import { Nome } from './Nome';
import { useFloatingDrag } from './useFloatingDrag';
import { attrValue, initiativeBonus } from '../lib/rolls';

interface Props {
  characters: Character[];
  combat: Combat;
  setCombat: (fn: (c: Combat) => Combat) => void;
  isGM: boolean;
  /** Pode mexer neste token (dono ou mestre). */
  canControl: (c: Character) => boolean;
  /** Rola a iniciativa de um token (com os dados 3D e o resultado no chat). */
  onRollFor: (id: string) => void;
  /** Mestre: rola de uma vez a iniciativa dos tokens dele que estão no mapa e ainda não rolaram. */
  onRollGMTokens: () => void;
  onLog: (text: string) => void;
  onClose: () => void;
  /** Celular: abre embaixo da barra de ferramentas e cabe na largura da tela. */
  compact?: boolean;
}

const signed = (n: number) => (n < 0 ? `−${-n}` : `+${n}`);

/**
 * Ordem: maior resultado primeiro. Empate: maior bônus de iniciativa; depois maior Destreza;
 * depois personagem de jogador antes dos tokens do mestre; por fim o nome (só para não pular).
 */
export function sortedOrder(combat: Combat, characters: Character[], includeDead = false) {
  const byId = new Map(characters.map(c => [c.id, c]));
  return combat.order
    .map(o => ({ ...o, char: byId.get(o.id) }))
    // Morto sai da ordem (se reviver, volta com o mesmo valor).
    .filter((o): o is { id: string; value: number; char: Character } => !!o.char && (includeDead || !o.char.dead))
    .sort((a, b) =>
      b.value - a.value
      || initiativeBonus(b.char) - initiativeBonus(a.char)
      || attrValue(b.char, 'des') - attrValue(a.char, 'des')
      || Number(!!b.char.ownerId) - Number(!!a.char.ownerId)
      || a.char.name.localeCompare(b.char.name, 'pt-BR'));
}

/**
 * Ordem de iniciativa: painel que se arrasta pela tela (igual à bandeja de dados).
 * O mestre conduz os turnos; cada um rola a própria iniciativa clicando em "Iniciativa" na ficha.
 */
export function InitiativeTracker({ characters, combat, setCombat, isGM, canControl, onRollFor, onRollGMTokens, onLog, onClose, compact }: Props) {
  const { ref, pos, startDrag, z, front } = useFloatingDrag('iniciativa');
  // Acabou de abrir: fica por cima da bandeja de dados.
  useEffect(() => { front(); }, []);
  const all = sortedOrder(combat, characters);

  const next = () => {
    if (!all.length) return;
    if (!combat.active) {
      onLog('O combate começou! Rodada 1.');
      setCombat(c => ({ ...c, active: true, round: 1, currentTurnId: all[0].id }));
      return;
    }
    // Anda pela ordem completa (com os mortos) para achar o próximo mesmo se quem estava na vez morreu.
    const full = sortedOrder(combat, characters, true);
    let j = full.findIndex(o => o.id === combat.currentTurnId), round = combat.round;
    for (let step = 0; step <= full.length; step++) {
      j += 1;
      if (j >= full.length) { j = 0; round += 1; }
      if (!full[j].char.dead) break;
    }
    if (round !== combat.round) onLog(`Rodada ${round}.`);
    const id = full[j].id;
    setCombat(c => ({ ...c, round, currentTurnId: id }));
  };

  const end = () => {
    if (combat.active) onLog('O combate foi encerrado.');
    setCombat(() => ({ active: false, currentTurnId: null, round: 0, order: [] }));
  };

  const remove = (id: string) => setCombat(c => {
    const list = sortedOrder(c, characters);
    let current = c.currentTurnId;
    if (current === id) {
      const i = list.findIndex(o => o.id === id);
      const rest = list.filter(o => o.id !== id);
      current = rest.length ? rest[Math.min(i, rest.length - 1)].id : null;
    }
    return { ...c, order: c.order.filter(o => o.id !== id), currentTurnId: current, active: c.active && !!current };
  });

  const setValue = (id: string, value: number) =>
    setCombat(c => ({ ...c, order: c.order.map(o => (o.id === id ? { ...o, value } : o)) }));

  // Tokens que a pessoa controla, estão no mapa e ainda não rolaram.
  const mine = isGM ? [] : characters.filter(c => c.isOnBoard !== false && !c.dead && canControl(c) && !combat.order.some(o => o.id === c.id));
  const gmPending = isGM ? characters.filter(c => c.isOnBoard !== false && !c.dead && !c.ownerId && !combat.order.some(o => o.id === c.id)).length : 0;

  // Sem botões (jogador sem token para rolar), sem rodapé: nada de linha solta em cima da cantoneira.
  const hasFooter = isGM || mine.length > 0;

  return (
    <div
      ref={ref}
      style={{ ...(pos ? { left: pos.x, top: pos.y } : {}), zIndex: z ?? 50 }}
      onPointerDownCapture={front}
      // Celular: menor, ao lado da coluna de ferramentas; arrasta pelo título com o dedo também.
      className={`madeira cantos fixed ${pos ? '' : compact ? 'top-2 left-[64px]' : 'top-4 right-[344px]'} ${compact ? 'w-[min(250px,calc(100vw-164px))] max-h-[55dvh]' : 'w-[300px] max-h-[70vh]'} flex flex-col border border-[#4d4337] rounded-sm shadow-[0_18px_50px_rgba(0,0,0,0.75),inset_0_0_60px_rgba(0,0,0,0.35)] text-[#ddd4c4] animate-fade-in`}
    >
      <div onPointerDown={startDrag} className={`relative flex items-center gap-2 cursor-move select-none touch-none ${compact ? 'px-4 pt-3.5 pb-2' : 'px-5 pt-4 pb-2'}`} title="Arraste para mover">
        <h3 className={`${compact ? 'text-[17px] phone:text-[15px]' : 'text-[19px] phone:text-[17px]'} leading-none text-[#b09a6a]`}>Iniciativa</h3>
        {combat.active && <span className="font-ui text-[13px] phone:text-[12px] text-[#968a78]">rodada <span className="num text-[#ddd4c4]">{combat.round}</span></span>}
        <button onClick={onClose} className="ml-auto p-1 rounded-sm text-[#968a78] hover:text-[#ddd4c4] hover:bg-black/30" aria-label="Fechar iniciativa"><X size={16} /></button>
      </div>

      <div className={`relative flex-1 min-h-0 overflow-auto ${hasFooter ? 'px-3 pb-2' : 'px-4 pb-5'} [scrollbar-color:#4d4337_transparent]`}>
        {all.length === 0 ? (
          <p className="px-1 py-3 text-[14px] phone:text-[13px] italic text-[#968a78]">Ninguém rolou ainda. Clique em <span className="not-italic text-[#b09a6a]">Iniciativa</span> na ficha para rolar.</p>
        ) : (
          <ol className="space-y-1">
            {all.map(o => {
              const turn = combat.active && combat.currentTurnId === o.id;
              // Todos veem a ordem inteira. O nome segue a regra do token: "?" se o nome está oculto
              // ou (para jogador) se é um inimigo oculto. O mestre sempre vê o nome real.
              const hiddenFromPlayers = !!o.char.hideNameOnToken || (!!o.char.hidden && !o.char.ownerId);
              const showName = isGM || (!o.char.hideNameOnToken && (!o.char.hidden || canControl(o.char)));
              return (
                <li key={o.id} className={`flex items-center gap-2 pl-2 pr-1 ${compact ? 'py-1' : 'py-1.5'} rounded-sm border ${turn ? 'border-[#b09a6a] bg-[#b09a6a]/10' : 'border-[#332c24]'}`}>
                  <span className={`w-1 self-stretch rounded-full ${turn ? 'bg-[#b09a6a]' : 'bg-transparent'}`} aria-hidden="true" />
                  {isGM ? (
                    <input
                      type="number"
                      aria-label={`Iniciativa de ${o.char.name}`}
                      value={o.value}
                      onChange={(e) => { const n = parseInt(e.target.value, 10); if (!isNaN(n)) setValue(o.id, Math.max(-999, Math.min(999, n))); }}
                      className={`num w-[3ch] text-center ${compact ? 'text-[17px] phone:text-[15px]' : 'text-[19px] phone:text-[17px]'} bg-transparent outline-none border-b border-transparent focus:border-[#b09a6a] text-[#ddd4c4]`}
                    />
                  ) : (
                    <span className={`num w-[3ch] text-center ${compact ? 'text-[17px] phone:text-[15px]' : 'text-[19px] phone:text-[17px]'}`}>{o.value}</span>
                  )}
                  <span className={`flex-1 min-w-0 truncate ${compact ? 'text-[15px] phone:text-[13.5px]' : 'text-[16px] phone:text-[14.5px]'} ${turn ? 'text-[#efe7d7]' : ''}`}>
                    {showName ? <Nome texto={o.char.name} /> : <span className="font-nome text-[#968a78]">?</span>}
                  </span>
                  {isGM && hiddenFromPlayers && <span className="font-ui text-[11px] text-[#a5483a]" title="Os jogadores veem este token na ordem como ?">oculto</span>}
                  {(isGM || canControl(o.char)) && (
                    <button onClick={() => remove(o.id)} className="p-1 text-[#6f6556] hover:text-[#c0705e]" aria-label={`Tirar ${o.char.name} da iniciativa`}><X size={13} /></button>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </div>

      {/* Rodapé longe das cantoneiras (como na bandeja de dados): a linha e os botões não chegam aos cantos. */}
      {hasFooter && <div className={`relative ${compact ? 'mx-4 pt-2.5 pb-4' : 'mx-5 pt-3 pb-5'} border-t border-[#332c24] flex flex-wrap justify-center gap-1.5`}>
        {mine.map(c => (
          <button key={c.id} onClick={() => onRollFor(c.id)} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm border border-[#8c7a52] text-[14px] phone:text-[13px] text-[#b09a6a] hover:bg-[#b09a6a]/10">
            <Dices size={13} /> Rolar {c.name.split(' ')[0]} <span className="num text-[#968a78]">{signed(initiativeBonus(c))}</span>
          </button>
        ))}
        {isGM && (
          <>
            {gmPending > 0 && (
              <button onClick={onRollGMTokens} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm border border-[#8c7a52] text-[14px] phone:text-[13px] text-[#b09a6a] hover:bg-[#b09a6a]/10" title="Rola de uma vez a iniciativa dos seus tokens que estão no mapa">
                <Dices size={13} /> Rolar os do mestre <span className="num text-[#968a78]">({gmPending})</span>
              </button>
            )}
            <div className="flex w-full gap-1.5">
              <button onClick={next} disabled={!all.length} className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-1 rounded-sm bg-[#b09a6a] text-[#1b160f] text-[15px] phone:text-[13.5px] hover:bg-[#c6b07e] disabled:opacity-40">
                {combat.active ? <>Próximo <ChevronRight size={15} /></> : 'Começar combate'}
              </button>
              <button onClick={end} disabled={!all.length && !combat.active} className="px-2.5 py-1 rounded-sm border border-[#4d4337] text-[14px] phone:text-[13px] text-[#968a78] hover:text-[#c0705e] hover:border-[#8a3d30] disabled:opacity-40">Encerrar</button>
            </div>
          </>
        )}
      </div>}
    </div>
  );
}
