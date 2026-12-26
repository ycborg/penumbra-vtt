import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FantasmasDeMesa } from '../components/Carregando';
import { Nome } from '../components/Nome';
import { Check, ChevronDown, ChevronLeft, ChevronRight, Crown, FileUp, Lock, LogOut, Map as MapIcon, Plus, Search, Settings, Users, X } from 'lucide-react';
import { api, MapFocus, Me, parseInviteCode, TablePage, TableSort, TableSummary } from '../lib/api';
import { navigate } from '../lib/router';
import { CreateTableModal, ImportedTable, TableSettingsModal } from './TableSettings';
import { normalizeTableState } from '../lib/campaign';
import { HubShell } from './HubShell';
import { btn, Cover, ErrorText, errorMessage, input, UserAvatar } from './ui';

const SORT_KEY = 'penumbra:hub-sort';
const SORT_LABELS: Record<TableSort, string> = {
  recent: 'Abertas por último',
  name: 'Nome (A–Z)',
  role: 'Mestre primeiro',
};

const savedSort = (): TableSort => {
  const v = localStorage.getItem(SORT_KEY);
  return v === 'name' || v === 'role' || v === 'recent' ? v : 'recent';
};

const CARD_RATIO = 16 / 9;
/** Quantos quadrados da grade cabem na largura da prévia do jogador. */
const PLAYER_VIEW_CELLS = 14;

/**
 * Prévia do mapa no card.
 * - Mestre (sem foco): o mapa inteiro. Se o formato for muito diferente do card (um mapa
 *   em retrato, por exemplo), preenche o card pelo centro em vez de virar uma tirinha.
 * - Jogador: o pedaço do mapa em volta do token dele, com o token no centro e as bordas
 *   escurecidas (como a visão do personagem).
 */
function MapPreview({ src, focus }: { src: string; focus: MapFocus | null }) {
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const onLoad = (e: React.SyntheticEvent<HTMLImageElement>) =>
    setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight });

  if (!focus) {
    const ratio = natural ? natural.w / natural.h : CARD_RATIO;
    const fitWhole = ratio / CARD_RATIO > 0.55 && ratio / CARD_RATIO < 1.8;
    return (
      <div className="w-full h-full bg-fantasy-900 relative">
        {fitWhole && <img src={src} alt="" aria-hidden className="absolute inset-0 w-full h-full object-cover blur-md opacity-40 scale-110" />}
        <img src={src} alt="" onLoad={onLoad} className={`relative w-full h-full ${fitWhole ? 'object-contain' : 'object-cover'}`} />
      </div>
    );
  }

  // Tudo em pixels da imagem; depois vira porcentagem do card.
  const fx = focus.x / focus.scale, fy = focus.y / focus.scale;
  const cell = focus.grid / focus.scale;
  const viewW = natural ? Math.min(PLAYER_VIEW_CELLS * cell, Math.max(natural.w, natural.h)) : PLAYER_VIEW_CELLS * cell;
  const pctX = (v: number) => (v / viewW) * 100;           // % da largura do card
  const pctY = (v: number) => (v / viewW) * CARD_RATIO * 100; // % da altura do card
  const token = focus.size * cell;
  return (
    <div className="w-full h-full bg-[#13110e] relative overflow-hidden">
      <img
        src={src}
        alt=""
        onLoad={onLoad}
        className="absolute max-w-none"
        style={natural ? { width: `${pctX(natural.w)}%`, left: `${50 - pctX(fx)}%`, top: `${50 - pctY(fy)}%` } : { opacity: 0 }}
      />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_22%,rgba(5,5,5,0.55)_48%,rgba(5,5,5,0.95)_72%)]" />
      <div
        className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-black shadow-[0_0_0_2px_rgba(212,212,216,0.6),0_4px_10px_rgba(0,0,0,0.8)] overflow-hidden"
        style={{ left: '50%', top: '50%', width: `${pctX(token)}%`, aspectRatio: '1', minWidth: 18, background: focus.color }}
      >
        {focus.avatar && <img src={focus.avatar} alt="" className="w-full h-full object-cover" />}
      </div>
    </div>
  );
}

/**
 * Card de uma mesa. No hover, a capa dá lugar à prévia do mapa: o mestre vê o mapa todo;
 * o jogador vê a região em volta do próprio personagem (se ele já estiver no mapa).
 */
function TableCard({ table, saindo, onSettings, onLeave }: { table: TableSummary; saindo: boolean; onSettings: () => void; onLeave: () => void }) {
  const isGM = table.role === 'GM';
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [hovered, setHovered] = useState(false);
  const players = table.memberCount;


  return (
    <div
      role="link"
      tabIndex={0}
      onClick={() => navigate(`/mesa/${table.id}`)}
      onKeyDown={e => { if (e.key === 'Enter') navigate(`/mesa/${table.id}`); }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={() => setHovered(false)}
      className="relative font-sans group text-left madeira border border-fantasy-600 rounded-sm overflow-hidden cursor-pointer outline-none
        shadow-[0_14px_32px_-6px_rgba(0,0,0,0.95),0_2px_6px_rgba(0,0,0,0.7)]
        hover:border-fantasy-accent/55 hover:shadow-[0_14px_32px_-6px_rgba(0,0,0,0.95),0_2px_6px_rgba(0,0,0,0.7),inset_0_0_0_1px_rgba(176,154,106,0.14),inset_0_0_48px_rgba(176,154,106,0.07)] focus-visible:border-fantasy-accent transition-[border-color,box-shadow] duration-200"
    >
      <div className="relative aspect-video overflow-hidden">
        <Cover src={table.coverImage} name={table.name} className="w-full h-full" />
        {(isGM || table.mapPreview) && (
          // A prévia só carrega no hover: mapas podem ser imagens grandes.
          <div className={`absolute inset-0 transition-opacity duration-300 ${hovered ? 'opacity-100' : 'opacity-0'}`}>
            {hovered && (table.mapPreview ? (
              <MapPreview src={table.mapPreview} focus={table.mapFocus} />
            ) : (
              <div className="w-full h-full bg-fantasy-900 bg-[linear-gradient(rgba(176,154,106,0.14)_1px,transparent_1px),linear-gradient(90deg,rgba(176,154,106,0.14)_1px,transparent_1px)] bg-[size:24px_24px] flex items-center justify-center">
                <span className="text-[13.5px] text-gray-500">Nenhum mapa ainda</span>
              </div>
            ))}
            <span className="absolute bottom-2 left-2.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/70 text-[12.5px] font-bold uppercase tracking-wider text-gray-300">
              <MapIcon size={11} /> {isGM ? 'Mapa atual' : 'Seu personagem'}
            </span>
          </div>
        )}
        <span
          className={`absolute top-2.5 left-2.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[12.5px] font-bold uppercase tracking-wider shadow ${
            isGM ? 'bg-fantasy-accent text-fantasy-900' : 'bg-black/60 text-gray-300 border border-white/10 backdrop-blur'
          }`}
        >
          {isGM && <Crown size={11} />} {isGM ? 'Mestre' : 'Jogador'}
        </span>
        {isGM ? (
          <button
            onClick={e => { e.stopPropagation(); onSettings(); }}
            // Sem mouse (celular) não existe hover: o botão fica sempre à vista.
            className="absolute top-2 right-2 p-1.5 [@media(hover:none)]:p-2 rounded-sm bg-black/60 text-gray-300 hover:text-white border border-white/10 opacity-0 group-hover:opacity-100 focus:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity"
            title="Configurações da mesa"
            aria-label="Configurações da mesa"
          >
            <Settings size={15} />
          </button>
        ) : (
          // Como a lixeira dos personagens: o botão só abre a confirmação (sem mouse, fica sempre à vista).
          <button
            onClick={e => { e.stopPropagation(); setConfirmLeave(true); }}
            className="absolute top-2 right-2 p-1.5 [@media(hover:none)]:p-2 rounded-sm bg-black/60 text-gray-300 hover:text-[#e08f7d] hover:border-[#8a3d30] border border-white/10 opacity-0 group-hover:opacity-100 focus:opacity-100 [@media(hover:none)]:opacity-100 transition-all"
            title="Sair da mesa"
            aria-label={`Sair da mesa ${table.name}`}
          >
            <LogOut size={15} />
          </button>
        )}
      </div>
      <div className="px-4 py-3 phone:px-3 phone:py-2.5">
        <h3 className="text-[18px] phone:text-[16px] text-gray-100 truncate"><Nome texto={table.name} /></h3>
        <div className="mt-1 flex items-center gap-3 text-[13.5px] phone:text-[12.5px] text-gray-500">
          <span className="inline-flex items-center gap-1"><Users size={12} /> {players} {players === 1 ? 'pessoa' : 'pessoas'}</span>
          {!isGM && <span className="truncate">Mestre: {table.ownerName}</span>}
          {table.hasPassword && <span className="inline-flex items-center gap-1"><Lock size={11} /> Senha</span>}
        </div>
      </div>
      {/* Confirmação por cima do card inteiro, como em apagar personagem: Cancelar ou Sair (tocar fora dos botões cancela). */}
      {confirmLeave && (
        <div
          className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 px-5 text-center bg-[#0f0d0b]/95 animate-fade-in cursor-default"
          onClick={e => { e.stopPropagation(); setConfirmLeave(false); }}
          onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') setConfirmLeave(false); }}
          role="alertdialog"
          aria-label={`Sair da mesa ${table.name}?`}
        >
          <div className="min-w-0 max-w-full leading-snug">
            <span className="block text-[16px] text-gray-200 truncate">Sair de {table.name}?</span>
            <span className="block mt-1 text-[13.5px] text-gray-500">Para voltar, vai precisar do convite de novo.</span>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={e => { e.stopPropagation(); setConfirmLeave(false); }} className="h-9 px-4 rounded-sm text-[14px] text-gray-400 hover:text-white">Cancelar</button>
            <button type="button" autoFocus disabled={saindo} onClick={e => { e.stopPropagation(); onLeave(); }} className="h-9 px-4 rounded-sm border border-[#8a3d30] text-[14px] text-[#d08a78] hover:bg-fantasy-danger hover:text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed">{saindo ? 'Saindo…' : 'Sair da mesa'}</button>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * "Ordenar por": menu no estilo do site (o <select> nativo abre branco, com as cores do sistema).
 * Abre para baixo, alinhado à direita; fecha ao escolher, ao tocar fora ou com Esc.
 */
function SortMenu({ value, onChange }: { value: TableSort; onChange: (s: TableSort) => void }) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!boxRef.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Ordenar por: ${SORT_LABELS[value]}`}
        className={`h-[38px] phone:h-9 inline-flex items-center gap-2 pl-3 pr-2 rounded-sm border bg-black/30 text-sm phone:text-[13.5px] text-gray-200 transition-colors ${open ? 'border-fantasy-accent' : 'border-fantasy-600 hover:border-fantasy-500'}`}
      >
        {SORT_LABELS[value]}
        <ChevronDown size={15} className={`text-fantasy-accent transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <ul role="listbox" aria-label="Ordenar por" className="madeira absolute right-0 top-full mt-1.5 z-30 min-w-full w-max border border-fantasy-600 rounded-sm shadow-[0_14px_32px_-6px_rgba(0,0,0,0.95)] p-1 animate-fade-in">
          {(Object.keys(SORT_LABELS) as TableSort[]).map(s => (
            <li key={s} role="option" aria-selected={s === value}>
              <button
                type="button"
                onClick={() => { onChange(s); setOpen(false); }}
                className={`relative w-full flex items-center gap-2 pl-2 pr-3 py-2 rounded-sm text-left text-sm phone:text-[13.5px] transition-colors ${s === value ? 'text-fantasy-accent bg-fantasy-accent/10' : 'text-gray-300 hover:bg-black/30 hover:text-white'}`}
              >
                <Check size={14} className={s === value ? '' : 'invisible'} /> {SORT_LABELS[s]}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** "‹ 1 2 … 7 ›": mostra a primeira, a última e as vizinhas da atual. */
function Pagination({ page, totalPages, onChange }: { page: number; totalPages: number; onChange: (p: number) => void }) {
  if (totalPages <= 1) return null;
  const pages = [...new Set([1, page - 1, page, page + 1, totalPages])].filter(p => p >= 1 && p <= totalPages).sort((a, b) => a - b);
  const item = 'min-w-9 h-9 px-2 rounded-sm text-xs font-bold transition-colors';
  return (
    <nav className="flex items-center justify-center gap-1.5 mt-10" aria-label="Páginas">
      <button className={`${item} text-gray-400 hover:bg-fantasy-800 hover:text-white disabled:opacity-30`} disabled={page === 1} onClick={() => onChange(page - 1)} aria-label="Página anterior">
        <ChevronLeft size={16} className="mx-auto" />
      </button>
      {pages.map((p, i) => (
        <React.Fragment key={p}>
          {i > 0 && p - pages[i - 1] > 1 && <span className="text-gray-600 px-1">…</span>}
          <button
            className={`${item} ${p === page ? 'bg-fantasy-accent text-fantasy-900' : 'text-gray-400 hover:bg-fantasy-800 hover:text-white'}`}
            onClick={() => onChange(p)}
            aria-current={p === page ? 'page' : undefined}
          >
            {p}
          </button>
        </React.Fragment>
      ))}
      <button className={`${item} text-gray-400 hover:bg-fantasy-800 hover:text-white disabled:opacity-30`} disabled={page === totalPages} onClick={() => onChange(page + 1)} aria-label="Próxima página">
        <ChevronRight size={16} className="mx-auto" />
      </button>
    </nav>
  );
}

export function Hub({ me, onLogout }: { me: Me; onLogout: () => void }) {
  const [data, setData] = useState<TablePage | null>(null);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  /** Importar mesa: o arquivo é lido aqui e a mesa nova é criada com o conteúdo dele. */
  const importRef = useRef<HTMLInputElement>(null);
  const [imported, setImported] = useState<ImportedTable | null>(null);
  const [importError, setImportError] = useState('');
  const pickImport = async (file: File | undefined) => {
    if (!file) return;
    setImportError('');
    let raw: unknown;
    try { raw = JSON.parse(await file.text()); } catch { setImportError('Este arquivo não é uma mesa do Penumbra (JSON inválido).'); return; }
    const state = normalizeTableState(raw);
    if (!state) { setImportError('Este arquivo não é uma mesa do Penumbra.'); return; }
    const fromFile = (raw as { name?: unknown }).name;
    const name = typeof fromFile === 'string' && fromFile.trim() ? fromFile.trim().slice(0, 80) : file.name.replace(/\.json$/i, '').replace(/[-_]+/g, ' ').slice(0, 80);
    setImported({ fileName: file.name, name, state });
  };
  const [settingsFor, setSettingsFor] = useState<string | null>(null);
  const [invite, setInvite] = useState('');
  const [inviteError, setInviteError] = useState('');
  /** Saindo de uma mesa: evita um segundo clique disparar outra requisição (que volta "Mesa não encontrada."). */
  const [saindo, setSaindo] = useState(false);

  const [search, setSearch] = useState('');
  const [query, setQuery] = useState(''); // a busca vai pro servidor só depois de uma pausa na digitação
  const [sort, setSort] = useState<TableSort>(savedSort);
  const [page, setPage] = useState(1);

  useEffect(() => {
    const t = window.setTimeout(() => { setQuery(search.trim()); setPage(1); }, 250);
    return () => window.clearTimeout(t);
  }, [search]);

  // Só a resposta do pedido mais recente vale: uma busca antiga que chega atrasada não sobrescreve a lista.
  const ultimoPedido = useRef(0);
  const load = useCallback(() => {
    const params = new URLSearchParams({ q: query, sort, page: String(page) });
    const pedido = ++ultimoPedido.current;
    return api<TablePage>(`/tables?${params}`)
      .then(d => {
        if (pedido !== ultimoPedido.current) return;
        // Apagou/saiu da última mesa da página: volta uma página.
        if (d.items.length === 0 && d.page > 1) setPage(d.page - 1);
        else { setData(d); setError(''); }
      })
      .catch(err => { if (pedido === ultimoPedido.current) setError(errorMessage(err)); });
  }, [query, sort, page]);
  useEffect(() => { load(); }, [load]);

  const changeSort = (s: TableSort) => {
    setSort(s);
    setPage(1);
    localStorage.setItem(SORT_KEY, s);
  };

  const join = (e: React.FormEvent) => {
    e.preventDefault();
    const code = parseInviteCode(invite);
    if (!code) return setInviteError('Cole o link de convite que o mestre mandou.');
    navigate(`/convite/${code}`);
  };

  const leave = async (table: TableSummary) => {
    if (saindo) return;
    setSaindo(true);
    try {
      await api(`/tables/${table.id}/members/${me.id}`, { method: 'DELETE' });
      load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaindo(false);
    }
  };

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const hasAnyTable = !!data && (data.total > 0 || query !== '');

  return (
    <HubShell me={me} onLogout={onLogout}>
      <main className="inicio-caixa py-10 phone:py-5">
        {/* Topo: título e explicação; Criar e Importar ao lado (no celular em pé, embaixo, lado a lado). */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <h1 className="hub-titulo">Suas mesas</h1>
            <p className="hub-sub">Crie uma mesa para mestrar ou entre com o convite de um amigo.</p>
          </div>
          <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
            <input ref={importRef} type="file" accept=".json,application/json" className="hidden" onChange={e => { pickImport(e.target.files?.[0]); e.target.value = ''; }} />
            <button className={`${btn.ghost} phone:!py-1.5 phone:!text-[14px]`} onClick={() => importRef.current?.click()} title="Criar uma mesa a partir de um arquivo exportado antes"><FileUp size={14} /> Importar</button>
            <button className={`${btn.primary} phone:!py-1.5 phone:!text-[14px]`} onClick={() => setCreating(true)}><Plus size={14} /> Criar mesa</button>
          </div>
        </div>
        {/* Convite: uma linha só, com o botão colado no campo. */}
        <form onSubmit={join} className="mt-5 phone:mt-4 flex gap-2 max-w-md">
          <input
            className={`${input} min-w-0 phone:!py-1.5 phone:!text-[14px]`}
            placeholder="Cole o link de convite"
            aria-label="Link de convite"
            value={invite}
            onChange={e => { setInvite(e.target.value); setInviteError(''); }}
          />
          <button className={`${btn.ghost} shrink-0 phone:!py-1.5 phone:!text-[14px]`} disabled={!invite.trim()}>Entrar</button>
        </form>
        <div className="h-px bg-fantasy-800 my-6 phone:my-4" />
        <ErrorText>{inviteError}</ErrorText>
        <ErrorText>{importError}</ErrorText>

        {hasAnyTable && (
          <div className="flex flex-row items-center gap-3 mb-6 phone:gap-2 phone:mb-4">
            <div className="relative flex-1 min-w-0 max-w-sm">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 pointer-events-none" />
              <input
                className={`${input} pl-9 pr-8`}
                placeholder="Buscar pelo nome da mesa"
                value={search}
                onChange={e => setSearch(e.target.value)}
                aria-label="Buscar mesas"
              />
              {search && (
                <button className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-500 hover:text-white" onClick={() => setSearch('')} aria-label="Limpar busca">
                  <X size={14} />
                </button>
              )}
            </div>
            <div className="flex items-center gap-2 text-xs text-gray-500 sm:ml-auto shrink-0">
              <span className="hidden sm:inline">Ordenar por</span>
              <SortMenu value={sort} onChange={changeSort} />
            </div>
          </div>
        )}
        <ErrorText>{error}</ErrorText>

        {data === null ? (
          !error && <FantasmasDeMesa />
        ) : data.items.length === 0 ? (
          query ? (
            <div className="border border-dashed border-fantasy-700 rounded-sm py-16 text-center">
              <p className="text-gray-400">Nenhuma mesa com “{query}”.</p>
            </div>
          ) : (
            <div className="border border-dashed border-fantasy-700 rounded-sm py-20 text-center">
              <p className="font-rpg text-gray-400">Nenhuma mesa por aqui ainda.</p>
              <p className="text-sm text-gray-600 mt-2">Crie a sua ou cole acima o link que o mestre mandou.</p>
            </div>
          )
        ) : (
          <>
            <div className="grid grid-cols-1 gap-6 phone:gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {data.items.map(t => (
                <TableCard key={t.id} table={t} saindo={saindo} onSettings={() => setSettingsFor(t.id)} onLeave={() => leave(t)} />
              ))}
            </div>
            <Pagination page={data.page} totalPages={totalPages} onChange={p => { setPage(p); document.querySelector('main')?.parentElement?.scrollTo({ top: 0 }); }} />
            <p className="text-center text-[13.5px] text-gray-600 mt-4">
              {data.total} {data.total === 1 ? 'mesa' : 'mesas'}{query ? ` com “${query}”` : ''}
            </p>
          </>
        )}
      </main>

      {creating && (
        <CreateTableModal
          onClose={() => setCreating(false)}
          onCreated={t => { setCreating(false); load(); setSettingsFor(t.id); }}
        />
      )}
      {imported && (
        <CreateTableModal
          imported={imported}
          onClose={() => setImported(null)}
          onCreated={t => { setImported(null); load(); setSettingsFor(t.id); }}
        />
      )}
      {settingsFor && (
        <TableSettingsModal
          tableId={settingsFor}
          onClose={() => setSettingsFor(null)}
          onChanged={load}
          onDeleted={() => { setSettingsFor(null); load(); }}
        />
      )}
    </HubShell>
  );
}
