import React, { useEffect, useRef, useState } from 'react';
import { X, Plus, Skull, Copy } from 'lucide-react';
import { CONDITIONS, type ConditionDef } from '../lib/conditions';
import { MARKER_COLORS, MARKER_ICONS, MARKER_ICON_BY_KEY } from '../lib/markerIcons';
import type { TableMarker } from '../types';

/** Chave de um marcador da mesa dentro de `conditions` do token. */
export const markerKey = (id: string) => `m:${id}`;

/** Todas as definições (condições oficiais + marcadores da mesa), por chave. */
export function conditionDefs(markers: TableMarker[]): Map<string, ConditionDef> {
  const map = new Map<string, ConditionDef>(CONDITIONS.map(c => [c.key, c]));
  for (const m of markers) {
    const icon = MARKER_ICON_BY_KEY.get(m.icon) ?? MARKER_ICONS[0];
    map.set(markerKey(m.id), { key: markerKey(m.id), name: m.name, desc: 'Marcador da mesa', color: m.color, Icon: icon.Icon, nodes: icon.nodes });
  }
  return map;
}

/** Liga/desliga uma condição. Ordem: oficiais na ordem da lista, depois os marcadores na ordem em que entraram. */
export const toggleCondition = (list: string[], key: string) => {
  const next = list.includes(key) ? list.filter(k => k !== key) : [...list, key];
  const official = CONDITIONS.filter(c => next.includes(c.key)).map(c => c.key);
  return [...official, ...next.filter(k => k.startsWith('m:'))];
};

/** O que o menu e a ficha precisam para mexer em condições e marcadores. */
export interface ConditionTools {
  markers: TableMarker[];
  /** Cria um marcador na mesa e devolve a chave dele (já para ligar no token). */
  onCreateMarker: (m: Omit<TableMarker, 'id'>) => string;
  /** Só o mestre apaga (some de todos os tokens). */
  onDeleteMarker?: (id: string) => void;
}

const chip = (on: boolean) =>
  `font-sans flex items-center gap-1.5 px-1.5 py-1 rounded-sm border text-left text-[14px] phone:text-[13px] leading-tight transition-colors ${
    on ? 'bg-black/30 text-[#efe7d7]' : 'border-transparent text-[#968a78] hover:text-[#ddd4c4] hover:bg-black/20'
  }`;

const sectionTitle = 'font-ui text-[12px] phone:text-[11.5px] text-[#968a78] mb-1';

/** Grade: condições oficiais e marcadores da mesa (clique liga/desliga), mais "novo marcador". */
export function ConditionGrid({ value, onToggle, tools, columns = 3 }: {
  value: string[]; onToggle: (key: string) => void; tools: ConditionTools; columns?: 2 | 3;
}) {
  const [creating, setCreating] = useState(false);
  const cols = columns === 2 ? 'grid-cols-2' : 'grid-cols-3';
  const defs = conditionDefs(tools.markers);
  return (
    <div className="space-y-2.5">
      <div>
        <p className={sectionTitle}>Condições</p>
        <div className={`grid ${cols} gap-1`}>
          {CONDITIONS.map(c => {
            const on = value.includes(c.key);
            return (
              <button key={c.key} type="button" onClick={() => onToggle(c.key)} aria-pressed={on} title={c.desc} className={chip(on)} style={on ? { borderColor: c.color } : undefined}>
                <c.Icon size={14} style={{ color: on ? c.color : undefined }} className="shrink-0" />
                <span className="truncate">{c.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <p className={sectionTitle}>Marcadores da mesa</p>
        {tools.markers.length > 0 && (
          <div className={`grid ${cols} gap-1 mb-1`}>
            {tools.markers.map(m => {
              const d = defs.get(markerKey(m.id))!;
              const on = value.includes(d.key);
              return (
                <div key={m.id} className="relative group">
                  <button type="button" onClick={() => onToggle(d.key)} aria-pressed={on} title={m.name} className={`${chip(on)} w-full pr-5`} style={on ? { borderColor: m.color } : undefined}>
                    <d.Icon size={14} style={{ color: m.color }} className="shrink-0" />
                    <span className="truncate">{m.name}</span>
                  </button>
                  {tools.onDeleteMarker && (
                    <button
                      type="button"
                      onClick={() => { if (confirm(`Apagar o marcador "${m.name}" da mesa? Ele sai de todos os tokens.`)) tools.onDeleteMarker!(m.id); }}
                      className="absolute right-0.5 top-1/2 -translate-y-1/2 p-0.5 text-[#6f6556] opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-[#c0705e]"
                      aria-label={`Apagar o marcador ${m.name}`}
                      title="Apagar da mesa"
                    ><X size={12} /></button>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {creating ? (
          <MarkerForm
            onCancel={() => setCreating(false)}
            onCreate={(m) => { const key = tools.onCreateMarker(m); if (!value.includes(key)) onToggle(key); setCreating(false); }}
          />
        ) : (
          <button type="button" onClick={() => setCreating(true)} className="inline-flex items-center gap-1 px-1.5 py-1 text-[14px] phone:text-[13px] text-[#968a78] hover:text-[#c6b07e]">
            <Plus size={13} /> novo marcador
          </button>
        )}
      </div>
    </div>
  );
}

/** Formulário do marcador: nome, ícone genérico e cor. Já entra ligado no token. */
function MarkerForm({ onCreate, onCancel }: { onCreate: (m: Omit<TableMarker, 'id'>) => void; onCancel: () => void }) {
  const [name, setName] = useState('');
  const [icon, setIcon] = useState(MARKER_ICONS[0].key);
  const [color, setColor] = useState(MARKER_COLORS[0]);
  const ok = name.trim().length > 0;
  const submit = () => { if (ok) onCreate({ name: name.trim().slice(0, 30), icon, color }); };
  return (
    <div className="border border-[#4d4337] rounded-sm p-2 space-y-2 bg-black/20">
      <input
        autoFocus
        value={name}
        maxLength={30}
        onChange={e => setName(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') submit(); if (e.key === 'Escape') { e.stopPropagation(); onCancel(); } }}
        placeholder="Nome (ex.: Fúria, Escudo da Fé)"
        className="w-full bg-black/25 border border-[#4d4337] rounded-sm px-2 py-1 text-[15px] phone:text-[13.5px] text-[#ddd4c4] placeholder-[#6f6556] outline-none focus:border-[#b09a6a]"
      />
      <div className="grid grid-cols-7 gap-1" role="radiogroup" aria-label="Ícone">
        {MARKER_ICONS.map(i => (
          <button
            key={i.key}
            type="button"
            role="radio"
            aria-checked={icon === i.key}
            aria-label={i.label}
            title={i.label}
            onClick={() => setIcon(i.key)}
            className={`h-7 flex items-center justify-center rounded-sm border transition-colors ${icon === i.key ? 'border-[#b09a6a] bg-black/30' : 'border-transparent hover:bg-black/20'}`}
          >
            <i.Icon size={15} style={{ color: icon === i.key ? color : '#968a78' }} />
          </button>
        ))}
      </div>
      <div className="flex items-center gap-1.5" role="radiogroup" aria-label="Cor">
        {MARKER_COLORS.map(c => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={color === c}
            aria-label={`Cor ${c}`}
            onClick={() => setColor(c)}
            className={`w-5 h-5 rounded-full border-2 transition-transform ${color === c ? 'border-[#efe7d7] scale-110' : 'border-transparent'}`}
            style={{ backgroundColor: c }}
          />
        ))}
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="px-2 py-0.5 text-[14px] phone:text-[13px] text-[#968a78] hover:text-[#ddd4c4]">cancelar</button>
        <button type="button" onClick={submit} disabled={!ok} className="px-2.5 py-0.5 rounded-sm bg-[#b09a6a] text-[#1b160f] text-[14px] phone:text-[13px] hover:bg-[#c6b07e] disabled:opacity-40">criar</button>
      </div>
    </div>
  );
}

/** Botão de Morto: separado das condições (muda o token inteiro). */
function DeadToggle({ dead, onToggle }: { dead: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={dead}
      title={dead ? 'Volta a ser um token normal' : 'Fica no mapa (loot, cena), cinza e fora da iniciativa'}
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-sm border text-[14px] phone:text-[13px] transition-colors ${
        dead ? 'border-[#8a3d30] bg-[#8a3d30]/20 text-[#d08a78]' : 'border-[#4d4337] text-[#968a78] hover:text-[#ddd4c4]'
      }`}
    >
      <Skull size={13} /> {dead ? 'morto · reviver' : 'marcar como morto'}
    </button>
  );
}

/** Seção "Condições" da ficha: as ativas viram etiquetas (× tira) e "condição" abre a grade. */
export function ConditionsField({ value, onChange, labelClass, tools, dead, onToggleDead }: {
  value: string[]; onChange: (v: string[]) => void; labelClass: string; tools: ConditionTools; dead: boolean; onToggleDead: () => void;
}) {
  const [open, setOpen] = useState(false);
  const defs = conditionDefs(tools.markers);
  const active = value.map(k => defs.get(k)).filter((c): c is ConditionDef => !!c);
  return (
    <div className="border border-[#332c24] rounded-sm px-2.5 py-2">
      <div className="flex items-center justify-between gap-2 mb-1">
        <span className={`${labelClass} !mb-0`}>Condições</span>
        <div className="flex items-center gap-2">
          <DeadToggle dead={dead} onToggle={onToggleDead} />
          <button type="button" onClick={() => setOpen(o => !o)} className="inline-flex items-center gap-1 text-[14px] phone:text-[13px] text-[#968a78] hover:text-[#c6b07e]">
            {open ? 'fechar' : <><Plus size={13} /> condição</>}
          </button>
        </div>
      </div>
      {active.length > 0 ? (
        <div className="flex flex-wrap gap-1">
          {active.map(c => (
            <span key={c.key} title={c.desc} className="font-sans inline-flex items-center gap-1 pl-1.5 pr-0.5 py-0.5 rounded-sm border bg-black/25 text-[14px] phone:text-[13px] text-[#ddd4c4]" style={{ borderColor: c.color }}>
              <c.Icon size={13} style={{ color: c.color }} /> {c.name}
              <button type="button" onClick={() => onChange(toggleCondition(value, c.key))} className="p-0.5 text-[#6f6556] hover:text-[#c0705e]" aria-label={`Tirar ${c.name}`}><X size={12} /></button>
            </span>
          ))}
        </div>
      ) : (
        !open && <p className="text-[14px] phone:text-[13px] italic text-[#6f6556]">Nenhuma.</p>
      )}
      {open && <div className="mt-2"><ConditionGrid value={value} onToggle={(k) => onChange(toggleCondition(value, k))} tools={tools} /></div>}
    </div>
  );
}

/** Menu do botão direito no token: Morto no topo, depois a grade. Fica preso na tela onde clicou. */
export function TokenConditionMenu({ x, y, name, value, onToggle, onClose, tools, dead, onToggleDead, onDuplicate }: {
  x: number; y: number; name: string; value: string[]; onToggle: (key: string) => void; onClose: () => void;
  tools: ConditionTools; dead: boolean; onToggleDead: () => void;
  /** Só o mestre: cria uma cópia independente do token ao lado dele. */
  onDuplicate?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });

  // Não deixa o menu sair da tela (inclusive quando cresce ao abrir "novo marcador").
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const fit = () => {
      const r = el.getBoundingClientRect();
      setPos({ x: Math.max(8, Math.min(x, window.innerWidth - r.width - 8)), y: Math.max(8, Math.min(y, window.innerHeight - r.height - 8)) });
    };
    fit();
    const ro = new ResizeObserver(fit); ro.observe(el);
    return () => ro.disconnect();
  }, [x, y]);

  useEffect(() => {
    // pointerdown: fecha também com o dedo fora do menu.
    const down = (e: Event) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('pointerdown', down);
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('pointerdown', down); window.removeEventListener('keydown', key); };
  }, [onClose]);

  return (
    <div
      ref={ref}
      style={{ left: pos.x, top: pos.y }}
      onContextMenu={e => e.preventDefault()}
      className="madeira cantos fixed z-[60] w-[min(300px,calc(100vw-16px))] max-h-[calc(100dvh-16px)] overflow-y-auto scroll-fino border border-[#4d4337] rounded-sm shadow-[0_18px_50px_rgba(0,0,0,0.75)] px-3 pt-2.5 pb-3 text-[#ddd4c4] animate-fade-in"
    >
      <div className="relative flex items-baseline justify-between mb-2">
        <h3 className="text-[17px] phone:text-[15px] leading-none text-[#b09a6a] truncate">{name}</h3>
        <button type="button" onClick={onClose} className="p-0.5 text-[#968a78] hover:text-[#ddd4c4]" aria-label="Fechar"><X size={14} /></button>
      </div>
      <div className="relative mb-2.5 flex items-center gap-2">
        <DeadToggle dead={dead} onToggle={onToggleDead} />
        {onDuplicate && (
          <button
            type="button"
            onClick={() => { onDuplicate(); onClose(); }}
            title="Cria outro token igual, com ficha e vida próprias, na casa livre ao lado (Ctrl+C e Ctrl+V também funcionam)"
            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-sm border border-[#4d4337] text-[14px] phone:text-[13px] text-[#968a78] hover:text-[#ddd4c4] transition-colors"
          >
            <Copy size={13} /> duplicar
          </button>
        )}
      </div>
      <div className="relative"><ConditionGrid value={value} onToggle={onToggle} tools={tools} columns={2} /></div>
    </div>
  );
}
