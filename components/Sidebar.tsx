
import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { MessageSquare, Users, Send, Pencil, ChevronDown, Settings, Plus, Upload, Trash2, Download, MapPin, ListFilter, Check, X, Library, FileUp, FileDown, BookmarkPlus, Eye, MoreVertical, Sun, Moon, UserRound } from 'lucide-react';
import { ChatMessage, Character, MapLayer } from '../types';
import { MapsPanel } from './MapsPanel';
import { memberName, type TableMember } from '../lib/api';
import { PLAYER_COLORS, memberColor } from '../lib/playerColors';
import { Avatar } from './Avatar';
import { Nome } from './Nome';
import { uploadImage } from '../lib/images';
import { setChatVisible } from '../lib/sound';

/** Filtros dos tokens do mestre (só na visão do mestre). */
type GmFilter = 'all' | 'hidden' | 'visible' | 'bench' | 'board';
const GM_FILTERS: { key: GmFilter; label: string; title: string; test: (c: Character) => boolean }[] = [
  { key: 'all', label: 'Todos', title: 'Todos os seus tokens', test: () => true },
  { key: 'hidden', label: 'Ocultos', title: 'Inimigos: os jogadores só veem quando estão na luz', test: c => !!c.hidden },
  { key: 'visible', label: 'Visíveis', title: 'NPCs: os jogadores veem sempre que estão no mapa', test: c => !c.hidden },
  { key: 'board', label: 'Posicionados', title: 'No mapa agora', test: c => c.isOnBoard !== false },
  { key: 'bench', label: 'Bancada', title: 'Fora do mapa', test: c => c.isOnBoard === false },
];

/**
 * Fecha um menu ao clicar fora dele (em qualquer lugar da tela, inclusive no mapa) ou com Esc.
 * "Dentro" é o elemento que envolve o botão que abre o menu e o próprio menu.
 */
function useCloseOnOutside(ref: React.RefObject<HTMLElement>, open: boolean, onClose: () => void) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) closeRef.current(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') closeRef.current(); };
    document.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      window.removeEventListener('keydown', key);
    };
  }, [open, ref]);
}

/**
 * Rolagem no chat: as linhas do detalhe em Alegreya e o TOTAL grande, em dourado, à direita.
 */
function RollText({ text }: { text: string }) {
  const lines = text.trim().split('\n');
  const totalLine = lines.find(l => /^TOTAL:/i.test(l.trim()));
  // Rolagens antigas escreviam "Total: 13 [ 4, 5, 4 ]": o número fica no total e os dados descem
  // para uma linha de detalhe, como nas rolagens novas.
  const m = totalLine?.replace(/^\s*TOTAL:\s*/i, '').trim().match(/^(-?\d+)\s*\[\s*(.*?)\s*\]$/);
  const total = m ? m[1] : totalLine?.replace(/^\s*TOTAL:\s*/i, '').trim();
  const rest = lines.filter(l => l !== totalLine);
  if (m) rest.push(`Dados: ${m[2]}`);
  return (
    <div className="bg-black/30 px-2.5 py-2 rounded-sm border border-fantasy-700 border-l-2 border-l-[#8c7a52]">
      {rest.map((l, i) => <div key={i} className={/[\[\]0-9]/.test(l) ? 'num text-[14px] phone:text-[13px] text-gray-400 whitespace-pre-wrap' : 'text-[15px] phone:text-[13.5px] text-gray-300 whitespace-pre-wrap'}>{l}</div>)}
      {total !== undefined && <div className="flex items-baseline justify-between mt-0.5"><span className="font-ui text-[12px] phone:text-[11.5px] text-gray-500">total</span><span className="num text-[26px] phone:text-[22px] leading-none text-fantasy-accent">{total}</span></div>}
    </div>
  );
}

const sectionTitle = 'text-[16px] phone:text-[14.5px] text-fantasy-accent';

/** Cabeçalho "Tokens do mestre" com o filtro: ícone de funil que abre um menu. */
function GmFilterHeader({ title, tokens, value, onChange }: { title: string; tokens: Character[]; value: GmFilter; onChange: (f: GmFilter) => void }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const count = (f: (typeof GM_FILTERS)[number]) => tokens.filter(f.test).length;
  const active = GM_FILTERS.find(f => f.key === value) ?? GM_FILTERS[0];

  return (
      <div className="relative flex items-end justify-between gap-2 pt-2 pb-1 border-b border-fantasy-700/60">
        <h3 className={`${sectionTitle} min-w-0 truncate`}>
          {title}
          {value !== 'all' && <span className="text-fantasy-accent normal-case tracking-normal"> · {active.label}</span>}
        </h3>
        <div className="relative flex items-center gap-1 shrink-0">
          {value !== 'all' && (
            <button type="button" onClick={() => onChange('all')} className="p-0.5 text-gray-500 hover:text-white" title="Limpar filtro"><X size={12} /></button>
          )}
          <button
            type="button"
            onClick={() => setMenuOpen(o => !o)}
            aria-expanded={menuOpen}
            aria-label="Filtrar tokens do mestre"
            title="Filtrar"
            className={`p-1 rounded transition-colors ${value !== 'all' || menuOpen ? 'text-fantasy-accent' : 'text-gray-500 hover:text-white'}`}
          >
            <ListFilter size={14} />
          </button>
        {/* Menu flutuante (por cima de tudo, preso ao funil): não some atrás da lista nem da gaveta no celular. */}
        {menuOpen && (
          <>
            <FloatingMenu onClose={() => setMenuOpen(false)}>
              {GM_FILTERS.map(f => {
                const on = f.key === value;
                return (
                  <button
                    key={f.key}
                    type="button"
                    role="menuitemradio"
                    aria-checked={on}
                    onClick={() => { onChange(f.key); setMenuOpen(false); }}
                    className={`w-full flex items-start gap-2 px-3 py-1.5 rounded-sm text-left hover:bg-white/[0.05] ${on ? 'text-fantasy-accent' : 'text-gray-300'}`}
                  >
                    <span className="w-3 pt-0.5 shrink-0">{on && <Check size={12} />}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex justify-between font-ui text-[14px] phone:text-[13px]"><span>{f.label}</span><span className="num text-gray-600">{count(f)}</span></span>
                      <span className="block text-[13px] phone:text-[12px] text-gray-500 leading-snug">{f.title}</span>
                    </span>
                  </button>
                );
              })}
            </FloatingMenu>
          </>
        )}
        </div>
      </div>
    );
}

/** Toque: quanto tempo segurar um card da lista para começar a reordenar. */
const TOUCH_HOLD_MS = 380;

type MenuItem = { label: string; hint?: string; icon?: React.ReactNode; disabled?: boolean; onClick: () => void };

/** Menu de opções, ancorado no botão que o abre. */
/**
 * Menu pequeno (três pontinhos, Importar, Trazer…). Desenhado por cima da página toda (portal), preso ao
 * botão que o abriu: assim os cards de baixo não passam por cima dele e a lista com rolagem não o corta.
 * Perto do fim da tela, abre para cima. Rolar a lista ou girar a tela fecha o menu.
 */
function FloatingMenu({ onClose, className = '', children }: { onClose: () => void; className?: string; children: React.ReactNode }) {
  const markRef = useRef<HTMLSpanElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const [place, setPlace] = useState<React.CSSProperties | null>(null);

  useLayoutEffect(() => {
    const anchor = markRef.current?.parentElement;
    if (!anchor) return;
    const r = anchor.getBoundingClientRect();
    const h = menuRef.current?.scrollHeight ?? 200;
    const right = Math.max(8, window.innerWidth - r.right);
    // Espaço livre embaixo e em cima do botão. Cabe embaixo: abre embaixo; senão, onde couber;
    // se não cabe em lugar nenhum, abre no lado maior e rola por dentro.
    const below = window.innerHeight - r.bottom - 16, above = r.top - 16;
    const down = h <= below || (h > above && below >= above);
    setPlace(down
      ? { right, top: r.bottom + 8, maxHeight: below, transformOrigin: 'top right' }
      : { right, bottom: window.innerHeight - r.top + 8, maxHeight: above, transformOrigin: 'bottom right' });
  }, []);

  useEffect(() => {
    // Fora = nem o botão que abriu (ele mesmo alterna o menu) nem o próprio menu.
    const inside = (t: EventTarget | null) => !!t && (!!markRef.current?.parentElement?.contains(t as Node) || !!menuRef.current?.contains(t as Node));
    const down = (e: PointerEvent) => { if (!inside(e.target)) closeRef.current(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') closeRef.current(); };
    const scroll = (e: Event) => { if (!menuRef.current?.contains(e.target as Node)) closeRef.current(); };
    // Só fecha quando a tela gira (no celular, a barra de endereço que some ao rolar também dispara resize).
    const w0 = window.innerWidth;
    const resize = () => { if (window.innerWidth !== w0) closeRef.current(); };
    document.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key);
    window.addEventListener('scroll', scroll, true);
    window.addEventListener('resize', resize);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      window.removeEventListener('keydown', key);
      window.removeEventListener('scroll', scroll, true);
      window.removeEventListener('resize', resize);
    };
  }, []);

  // O portal ainda repassa os eventos do React para o card: param aqui (senão abriria a ficha ou começaria a arrastar).
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  return (
    <>
      <span ref={markRef} hidden />
      {createPortal(
        <div
          ref={menuRef}
          role="menu"
          style={place ?? { top: 0, right: 0, visibility: 'hidden' }}
          onClick={stop} onPointerDown={stop} onMouseDown={stop} onTouchStart={stop}
          className={`fixed z-[95] w-60 max-w-[calc(100vw-16px)] overflow-y-auto overscroll-contain p-1 rounded-sm bg-[#1a1714] border border-fantasy-600 shadow-[0_18px_44px_-8px_rgba(0,0,0,0.95)] animate-menu-in ${className}`}
        >
          {children}
        </div>,
        document.body,
      )}
    </>
  );
}

function PopMenu({ items, onClose }: { items: MenuItem[]; onClose: () => void }) {
  return (
    <FloatingMenu onClose={onClose}>
      {items.map(it => (
        <button
          key={it.label}
          type="button"
          role="menuitem"
          disabled={it.disabled}
          onClick={e => { e.stopPropagation(); onClose(); it.onClick(); }}
          className="group/item w-full flex items-start gap-3 px-3 py-2 rounded-sm text-left transition-colors hover:bg-white/[0.05] disabled:opacity-40 disabled:hover:bg-transparent disabled:cursor-default"
        >
          {it.icon && <span className="mt-0.5 text-gray-500 group-hover/item:text-fantasy-accent transition-colors">{it.icon}</span>}
          <span className="min-w-0">
            <span className="block font-ui text-[14px] phone:text-[13px] text-gray-200 group-hover/item:text-white">{it.label}</span>
            {it.hint && <span className="block mt-0.5 text-[13px] phone:text-[12px] text-gray-500 leading-snug">{it.hint}</span>}
          </span>
        </button>
      ))}
    </FloatingMenu>
  );
}

interface SidebarProps {
  logs: ChatMessage[];
  characters: Character[];
  collapsed: boolean;
  onSelectCharacter: (id: string) => void;
  onSendMessage: (text: string) => void;
  onAddCharacter: (overrides?: Partial<Character>) => void;
  onDeleteCharacter: (id: string) => void;
  /** Mapas da mesa (aba Mestre). */
  maps: MapLayer[];
  onAddMap: (layer: MapLayer) => void;
  onUpdateMap: (id: string, updates: Partial<MapLayer>) => void;
  onDeleteMap: (id: string) => void;
  onReorderMap: (id: string, dir: 1 | -1) => void;
  /** Sobe (+1) ou desce (-1) as paredes entre os mapas. */
  onMoveWalls: (dir: 1 | -1) => void;
  selectedMapId: string | null;
  onSelectMap: (id: string | null) => void;
  gridSize: number;
  setGridSize: (n: number) => void;
  onExportCharacter: (id: string) => void;
  onImportCharacter: (file: File) => void;
  /** Guarda uma cópia da ficha em "Personagens" (a biblioteca da conta). */
  onSaveToLibrary: (id: string) => Promise<void>;
  /** Mestre: abrir a lista dos seus personagens para trazer um como token seu. */
  onImportFromLibrary: () => void;
  onUpdateCharacter?: (id: string, updates: Partial<Character>) => void;
  /** Onde guardar a ordem dos cards da party (cada pessoa arruma a sua). */
  orderKey: string;
  isGM: boolean;
  /** Quem está com a mesa aberta (para mostrar só as próprias fichas ao jogador). */
  userId: string;
  members: TableMember[];
  /** Nome de quem está jogando nesta mesa (vai em toda mensagem e rolagem). */
  myName: string;
  /** Troca o próprio nome nesta mesa (null = volta ao nome da conta). */
  onRename: (nickname: string | null) => Promise<void>;
  /** Jogador: troca a própria cor nesta mesa (chave da paleta). O mestre não tem: é sempre dourado. */
  onPickColor?: (key: string) => Promise<void>;
  /** Nomes que dá para usar no chat: o da conta (primeiro) e os dos tokens que a pessoa controla. */
  speakOptions: string[];
  /** Mouse sobre um card da party (null ao sair): destaca o token no mapa. */
  onHoverCharacter?: (id: string | null) => void;
  /** Jogador: abrir "Trazer personagem" (fichas da biblioteca dele). */
  onBringCharacter?: () => void;
  /** Jogador: criar um token novo só desta mesa (pet, invocação). */
  onNewOwnToken?: () => void;
  /** Arrastar um card até o mapa: onde (em casas) cai um ponto da tela, ou null se ali não é o mapa. */
  mapPointAt?: (clientX: number, clientY: number) => { x: number; y: number; cellPx: number } | null;
  /** Card solto em cima do mapa: põe o token ali (sai da bancada). */
  onPlaceOnMap?: (id: string, at: { x: number; y: number }, free?: boolean) => void;
  /** Botão "Colocar no mapa": põe o token no centro do que a pessoa está vendo. */
  onPlaceAtView?: (id: string) => void;
  /** Onde guardar (no navegador) a última mensagem do chat que esta pessoa leu nesta mesa. */
  chatReadKey: string;
  /** Mestre: mostrar a visão dos próprios tokens no mapa (só para ele). */
  showGMVision: boolean;
  /** Penumbra da mesa ligada: aí o mestre escolhe dia ou noite na aba Mestre. */
  visionEnabled?: boolean;
  nightMode?: boolean;
  onSetNightMode?: (night: boolean) => void;
  onToggleGMVision: (on: boolean) => void;
  /**
   * Celular em pé: a barra vira uma gaveta embaixo do mapa. Fechada, mostra só as abas; tocar numa
   * aba abre, tocar na aba aberta fecha.
   */
  drawer?: { open: boolean; onToggle: (open: boolean) => void };
}

export const Sidebar: React.FC<SidebarProps> = ({
  logs, characters, collapsed, onSelectCharacter, onSendMessage,
  onAddCharacter, onDeleteCharacter,
  maps, onAddMap, onUpdateMap, onDeleteMap, onReorderMap, onMoveWalls, selectedMapId, onSelectMap,
  gridSize, setGridSize,
  onExportCharacter, onImportCharacter, onSaveToLibrary, onImportFromLibrary, onUpdateCharacter,
  orderKey, isGM, userId, members, myName, onRename, onPickColor, speakOptions, onHoverCharacter, onBringCharacter, onNewOwnToken, mapPointAt, onPlaceOnMap, onPlaceAtView, chatReadKey,
  showGMVision, onToggleGMVision, drawer, visionEnabled, nightMode, onSetNightMode,
}) => {
  const [activeTab, setActiveTab] = useState<'chat' | 'char' | 'dm'>('char');
  // Trocou para a visão de jogador (modo de teste) com a aba Mestre aberta: volta para Tokens.
  useEffect(() => { if (!isGM && activeTab === 'dm') setActiveTab('char'); }, [isGM, activeTab]);
  /** Gaveta do celular fechada: só as abas aparecem. */
  const peek = !!drawer && !drawer.open;
  /** O chat está de fato na tela (aba do chat, com a barra aberta). */
  const chatShown = activeTab === 'chat' && !peek;
  /** Toque numa aba: na gaveta, abre (ou fecha, se já é a aberta). */
  const pickTab = (tab: 'chat' | 'char' | 'dm') => {
    setActiveTab(tab);
  };
  // Avisa o som se o chat está na tela (rolagem sem dados 3D só toca a página quando não está).
  useEffect(() => {
    setChatVisible(!collapsed && chatShown);
    return () => setChatVisible(false);
  }, [collapsed, chatShown]);
  const [inputText, setInputText] = useState('');
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [gmFilter, setGmFilter] = useState<GmFilter>('all');

  const importInputRef = useRef<HTMLInputElement>(null);
  const [importMenu, setImportMenu] = useState(false);
  const [saveMenuId, setSaveMenuId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [bringMenu, setBringMenu] = useState(false);
  // Ordem dos cards (arrastar para reorganizar). Fica guardada neste navegador, por mesa e pessoa.
  const [order, setOrder] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem(orderKey) ?? '[]'); } catch { return []; }
  });
  /*
   * Arrastar para reorganizar: o card sai da lista e segue o mouse; os outros abrem espaço na hora,
   * com animação, mostrando onde ele vai encaixar. Só dentro do próprio grupo.
   */
  /** overMap: o card saiu da lista e está em cima do mapa (vira a bolinha do token, em x/y). */
  type DragView = { id: string; group: string; top: number; left: number; width: number; height: number; dropping: boolean; overMap?: boolean; x?: number; y?: number; cellPx?: number };
  const [dragView, setDragView] = useState<DragView | null>(null);
  const [preview, setPreview] = useState<string[] | null>(null);
  /**
   * Toque: arrastar o dedo rola a lista; para reordenar, segura o card (TOUCH_HOLD_MS) e então arrasta.
   * Mouse: arrastar 5px já pega o card.
   */
  const pending = useRef<{ id: string; group: string; ids: string[]; x: number; y: number; el: HTMLElement; touch: boolean; armed?: boolean } | null>(null);
  /** Começa o arrasto de um card (o efeito abaixo define; o toque chama depois de segurar). */
  const beginDragRef = useRef<(p: NonNullable<typeof pending.current>) => void>(() => {});
  /** Tela de toque (sem mouse): cards mais compactos e as ações num menu "⋯". */
  const [coarse, setCoarse] = useState(() => typeof window !== 'undefined' && window.matchMedia('(hover: none)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(hover: none)');
    const on = () => setCoarse(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  /** Espaço entre os cards (o arrasto usa para calcular as vagas). */
  const cardGap = coarse ? 8 : 12;
  const cardGapRef = useRef(cardGap);
  cardGapRef.current = cardGap;
  /** Toque: card com o menu "⋯" aberto. */
  const [actMenuId, setActMenuId] = useState<string | null>(null);
  const dragInfo = useRef<{ id: string; group: string; ids: string[]; original: string[]; index: number; grabDY: number; slotH: number; canPlace: boolean; overMap: boolean; lastX: number; lastY: number; alt?: boolean } | null>(null);
  /** O efeito do arrasto não reinicia a cada render: lê daqui quem pode ir para o mapa e como pôr lá. */
  const placeRef = useRef({ mapPointAt, onPlaceOnMap, canPlace: (_id: string): boolean => false });
  placeRef.current = {
    mapPointAt, onPlaceOnMap,
    canPlace: (id: string) => { const c = characters.find(ch => ch.id === id); return !!c && (isGM || c.ownerId === userId); },
  };
  const suppressClick = useRef(false);
  const itemEls = useRef(new Map<string, HTMLElement>());
  const listEls = useRef(new Map<string, HTMLElement>());
  const scrollRef = useRef<HTMLDivElement>(null);
  const prevTops = useRef(new Map<string, number>());
  const allIdsRef = useRef<string[]>([]);
  const hoverRef = useRef(onHoverCharacter);
  hoverRef.current = onHoverCharacter;

  // Animação de troca de lugar (FLIP): cada card que mudou de posição desliza da antiga para a nova.
  useLayoutEffect(() => {
    const next = new Map<string, number>();
    itemEls.current.forEach((el, id) => {
      const top = el.offsetTop;
      next.set(id, top);
      const prev = prevTops.current.get(id);
      if (prev !== undefined && prev !== top) {
        el.animate([{ transform: `translateY(${prev - top}px)` }, { transform: 'translateY(0)' }], { duration: 220, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
      }
    });
    prevTops.current = next;
  });

  useEffect(() => {
    const saveOrder = (ids: string[]) => {
      setOrder(ids);
      try { localStorage.setItem(orderKey, JSON.stringify(ids)); } catch { /* sem espaço: só não guarda */ }
    };
    const commit = (id: string, groupIds: string[]) => {
      const at = groupIds.indexOf(id);
      const ids = allIdsRef.current.filter(x => x !== id);
      if (at > 0) ids.splice(ids.indexOf(groupIds[at - 1]) + 1, 0, id);
      else if (groupIds.length > 1) ids.splice(ids.indexOf(groupIds[1]), 0, id);
      else ids.push(id);
      saveOrder(ids);
    };
    const finish = (cancel: boolean) => {
      pending.current = null;
      const d = dragInfo.current;
      if (!d) return;
      dragInfo.current = null;
      suppressClick.current = true;
      window.setTimeout(() => { suppressClick.current = false; }, 0);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      // Solto em cima do mapa: o token vai para lá; a ordem da lista fica como estava.
      if (d.overMap) {
        const at = !cancel ? placeRef.current.mapPointAt?.(d.lastX, d.lastY) : null;
        if (at) placeRef.current.onPlaceOnMap?.(d.id, at, d.alt);
        setDragView(null); setPreview(null);
        return;
      }
      if (cancel) { d.ids = d.original; d.index = d.original.indexOf(d.id); setPreview(d.original); }
      else commit(d.id, d.ids);
      // O card solto desliza até a vaga dele antes de sumir.
      const list = listEls.current.get(d.group);
      const slotTop = list ? list.getBoundingClientRect().top + d.index * d.slotH : null;
      setDragView(v => v && { ...v, top: slotTop ?? v.top, dropping: true });
      window.setTimeout(() => { setDragView(null); setPreview(null); }, 170);
    };
    const begin = (p: NonNullable<typeof pending.current>) => {
      if (dragInfo.current) return;
      const rect = p.el.getBoundingClientRect();
      dragInfo.current = { id: p.id, group: p.group, ids: p.ids, original: p.ids, index: p.ids.indexOf(p.id), grabDY: p.y - rect.top, slotH: rect.height + cardGapRef.current, canPlace: placeRef.current.canPlace(p.id) && !!placeRef.current.onPlaceOnMap, overMap: false, lastX: p.x, lastY: p.y };
      hoverRef.current?.(null);
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'grabbing';
      setPreview(p.ids);
      setDragView({ id: p.id, group: p.group, top: rect.top, left: rect.left, width: rect.width, height: rect.height, dropping: false });
    };
    beginDragRef.current = begin;
    const move = (e: PointerEvent) => {
      const p = pending.current;
      if (p && !dragInfo.current) {
        const dist = Math.hypot(e.clientX - p.x, e.clientY - p.y);
        if (p.touch) {
          // Mexeu antes de segurar o bastante: é rolagem, não arrasto.
          if (!p.armed) { if (dist > 8) pending.current = null; return; }
        } else if (dist < 5) return;
        begin(p);
      }
      const d = dragInfo.current;
      if (!d) return;
      e.preventDefault();
      d.lastX = e.clientX; d.lastY = e.clientY; d.alt = e.altKey;
      // Fora da lista, em cima do mapa: o card vira o token, seguindo o dedo/mouse.
      const onMap = d.canPlace ? placeRef.current.mapPointAt?.(e.clientX, e.clientY) : null;
      if (onMap) {
        if (!d.overMap) { d.overMap = true; d.ids = d.original; d.index = d.original.indexOf(d.id); setPreview(d.original); }
        // Encaixa no centro da casa sob o ponteiro (o token, de qualquer tamanho, é centrado na casa dele);
        // com Alt, livre. x/y = centro do token na tela.
        const fx = onMap.x - 0.5, fy = onMap.y - 0.5;
        const tx = e.altKey ? fx : Math.floor(onMap.x), ty = e.altKey ? fy : Math.floor(onMap.y);
        setDragView(v => v && { ...v, overMap: true, x: e.clientX + (tx - fx) * onMap.cellPx, y: e.clientY + (ty - fy) * onMap.cellPx, cellPx: onMap.cellPx });
        return;
      }
      if (d.overMap) { d.overMap = false; setDragView(v => v && { ...v, overMap: false }); }
      const top = e.clientY - d.grabDY;
      const list = listEls.current.get(d.group);
      if (list) {
        const listTop = list.getBoundingClientRect().top;
        const idx = Math.max(0, Math.min(d.ids.length - 1, Math.round((top - listTop) / d.slotH)));
        if (idx !== d.index) {
          const ids = d.ids.filter(x => x !== d.id);
          ids.splice(idx, 0, d.id);
          d.ids = ids;
          d.index = idx;
          setPreview(ids);
        }
      }
      const sc = scrollRef.current;
      if (sc) {
        const r = sc.getBoundingClientRect();
        if (e.clientY < r.top + 40) sc.scrollBy(0, -10);
        else if (e.clientY > r.bottom - 40) sc.scrollBy(0, 10);
      }
      setDragView(v => v && { ...v, top });
    };
    const up = () => finish(false);
    const cancel = () => finish(true);
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && dragInfo.current) finish(true); };
    // Toque: com o card já pego, o dedo não rola a lista.
    const touchMove = (e: TouchEvent) => { if (dragInfo.current) e.preventDefault(); };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('touchmove', touchMove, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('touchmove', touchMove);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', key);
    };
  }, [orderKey]);
  const noticeTimer = useRef<number | undefined>(undefined);

  /**
   * Chat: lembra a última mensagem que a pessoa leu (guardada no navegador, por mesa). Ao abrir,
   * volta para ela; o que chegou depois fica abaixo de uma linha "Novas mensagens", e conta como
   * lido conforme a pessoa rola até lá. Sessões de horas não voltam para o começo.
   */
  const logListRef = useRef<HTMLDivElement>(null);
  /** Estava no fim da conversa: mensagem nova que chegar com o chat aberto já aparece. */
  const stickToBottom = useRef(true);
  const [lastReadId, setLastReadId] = useState<string | null>(() => {
    try { return localStorage.getItem(chatReadKey); } catch { return null; }
  });
  // Primeira vez nesta mesa: o que já estava lá conta como lido.
  useEffect(() => {
    if (lastReadId === null && logs.length) markRead(logs[logs.length - 1].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const lastReadIdx = lastReadId ? logs.findIndex(l => l.id === lastReadId) : logs.length - 1;
  // Se a lida saiu do histórico (só guarda as últimas), considera tudo lido.
  const unread = lastReadIdx < 0 ? 0 : logs.length - 1 - lastReadIdx;
  /** Primeira mensagem nova no momento em que o chat foi aberto (onde vai a linha). */
  const [dividerId, setDividerId] = useState<string | null>(null);

  function markRead(id: string) {
    setLastReadId(prev => {
      const prevIdx = prev ? logs.findIndex(l => l.id === prev) : -1;
      const idx = logs.findIndex(l => l.id === id);
      if (idx < 0 || (prevIdx >= 0 && idx <= prevIdx)) return prev; // só avança
      try { localStorage.setItem(chatReadKey, id); } catch { /* sem espaço: tudo bem */ }
      return id;
    });
  }

  /** Marca como lida a última mensagem que aparece inteira na tela. */
  const updateRead = () => {
    const el = logListRef.current;
    if (!el) return;
    const bottom = el.scrollTop + el.clientHeight + 2;
    const items = el.querySelectorAll<HTMLElement>('[data-log-idx]');
    for (let i = items.length - 1; i >= 0; i--) {
      if (items[i].offsetTop + items[i].offsetHeight <= bottom) {
        const log = logs[Number(items[i].dataset.logIdx)];
        if (log) markRead(log.id);
        break;
      }
    }
  };
  const toBottom = () => { const el = logListRef.current; if (el) el.scrollTop = el.scrollHeight; stickToBottom.current = true; };
  /** Botão "novas mensagens": desce rolando devagar (não teleporta), lendo pelo caminho. */
  const scrollAnim = useRef(0);
  const glideToBottom = () => {
    const el = logListRef.current;
    if (!el) return;
    cancelAnimationFrame(scrollAnim.current);
    const from = el.scrollTop, to = el.scrollHeight - el.clientHeight, dist = to - from;
    if (dist <= 0) return;
    const dur = Math.min(1400, Math.max(450, dist * 0.9));
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / dur);
      const eased = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      el.scrollTop = from + dist * eased;
      if (k < 1) scrollAnim.current = requestAnimationFrame(step);
      else stickToBottom.current = true;
    };
    scrollAnim.current = requestAnimationFrame(step);
  };
  useEffect(() => () => cancelAnimationFrame(scrollAnim.current), []);

  const openChat = () => {
    if (chatShown) { pickTab('chat'); return; } // na gaveta aberta: fecha
    setDividerId(unread > 0 ? logs[lastReadIdx + 1]?.id ?? null : null);
    pickTab('chat');
  };

  // Ao abrir: posiciona na última lida (com a linha de novas logo abaixo) ou no fim.
  useLayoutEffect(() => {
    if (!chatShown) return;
    const el = logListRef.current;
    if (!el) return;
    const target = lastReadId ? el.querySelector<HTMLElement>(`[data-log-id="${CSS.escape(lastReadId)}"]`) : null;
    if (unread > 0 && target) {
      el.scrollTop = target.offsetTop + target.offsetHeight - el.clientHeight + 72; // a linha de novas fica visível, acima do botão
      stickToBottom.current = false;
    } else toBottom();
    updateRead();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatShown]);

  // Mensagem nova com o chat aberto: se a pessoa estava no fim, acompanha (e já conta como lida).
  useLayoutEffect(() => {
    if (!chatShown) return;
    if (stickToBottom.current) toBottom();
    updateRead();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [logs.length]);

  const handleSend = () => {
    if (inputText.trim()) {
      stickToBottom.current = true; // quem escreve quer ver a própria mensagem
      onSendMessage(inputText);
      setInputText('');
    }
  };

  const handleImportFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImportCharacter(file);
      e.target.value = '';
    }
  };

  /** Toque: "Tirar da mesa" no menu "⋯" pede a confirmação no próprio card (botão "CERTEZA?"). */
  // "Certeza?" some ao clicar em qualquer outro lugar.
  useEffect(() => {
    if (!deleteConfirmId) return;
    const down = (e: PointerEvent) => { if (!(e.target as HTMLElement | null)?.closest?.('[data-confirm-delete], [role=menu]')) setDeleteConfirmId(null); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setDeleteConfirmId(null); };
    document.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', down, true); window.removeEventListener('keydown', key); };
  }, [deleteConfirmId]);
  const handleDeleteRequest = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setDeleteConfirmId(prev => (prev === id ? null : id));
  };

  const showNotice = (text: string) => {
    setNotice(text);
    window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(''), 3500);
  };

  const saveToLibrary = (char: Character) => {
    onSaveToLibrary(char.id)
      .then(() => showNotice(`Cópia de ${char.name} salva em Personagens.`))
      .catch(err => showNotice(err instanceof Error ? err.message : 'Não foi possível salvar.'));
  };

  const rank = (id: string) => { const i = order.indexOf(id); return i === -1 ? Number.MAX_SAFE_INTEGER : i; };
  const sorted = (list: Character[]) => list.map((c, i) => ({ c, i })).sort((a, b) => (rank(a.c.id) - rank(b.c.id)) || (a.i - b.i)).map(x => x.c);

  allIdsRef.current = sorted(characters).map(c => c.id);
  const inPreview = (groupKey: string, list: Character[]) => {
    if (!preview || dragView?.group !== groupKey) return list;
    const byId = new Map(list.map(c => [c.id, c]));
    return preview.map(id => byId.get(id)).filter((c): c is Character => !!c);
  };

  const safeParseInt = (val: string) => { const n = parseInt(val); return isNaN(n) ? 0 : n; };
  const safeParseFloat = (val: string) => { const n = parseFloat(val); return isNaN(n) ? 0 : n; };

  if (collapsed) return null;

  /** Token de jogador sem foto: fundo na cor do dono nesta mesa (a mesma do mapa e do ping). */
  const ownerColor = (char: Character) => {
    const m = char.ownerId ? members.find(mm => mm.id === char.ownerId) : undefined;
    return m && m.role === 'PLAYER' && m.color ? memberColor(m) : char.color;
  };
  const cardFace = (char: Character) => {
    const isOnBoard = char.isOnBoard !== false;
    const isMine = !isGM && char.ownerId === userId;
    return (
      <>
        {/* Token seu: um selo de pessoa no canto do anel (fica à vista com qualquer tamanho de nome). */}
        <div className="relative shrink-0" title={isMine ? 'Seu token' : undefined}>
          <div className="anel-ouro w-10 h-10 rounded-full p-[3px]"><Avatar character={{ ...char, color: ownerColor(char) }} className="w-full h-full rounded-full" /></div>
          {isMine && <span className="absolute -bottom-0.5 -right-0.5 w-[17px] h-[17px] rounded-full bg-fantasy-accent text-fantasy-900 border-2 border-[#1a1714] flex items-center justify-center" aria-label="Seu token"><UserRound size={10} strokeWidth={2.75} /></span>}
        </div>
        <div className="min-w-0">
          <div className="text-gray-200 group-hover:text-white truncate text-[16px] phone:text-[14.5px]"><Nome texto={char.name || 'Sem nome'} /></div>
          <div className="text-[13px] phone:text-[12px] italic text-gray-500 truncate">{char.classLevel || '—'}{char.ownerId && !isMine && <span className="text-gray-500"> · {ownerName(char) ?? 'saiu da mesa'}</span>}{isGM && !char.ownerId && char.hidden && <span className="text-fantasy-danger"> · oculto</span>}{isGM && !char.ownerId && !char.hidden && <span className="text-emerald-400/80"> · visível (NPC)</span>}</div>
        </div>
      </>
    );
  };
  const draggedChar = dragView ? characters.find(c => c.id === dragView.id) : undefined;

  // Party: todo mundo vê os personagens dos jogadores. Dos tokens do mestre, o jogador só vê os
  // que não estão ocultos (NPCs amigáveis) e estão no mapa; os ocultos (inimigos) ficam só com o mestre.
  // Ficha: o jogador só abre (e exporta) as próprias; o mestre abre todas.
  const ownerName = (c: Character) => { const o = members.find(m => m.id === c.ownerId); return o ? memberName(o) : undefined; };
  const canOpen = (c: Character) => isGM || c.ownerId === userId;
  const gmTokens = characters.filter(c => !c.ownerId && (isGM || (!c.hidden && c.isOnBoard !== false)));
  const activeGmFilter = GM_FILTERS.find(f => f.key === gmFilter) ?? GM_FILTERS[0];
  const partyGroups: { key: string; title: string; items: Character[]; empty: string }[] = [
    {
      key: 'players', title: 'Jogadores', items: sorted(characters.filter(c => c.ownerId)),
      empty: isGM ? 'Nenhuma ficha de jogador ainda. Abra uma ficha e escolha o dono em "Configurações do token".' : 'O mestre ainda não entregou fichas aos jogadores.',
    },
    {
      key: 'gm', title: 'Tokens do mestre',
      items: sorted(gmTokens.filter(isGM ? activeGmFilter.test : () => true)),
      empty: !isGM ? 'Nenhum token do mestre à vista.' : gmTokens.length === 0 ? 'Nenhum token seu ainda.' : 'Nenhum token neste filtro.',
    },
  ];

  // Gaveta do celular: sem as cantoneiras (fechada ela tem só 46px e elas encavalavam).
  return (
    <div data-bancada className={`group/bancada madeira cantos relative flex flex-col h-full shadow-2xl w-full text-fantasy-accent ${drawer ? '' : 'border-l border-fantasy-600'}`}>
      {/* Token do mapa arrastado até aqui: soltar guarda na bancada. */}
      <div className="pointer-events-none absolute inset-0 z-[70] hidden group-data-[drop-over]/bancada:flex animate-fade-quick items-center justify-center bg-black/60 ring-2 ring-inset ring-fantasy-accent">
        <span className="font-ui text-[15px] phone:text-[13.5px] text-fantasy-accent px-3 py-1.5 rounded-sm bg-[#1a1714] border border-fantasy-600">Soltar para guardar na bancada</span>
      </div>
      {dragView?.overMap && draggedChar && createPortal(
        // O token do tamanho que ele tem no mapa, com o centro exatamente no ponteiro.
        <div className="anel-ouro fixed z-[300] pointer-events-none rounded-full animate-token-in" style={(() => { const px = Math.max(24, (dragView.cellPx ?? 56) * Math.max(1, Math.round(draggedChar.size || 1))); return { width: px, height: px, padding: Math.max(3, Math.min(9, px * 0.06)), left: (dragView.x ?? 0) - px / 2, top: (dragView.y ?? 0) - px / 2 }; })()}>
          <Avatar character={{ ...draggedChar, color: ownerColor(draggedChar) }} className="w-full h-full rounded-full" />
        </div>,
        document.body,
      )}
      {dragView && !dragView.overMap && draggedChar && createPortal(
        <div
          className="fixed z-[300] pointer-events-none flex items-center gap-4 p-3 rounded-lg border border-fantasy-500 bg-fantasy-700 text-fantasy-accent"
          style={{
            top: dragView.top, left: dragView.left, width: dragView.width, height: dragView.height,
            transform: dragView.dropping ? 'scale(1)' : 'scale(1.03)',
            boxShadow: dragView.dropping ? '0 4px 10px rgba(0,0,0,0.5)' : '0 22px 40px -8px rgba(0,0,0,0.9)',
            transition: dragView.dropping ? 'top 160ms cubic-bezier(0.2,0.8,0.2,1), transform 160ms, box-shadow 160ms' : 'transform 120ms, box-shadow 120ms',
          }}
        >
          {cardFace(draggedChar)}
        </div>,
        document.body,
      )}

      <div className="flex border-b border-fantasy-600 px-3 pt-1">
        <button onClick={() => pickTab('char')} role="tab" className={`flex-1 py-2.5 text-[15px] phone:text-[13.5px] -mb-px transition-colors ${activeTab === 'char' && !peek ? 'text-gray-100 border-b-2 border-fantasy-accent' : 'text-gray-500 hover:text-gray-300'}`}>
          <div className="flex items-center justify-center gap-2"><Users size={14} /> Tokens</div>
        </button>
        <button onClick={openChat} role="tab" className={`flex-1 py-2.5 text-[15px] phone:text-[13.5px] -mb-px transition-colors relative ${chatShown ? 'text-gray-100 border-b-2 border-fantasy-accent' : 'text-gray-500 hover:text-gray-300'}`}>
          <div className="flex items-center justify-center gap-2">
            <MessageSquare size={14} />
            Chat
            {unread > 0 && !chatShown && (
              <span className="num min-w-[16px] h-4 px-1 rounded-full bg-fantasy-accent text-fantasy-900 text-[12.5px] phone:text-[11.5px] leading-4 font-medium">{unread > 99 ? '99+' : unread}</span>
            )}
          </div>
        </button>
        {isGM && <button onClick={() => pickTab('dm')} role="tab" className={`flex-1 py-2.5 text-[15px] phone:text-[13.5px] -mb-px transition-colors ${activeTab === 'dm' && !peek ? 'text-gray-100 border-b-2 border-[#a5483a]' : 'text-gray-500 hover:text-gray-300'}`}>
          <div className="flex items-center justify-center gap-2"><Settings size={14} /> Mestre</div>
        </button>}
      </div>

      {/* A rolagem termina acima da cantoneira de baixo (26px: 4 de folga + 22 do desenho), para o texto
          não passar por cima dela. No chat não: lá o campo de digitar já fica embaixo. */}
      <div ref={scrollRef} className={`flex-1 overflow-y-auto p-4 ${activeTab !== 'chat' ? (drawer ? 'mb-[calc(1.75rem+env(safe-area-inset-bottom))]' : 'mb-7') : ''} ${peek ? 'hidden' : ''}`}>

        {activeTab === 'char' && (
          <div className="space-y-3 animate-fade-in flex flex-col min-h-full">
            <div className={`flex justify-between items-center shrink-0 ${coarse ? 'mb-1' : 'mb-4'}`}>
              <div className="flex items-center gap-2">
                <h2 className="text-[17px] phone:text-[15px] text-fantasy-accent">Tokens da mesa</h2>
              </div>
              {onBringCharacter && (
                <div className="relative">
                  <input type="file" accept=".json" ref={importInputRef} onChange={handleImportFileSelect} className="hidden" />
                  <button onClick={() => setBringMenu(o => !o)} aria-expanded={bringMenu} className={`text-xs phone:text-[12.5px] flex items-center gap-1 ${bringMenu ? 'text-white' : 'text-fantasy-accent hover:text-white'}`}>
                    <Plus size={12} /> Trazer personagem
                  </button>
                  {bringMenu && (
                    <PopMenu
                      onClose={() => setBringMenu(false)}
                      items={[
                        { label: 'Dos meus personagens', hint: 'A mesma ficha que está no hub', icon: <Library size={14} />, onClick: onBringCharacter },
                        { label: 'De um arquivo (JSON)', hint: 'Também fica salva em Personagens', icon: <FileUp size={14} />, onClick: () => importInputRef.current?.click() },
                        ...(onNewOwnToken ? [{ label: 'Token novo', hint: 'Ficha em branco só nesta mesa: um pet, uma invocação', icon: <Plus size={14} />, onClick: onNewOwnToken }] : []),
                      ]}
                    />
                  )}
                </div>
              )}
              {isGM && <div className="flex gap-2">
                 <input type="file" accept=".json" ref={importInputRef} onChange={handleImportFileSelect} className="hidden" />
                 <div className="relative">
                   <button onClick={() => setImportMenu(o => !o)} aria-expanded={importMenu} className={`text-xs phone:text-[12.5px] flex items-center gap-1 ${importMenu ? 'text-white' : 'text-gray-400 hover:text-white'}`} title="Importar uma ficha"><Upload size={12} /> Importar</button>
                   {importMenu && (
                     <PopMenu
                       onClose={() => setImportMenu(false)}
                       items={[
                         { label: 'Dos meus personagens', hint: 'A mesma ficha do hub; entra oculta, na bancada', icon: <Library size={14} />, onClick: onImportFromLibrary },
                         { label: 'De um arquivo (JSON)', hint: 'Uma ficha baixada antes', icon: <FileUp size={14} />, onClick: () => importInputRef.current?.click() },
                       ]}
                     />
                   )}
                 </div>
                 <button onClick={() => onAddCharacter()} className="text-xs phone:text-[12.5px] text-fantasy-accent hover:text-white flex items-center gap-1"><Plus size={12} /> Novo</button>
              </div>}
            </div>

            {notice && <p className="-mt-2 text-[13.5px] phone:text-[12.5px] text-fantasy-accent animate-fade-in">{notice}</p>}
            <div className="flex-1 space-y-3">
              {partyGroups.map(group => { const groupItems = inPreview(group.key, group.items); return (
              <div key={group.key} className="space-y-3">
                {isGM && group.key === 'gm' && gmTokens.length > 0 ? (
                  <GmFilterHeader title={group.title} tokens={gmTokens} value={gmFilter} onChange={setGmFilter} />
                ) : (
                  <h3 className="pt-2 text-[15px] phone:text-[13.5px] text-gray-400 border-b border-fantasy-700/60 pb-1">{group.title}</h3>
                )}
                {group.items.length === 0 && <p className="text-[14px] phone:text-[13px] italic text-gray-600 leading-snug">{group.empty}</p>}
                <div className={`relative ${coarse ? 'space-y-2' : 'space-y-3'}`} ref={el => { if (el) listEls.current.set(group.key, el); else listEls.current.delete(group.key); }}>
              {groupItems.map(char => {
                const isDragged = dragView?.id === char.id;
                const isConfirming = deleteConfirmId === char.id;
                const isOnBoard = char.isOnBoard !== false;
                const openable = canOpen(char);
                const isMine = !isGM && char.ownerId === userId;
                // Os botões do card aparecem por cima, à direita: o texto abre espaço para eles
                // (e corta com "…") em vez de ficar escondido embaixo.
                // Colocar no mapa: o mestre em qualquer token, o jogador nos dele.
                const canPlaceIt = !isOnBoard && (isGM || char.ownerId === userId) && !!(onPlaceAtView || onUpdateCharacter);
                const placeIt = () => (onPlaceAtView ? onPlaceAtView(char.id) : onUpdateCharacter?.(char.id, { isOnBoard: true }));
                const actions = (canPlaceIt ? 1 : 0) + (openable ? 1 : 0) + (isGM || char.ownerId === userId ? 1 : 0);
                const reserve = actions * 34 + 8;
                const keepReserved = saveMenuId === char.id;

                return (
                  <div
                    key={char.id}
                    ref={el => { if (el) itemEls.current.set(char.id, el); else itemEls.current.delete(char.id); }}
                    className="relative group select-none [-webkit-touch-callout:none]"
                    onMouseEnter={() => { if (!dragInfo.current) onHoverCharacter?.(char.id); }}
                    onMouseLeave={() => onHoverCharacter?.(null)}
                    onPointerDown={e => {
                      if (e.button !== 0 || (e.target as HTMLElement).closest('[data-no-drag]')) return;
                      const p: NonNullable<typeof pending.current> = { id: char.id, group: group.key, ids: group.items.map(c => c.id), x: e.clientX, y: e.clientY, el: e.currentTarget, touch: e.pointerType === 'touch' };
                      pending.current = p;
                      if (p.touch) window.setTimeout(() => {
                        if (pending.current !== p) return;
                        p.armed = true;
                        navigator.vibrate?.(12);
                        beginDragRef.current(p);
                      }, TOUCH_HOLD_MS);
                    }}
                    onContextMenu={e => { if (coarse) e.preventDefault(); }}
                    // A foto do card não pode virar "arrastar imagem" do navegador: o card inteiro arrasta o token.
                    onDragStart={e => e.preventDefault()}
                    onClickCapture={e => { if (suppressClick.current) { e.stopPropagation(); e.preventDefault(); } }}
                  >
                    {isDragged && <div className="absolute inset-0 rounded-sm border border-dashed border-fantasy-600/70 bg-black/20" />}
                    <div className={isDragged ? 'invisible' : ''}>
                    <button
                      onClick={() => openable && onSelectCharacter(char.id)}
                      aria-disabled={!openable}
                      title={openable ? undefined : 'Só o dono abre esta ficha'}
                      style={{ '--acts': `${reserve}px` } as React.CSSProperties}
                      className={`font-sans w-full flex items-center rounded-sm border transition-all text-left shadow-md ${coarse ? 'gap-3 p-2.5 pr-12' : `gap-4 p-3 ${keepReserved ? 'pr-[var(--acts)]' : 'group-hover:pr-[var(--acts)]'}`} ${!openable ? 'bg-black/10 border-fantasy-700/60 cursor-default' : isOnBoard ? 'bg-black/20 border-fantasy-700 hover:border-fantasy-accent/70 hover:bg-black/30 hover:shadow-lg' : `bg-black/30 border-fantasy-800 opacity-60 grayscale ${coarse ? '' : 'hover:grayscale-0 hover:opacity-100 hover:border-fantasy-600'}`} ${isMine ? 'ring-1 ring-fantasy-accent/40' : ''}`}
                    >
                      {cardFace(char)}
                    </button>
{coarse ? (
                    <div data-no-drag className="absolute right-1.5 top-1/2 -translate-y-1/2 z-20">
                      <button type="button" onClick={(e) => { e.stopPropagation(); setActMenuId(prev => prev === char.id ? null : char.id); }} className={`w-9 h-9 flex items-center justify-center rounded-sm ${actMenuId === char.id ? 'text-white bg-white/5' : 'text-gray-500'}`} aria-label={`Opções de ${char.name || 'token'}`} aria-expanded={actMenuId === char.id}><MoreVertical size={18} /></button>
                      {actMenuId === char.id && (
                        <PopMenu
                          onClose={() => setActMenuId(null)}
                          items={[
                            ...(canPlaceIt ? [{ label: 'Colocar no mapa', icon: <MapPin size={14} />, onClick: placeIt }] : []),
                            ...(openable ? [
                              char.libraryId && (char.ownerId ? char.ownerId === userId : isGM)
                                ? { label: 'Já está em Personagens', icon: <BookmarkPlus size={14} />, disabled: true, onClick: () => {} }
                                : { label: 'Salvar cópia em Personagens', icon: <BookmarkPlus size={14} />, onClick: () => saveToLibrary(char) },
                              { label: 'Baixar arquivo (JSON)', icon: <FileDown size={14} />, onClick: () => onExportCharacter(char.id) },
                            ] : []),
                            ...(isGM || char.ownerId === userId ? [{ label: char.libraryId ? 'Tirar da mesa' : 'Apagar', hint: char.libraryId ? 'A ficha continua em Personagens' : undefined, icon: <Trash2 size={14} />, onClick: () => setDeleteConfirmId(char.id) }] : []),
                          ]}
                        />
                      )}
                    </div>
                    ) : (                    <div data-no-drag className="absolute right-3 top-1/2 -translate-y-1/2 flex gap-1 z-20">
                       {canPlaceIt && (
                         <button type="button" onClick={(e) => { e.stopPropagation(); placeIt(); }} className="p-2 text-green-500 hover:text-green-300 opacity-0 group-hover:opacity-100 transition-all bg-fantasy-900/50 rounded-full hover:bg-fantasy-800" title="Colocar no mapa"><MapPin size={14} /></button>
                       )}
                       {openable && (
                         <div className="relative">
                           <button type="button" onClick={(e) => { e.stopPropagation(); setSaveMenuId(prev => prev === char.id ? null : char.id); }} className={`p-2 transition-all ${saveMenuId === char.id ? 'text-white opacity-100' : 'text-gray-600 hover:text-white opacity-0 group-hover:opacity-100'}`} title="Baixar ficha"><Download size={14} /></button>
                           {saveMenuId === char.id && (
                             <PopMenu
                               onClose={() => setSaveMenuId(null)}
                               items={[
                                 char.libraryId && (char.ownerId ? char.ownerId === userId : isGM)
                                   ? { label: 'Já está em Personagens', hint: 'É a mesma ficha dos seus Personagens', icon: <BookmarkPlus size={14} />, disabled: true, onClick: () => {} }
                                   : { label: 'Salvar cópia em Personagens', hint: 'Cópia independente: editar no hub não muda a mesa', icon: <BookmarkPlus size={14} />, onClick: () => saveToLibrary(char) },
                                 { label: 'Baixar arquivo (JSON)', hint: 'Para guardar fora do Penumbra', icon: <FileDown size={14} />, onClick: () => onExportCharacter(char.id) },
                               ]}
                             />
                           )}
                         </div>
                       )}
                       {(isGM || char.ownerId === userId) && <button type="button" data-confirm-delete title={char.libraryId ? 'Tirar da mesa (a ficha continua na biblioteca)' : 'Apagar'} onClick={(e) => handleDeleteRequest(e, char.id)} className="p-2 transition-all duration-200 cursor-pointer rounded text-gray-600 hover:text-fantasy-danger opacity-0 group-hover:opacity-100"><Trash2 size={14} /></button>}
                    </div>)}
                    {/* Confirmação por cima do card (como em Personagens, no hub): tocar fora ou Esc cancela. */}
                    {isConfirming && (
                      <div
                        data-no-drag
                        data-confirm-delete
                        role="alertdialog"
                        aria-label={`${char.libraryId ? 'Tirar' : 'Apagar'} ${char.name || 'token'}?`}
                        onClick={e => { e.stopPropagation(); setDeleteConfirmId(null); }}
                        className="absolute inset-0 z-30 flex items-center justify-between gap-2 pl-3 pr-1.5 rounded-sm border border-fantasy-700 bg-[#0f0d0b]/95 animate-fade-quick"
                      >
                        <div className="min-w-0 leading-snug">
                          <span className="block text-[14px] phone:text-[13px] text-gray-200 truncate">{char.libraryId ? 'Tirar da mesa?' : `Apagar ${char.name || 'token'}?`}</span>
                          <span className="block text-[12.5px] phone:text-[11.5px] text-gray-500 truncate">{char.libraryId ? 'A ficha continua em Personagens.' : 'Não tem volta.'}</span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button type="button" onClick={e => { e.stopPropagation(); setDeleteConfirmId(null); }} className="h-8 px-2.5 rounded-sm text-[13.5px] phone:text-[12.5px] text-gray-400 hover:text-white">Cancelar</button>
                          <button type="button" autoFocus onClick={e => { e.stopPropagation(); setDeleteConfirmId(null); onDeleteCharacter(char.id); }} className="h-8 px-2.5 rounded-sm border border-[#8a3d30] text-[13.5px] phone:text-[12.5px] text-[#d08a78] hover:bg-fantasy-danger hover:text-white transition-colors">{char.libraryId ? 'Tirar' : 'Apagar'}</button>
                        </div>
                      </div>
                    )}
                    </div>
                  </div>
                );
              })}
                </div>
              </div>
              ); })}
            </div>
          </div>
        )}

        {activeTab === 'chat' && (
          <div className="flex flex-col h-full">
            <div className="relative flex-1 min-h-0">
            <div
              ref={logListRef}
              onScroll={e => { const el = e.currentTarget; stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; updateRead(); }}
              className="relative h-full space-y-3 overflow-y-auto pr-3 scroll-fino"
            >
              {logs.map((log, i) => (
                <React.Fragment key={log.id}>
                {log.id === dividerId && (
                  <div className="flex items-center gap-2 font-ui text-[12px] phone:text-[11.5px] text-fantasy-accent/80">
                    <span className="flex-1 h-px bg-fantasy-accent/30" /> Novas mensagens <span className="flex-1 h-px bg-fantasy-accent/30" />
                  </div>
                )}
                <div data-log-idx={i} data-log-id={log.id} className={`border-b border-fantasy-700/50 pb-2.5 ${log.gmOnly ? 'pl-2 border-l-2 border-l-[#8a3d30]/70' : ''}`}>
                  <div className="flex justify-between items-baseline mb-1"><span className="flex items-baseline gap-2 min-w-0"><Nome texto={log.sender} className="text-[15px] phone:text-[13.5px] text-fantasy-accent" />{log.gmOnly && <span className="font-ui text-[12px] phone:text-[11.5px] text-[#d08a78]" title="Rolagem oculta: os jogadores não veem">oculta · só você vê</span>}</span><span className="num text-[13.5px] phone:text-[12.5px] text-gray-600">{new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span></div>
                  {log.type === 'roll' ? <RollText text={log.text} /> : <p className={`text-[16px] phone:text-[14.5px] leading-snug whitespace-pre-wrap ${log.type === 'system' ? 'italic text-gray-500' : 'text-gray-200'}`}>{log.text}</p>}
                </div>
                </React.Fragment>
              ))}
            </div>
            {unread > 0 && (
              <button
                type="button"
                onClick={glideToBottom}
                className="absolute bottom-2 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-fantasy-700 border border-fantasy-600 text-[13.5px] phone:text-[12.5px] font-bold text-gray-200 hover:text-white shadow-lg"
              >
                ↓ {unread} {unread === 1 ? 'nova mensagem' : 'novas mensagens'}
              </button>
            )}
            </div>
            <NicknameLine myName={myName} options={speakOptions} onRename={onRename} extra={onPickColor && <ColorDot members={members} userId={userId} onPick={onPickColor} />} />
            <div className="mt-1.5 flex gap-2">
               <input type="text" value={inputText} onChange={(e) => setInputText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && handleSend()} placeholder="Fale algo…" className="font-sans flex-1 bg-black/30 border border-fantasy-600 rounded-sm px-3 py-2 text-[16px] phone:text-[14.5px] text-gray-100 placeholder:text-gray-600 placeholder:italic focus:outline-none focus:border-fantasy-accent" />
               <button onClick={handleSend} className="px-3 bg-fantasy-accent text-fantasy-900 rounded-sm hover:bg-fantasy-accentHover" aria-label="Enviar"><Send size={17} /></button>
            </div>
          </div>
        )}

        {activeTab === 'dm' && isGM && (
          <div className="space-y-6 animate-fade-in pb-10">
             <div className="bg-black/20 p-4 rounded-sm border border-fantasy-700">
                <h3 className="text-[17px] phone:text-[15px] text-fantasy-accent mb-3 flex items-center gap-2"><MapPin size={14} /> Mapas</h3>
                <MapsPanel
                  maps={maps}
                  gridSize={gridSize}
                  onAddMap={onAddMap}
                  onUpdateMap={onUpdateMap}
                  onDeleteMap={onDeleteMap}
                  onReorderMap={onReorderMap}
                  onMoveWalls={onMoveWalls}
                  selectedMapId={selectedMapId}
                  onSelectMap={onSelectMap}
                />
             </div>
             <div className="bg-black/20 p-4 rounded-sm border border-fantasy-700">
                <h3 className="text-[17px] phone:text-[15px] text-fantasy-accent mb-3 flex items-center gap-2"><Upload size={14} /> Grade</h3>
                <div className="space-y-4">
                  <div><label className="block text-[14px] phone:text-[13px] text-gray-500 mb-1">Tamanho da casa: <span className="num">{gridSize}px</span></label><input type="range" min="20" max="200" step="5" value={gridSize} onChange={(e) => setGridSize(safeParseInt(e.target.value))} className="w-full h-2 bg-fantasy-900 rounded-lg accent-fantasy-accent" /></div>
                </div>
             </div>
             <div className="bg-black/20 p-4 rounded-sm border border-fantasy-700">
                <h3 className="text-[17px] phone:text-[15px] text-fantasy-accent mb-3 flex items-center gap-2"><Eye size={14} /> Visão</h3>
                <label className="flex items-start gap-3 cursor-pointer select-none">
                  <input type="checkbox" checked={showGMVision} onChange={(e) => onToggleGMVision(e.target.checked)} className="mt-1 w-4 h-4 accent-fantasy-accent cursor-pointer" />
                  <span className="text-[14px] phone:text-[13px] text-gray-300 leading-snug">
                    Mostrar a visão dos meus tokens
                    <span className="block text-[12.5px] phone:text-[11.5px] text-gray-500">Só para você. Os jogadores continuam vendo só a deles.</span>
                  </span>
                </label>
                {/* Dia/noite saiu da coluna de ferramentas: o mestre muda poucas vezes por sessão. */}
                {visionEnabled && onSetNightMode && (
                  <div className="mt-4">
                    <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Hora do dia">
                      {([[false, 'Dia', Sun], [true, 'Noite', Moon]] as const).map(([night, label, Icon]) => (
                        <button key={label} type="button" role="radio" aria-checked={!!nightMode === night} onClick={() => onSetNightMode(night)}
                          className={`h-9 inline-flex items-center justify-center gap-2 rounded-sm border text-[14px] phone:text-[13px] transition-colors ${!!nightMode === night ? 'border-fantasy-accent text-fantasy-accent bg-fantasy-accent/10' : 'border-fantasy-700 text-gray-400 hover:text-gray-200'}`}>
                          <Icon size={14} /> {label}
                        </button>
                      ))}
                    </div>
                    <p className="mt-1.5 text-[12.5px] phone:text-[11.5px] text-gray-500 leading-snug">{nightMode ? 'Noite: cada um vê até o alcance da própria visão.' : 'Dia: a visão vai longe, mas as paredes ainda bloqueiam.'}</p>
                  </div>
                )}
             </div>
          </div>
        )}

      </div>
    </div>
  );
}

/**
 * "Falando como …" acima do campo do chat. Clicar abre a lista: o nome da conta e os dos tokens que
 * a pessoa controla (nada de nome livre, para ninguém se passar por outro no chat).
 */
function NicknameLine({ myName, options, onRename, extra }: { myName: string; options: string[]; onRename: (nickname: string | null) => Promise<void>; extra?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const account = options[0];

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!boxRef.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);

  const pick = async (name: string) => {
    setOpen(false);
    if (name === myName) return;
    setBusy(true); setError('');
    try {
      await onRename(name === account ? null : name);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível trocar o nome.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div ref={boxRef} className="relative mt-4 pt-2 border-t border-fantasy-700">
      <div className="flex items-center justify-between gap-2">
      <button
        type="button"
        onClick={() => { setError(''); setOpen(o => !o); }}
        disabled={busy}
        className="group flex items-center gap-1.5 max-w-full text-left"
        title={options.length > 1 ? 'Escolher com que nome você fala' : 'Você fala com o nome da sua conta. Os tokens que você controla aparecem aqui.'}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className="text-[13px] phone:text-[12px] italic text-gray-500 shrink-0">Falando como</span>
        <span className="text-[15px] phone:text-[13.5px] text-fantasy-accent truncate"><Nome texto={myName} /></span>
        <ChevronDown size={13} className={`shrink-0 text-gray-600 group-hover:text-fantasy-accent transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {extra}
      </div>
      {open && (
        <ul role="listbox" aria-label="Falando como" className="absolute bottom-full left-0 mb-1 w-full max-h-56 overflow-auto bg-fantasy-800 border border-fantasy-600 rounded-sm shadow-[0_10px_30px_rgba(0,0,0,0.6)] py-1 z-20">
          {options.map((name, i) => (
            <li key={name}>
              <button
                type="button"
                role="option"
                aria-selected={name === myName}
                onClick={() => pick(name)}
                className={`w-full flex items-center gap-2 px-3 py-1.5 text-left hover:bg-black/30 ${name === myName ? 'text-fantasy-accent' : 'text-gray-200'}`}
              >
                <span className="font-nome text-[15px] phone:text-[13.5px] truncate flex-1">{name}</span>
                {i === 0 && <span className="text-[12px] phone:text-[11.5px] italic text-gray-500 shrink-0">sua conta</span>}
                {name === myName && <Check size={13} className="shrink-0" />}
              </button>
            </li>
          ))}
          {options.length === 1 && <li className="px-3 py-1.5 text-[12.5px] phone:text-[11.5px] italic text-gray-500">Os tokens que você controla aparecem aqui.</li>}
        </ul>
      )}
      {error && <p className="mt-1 text-[13px] phone:text-[12px] text-[#c0705e]">{error}</p>}
    </div>
  );
}

/**
 * Cor do jogador nesta mesa (ping e fundo do token sem foto). Bolinha ao lado do "Falando como":
 * clicar abre a paleta; cor de outra pessoa fica bloqueada.
 */
function ColorDot({ members, userId, onPick }: { members: TableMember[]; userId: string; onPick: (key: string) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const boxRef = useRef<HTMLDivElement>(null);
  const me = members.find(m => m.id === userId);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!boxRef.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);

  const pick = async (key: string) => {
    if (key === me?.color) { setOpen(false); return; }
    setBusy(true); setError('');
    try { await onPick(key); setOpen(false); }
    catch (err) { setError(err instanceof Error ? err.message : 'Não foi possível trocar a cor.'); }
    finally { setBusy(false); }
  };

  return (
    <div ref={boxRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => { setError(''); setOpen(o => !o); }}
        className="flex items-center gap-1.5 text-[13px] phone:text-[12px] italic text-gray-500 hover:text-gray-300"
        title="Sua cor nesta mesa: aparece no seu ping e no fundo do seu token sem foto"
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        sua cor
        <span className="w-3.5 h-3.5 rounded-full border border-black/50 shadow-[0_0_0_1px_rgba(255,255,255,0.15)]" style={{ background: memberColor(me) }} />
      </button>
      {open && (
        <div role="dialog" aria-label="Escolher sua cor" className="absolute bottom-full right-0 mb-1 w-56 bg-fantasy-800 border border-fantasy-600 rounded-sm shadow-[0_10px_30px_rgba(0,0,0,0.6)] p-2.5 z-20">
          <p className="text-[12.5px] phone:text-[11.5px] italic text-gray-500 mb-2">Sua cor nesta mesa</p>
          <div className="grid grid-cols-6 gap-1.5">
            {PLAYER_COLORS.map(c => {
              const owner = members.find(m => m.color === c.key && m.id !== userId);
              const mine = me?.color === c.key;
              return (
                <button
                  key={c.key}
                  type="button"
                  disabled={!!owner || busy}
                  onClick={() => pick(c.key)}
                  title={owner ? `${c.name}: já é de ${memberName(owner)}` : mine ? `${c.name}: a sua` : c.name}
                  aria-label={owner ? `${c.name}, já é de ${memberName(owner)}` : c.name}
                  aria-pressed={mine}
                  className={`relative w-7 h-7 rounded-full border border-black/50 transition-transform ${owner ? 'opacity-25 cursor-not-allowed' : 'hover:scale-110'} ${mine ? 'ring-2 ring-offset-2 ring-offset-fantasy-800 ring-[#e8dcc0]' : ''}`}
                  style={{ background: c.hex }}
                >
                  {owner && <X size={14} className="absolute inset-0 m-auto text-black/80" />}
                </button>
              );
            })}
          </div>
          {error && <p className="mt-2 text-[13px] phone:text-[12px] text-[#c0705e]">{error}</p>}
        </div>
      )}
    </div>
  );
}
