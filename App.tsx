
import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { ChevronRight, ChevronLeft, ChevronUp, ChevronDown, ArrowLeft } from 'lucide-react';
import { MapCanvas, PING_GAP_MS, PING_MS, type MapPing } from './components/MapCanvas';
import { GM_COLOR, diceColors, memberColor } from './lib/playerColors';
import { Toolbar } from './components/Toolbar';
import { Sidebar } from './components/Sidebar';
import { Dice3DLayer, Dice3DHandle } from './components/Dice3DLayer';
import type { DieRequest } from './lib/dice3d';
import { CharacterSheetWindow } from './components/CharacterSheetWindow';
import { Character, ToolMode, ChatMessage, Wall, MapShape, MapLayer, TableMarker } from './types';
import { TableState, primaryMap, normalizeTableState, MAX_LOGS, type Combat } from './lib/campaign';
import { applyCharOps, applyLogOps, applyOps, applyShapeOps, applyWallOps, diffState, lastSettings, lastValue, syncUrl, type Op, type ServerMessage } from './lib/sync';
import { ATTR_NAMES, attrValue, initiativeBonus, modOf, type SheetRoll } from './lib/rolls';
import { InitiativeTracker } from './components/InitiativeTracker';
import { markerKey, type ConditionTools } from './components/Conditions';
import { api, drawDice, getDevActAs, memberName, TableMember, type DiceGroup, type RollOptions } from './lib/api';
import { blankCharacter, copyName, freeCellNear, fromLibrary, sheetOf, touchesSheet } from './lib/characters';
import { anchorOf } from './lib/groups';
import { DEFAULT_SHAPE_COLOR } from './lib/shapeColors';
import { afterCutoff, useChatCutoff, welcomeText } from './lib/chatReset';
import { entryFor, entryIsEmpty, invertEntry, recordOps, restoreChars, restoreList, restoreMaps, type HistoryEntry } from './lib/history';
import { BringCharacterModal } from './components/BringCharacterModal';
import { uploadDataUrl } from './lib/images';
import { Scroll, scrollText } from './components/Scroll';
import { Nome } from './components/Nome';
import { clampSheet } from './lib/limits';
import { moveWalls, reorderMaps } from './lib/mapLayers';
import { playChat, playTurn } from './lib/sound';
import { parseRollCommand } from './lib/rollCommand';
import { useScreen } from './lib/useScreen';

/** Junta as mudanças de ~50 ms numa mensagem só para o servidor (arrastar token, digitar PV...). */
const SEND_DELAY_MS = 50;
/** Espera antes de tentar reconectar (cresce a cada falha seguida). */
const RECONNECT_MS = [500, 1000, 2000, 5000, 10000];

/** Conexão do tempo real: conectando (primeira vez), em dia ou caiu (tentando de novo). */
export type ConnStatus = 'connecting' | 'online' | 'offline';

interface AppProps {
  tableId: string;
  /** Conta de quem está com a mesa aberta (dono das áreas que desenhar). */
  userId: string;
  tableName: string;
  isGM: boolean;
  visionEnabled: boolean;
  members: TableMember[];
  /** Alguém trocou o nome nesta mesa (atualiza a lista de membros). */
  onNicknameChange?: (userId: string, nickname: string | null) => void;
  /** O servidor avisou que os membros mudaram (alguém entrou, saiu ou trocou o nome). */
  onMembersChanged?: () => void;
  initialState: TableState;
  onExit: () => void;
}

const NARRATOR = 'Narrador das Sombras';

export default function App({ tableId, userId, tableName, isGM, visionEnabled, members, onNicknameChange, onMembersChanged, initialState, onExit }: AppProps) {
  /** Nome de quem está jogando nesta mesa: aparece em toda mensagem e rolagem dele no chat. */
  const me = members.find(m => m.id === userId);
  const accountName = me?.displayName ?? (isGM ? 'Mestre' : 'Jogador');
  const renameMe = useCallback(async (nickname: string | null) => {
    // Sem asSelf: no modo de teste "ver como", troca o nome do jogador que está sendo visto.
    const r = await api<{ nickname: string | null }>(`/tables/${tableId}/nickname`, { method: 'PATCH', body: { nickname } });
    onNicknameChange?.(userId, r.nickname);
  }, [tableId, userId, onNicknameChange]);
  /** Jogador troca a própria cor nesta mesa (o servidor recusa cor de outra pessoa). */
  const pickColor = useCallback(async (color: string) => {
    await api(`/tables/${tableId}/color`, { method: 'PATCH', body: { color } });
    onMembersChanged?.();
  }, [tableId, onMembersChanged]);
  /** Cor de cada jogador (fundo dos tokens dele sem foto). */
  const ownerColors = useMemo(() => {
    const out: Record<string, string> = {};
    for (const m of members) if (m.role === 'PLAYER' && m.color) out[m.id] = memberColor(m);
    return out;
  }, [members]);
  const membersRef = useRef(members);
  membersRef.current = members;

  // --- Ping ---
  const [pings, setPings] = useState<MapPing[]>([]);
  /** O mestre deu Shift + ping: a câmera vai até o ponto (`n` muda a cada pedido). */
  const [cameraTo, setCameraTo] = useState<{ x: number; y: number; n: number } | null>(null);
  const showPing = useCallback((p: { x: number; y: number; userId: string; gm: boolean }) => {
    const m = membersRef.current.find(mm => mm.id === p.userId);
    const ping: MapPing = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      x: p.x, y: p.y, gm: p.gm,
      color: p.gm ? GM_COLOR : memberColor(m),
      name: m ? memberName(m) : '',
      at: performance.now(),
    };
    setPings(prev => [...prev.slice(-19), ping]);
    window.setTimeout(() => setPings(prev => prev.filter(q => q.id !== ping.id)), PING_MS + 200);
  }, []);
  /** Pings que eu mandei nos últimos 2 s (o servidor aceita 3, com 1 s entre um e outro; os a mais nem aparecem aqui). */
  const myPings = useRef<number[]>([]);
  /** Card da party sob o mouse: o token correspondente ganha destaque no mapa. */
  const [hoveredCharId, setHoveredCharId] = useState<string | null>(null);
  /** Lista dos personagens da conta: 'link' = jogador traz a própria ficha; 'copy' = mestre importa uma cópia como token dele. */
  const [bringMode, setBringMode] = useState<'link' | 'copy' | null>(null);
  const [characters, setCharacters] = useState<Character[]>(initialState.characters);
  /**
   * "Falando como": o nome da conta ou o de um token que a pessoa controla (jogador: os dele;
   * mestre: os tokens do mestre). O servidor confere o mesmo; apelido que não é mais de um token
   * (token renomeado ou removido) volta ao nome da conta.
   */
  const speakOptions = useMemo(() => {
    const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR');
    const seen = new Set([norm(accountName)]);
    const out = [accountName];
    for (const c of characters) {
      if (isGM ? c.ownerId : c.ownerId !== userId) continue;
      const n = (c.name || '').trim().replace(/\s+/g, ' ');
      if (n && !seen.has(norm(n))) { seen.add(norm(n)); out.push(n); }
    }
    return out;
  }, [characters, accountName, isGM, userId]);
  const nick = me ? memberName(me) : accountName;
  const myName = speakOptions.find(o => o.toLocaleLowerCase('pt-BR') === nick.trim().toLocaleLowerCase('pt-BR')) ?? accountName;
  const [walls, setWalls] = useState<Wall[]>(initialState.walls);
  const [shapes, setShapes] = useState<MapShape[]>(initialState.shapes);
  const [maps, setMaps] = useState<MapLayer[]>(initialState.maps);
  /** Mapa escolhido (lista na aba Mestre e ferramenta Mapas). */
  const [selectedMapId, setSelectedMapId] = useState<string | null>(null);
  const [gridSize, setGridSize] = useState<number>(initialState.map.gridSize);
  const [toolMode, setToolMode] = useState<ToolMode>(ToolMode.SELECT);
  const [shapeType, setShapeType] = useState<'circle' | 'rectangle'>('circle');
  const [shapeColor, setShapeColor] = useState<string>(DEFAULT_SHAPE_COLOR);
  const [nightMode, setNightMode] = useState<boolean>(initialState.fogEnabled);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  /** Celular em pé, deitado ou computador (muda o layout da mesa). */
  const screen = useScreen();
  const phone = screen !== 'desktop';
  /** Celular em pé: gaveta de baixo (Tokens/Chat/Mestre) aberta. */
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedCharId, setSelectedCharId] = useState<string | null>(null);
  const [logs, setLogs] = useState<ChatMessage[]>(initialState.logs);
  /** Quem volta depois de muito tempo fora vê o chat limpo (lib/chatReset.ts). */
  const chatCutoff = useChatCutoff(tableId, userId, logs);
  /** O que o chat mostra: depois do corte, com as boas-vindas do narrador no topo (só nesta tela). */
  const chatLogs = useMemo(() => {
    const shown = afterCutoff(logs, chatCutoff.cutoffId).filter(l => (isGM ? !l.playersOnly : !l.gmOnly));
    const w = chatCutoff.welcome;
    if (!w) return shown;
    const hello: ChatMessage = { id: `welcome-${w.at}`, sender: NARRATOR, text: welcomeText(w, myName), type: 'system', timestamp: w.at, local: true };
    return [hello, ...shown];
  }, [logs, chatCutoff, isGM, myName]);
  /** Combate: ordem de iniciativa, de quem é a vez e a rodada. */
  const [combat, setCombat] = useState<Combat>(initialState.combat);
  /** Marcadores criados pela mesa (Fúria, Bênção...), junto das condições. */
  const [markers, setMarkers] = useState<TableMarker[]>(initialState.markers);
  const [initiativeOpen, setInitiativeOpen] = useState(initialState.combat.order.length > 0);
  const canControlChar = useCallback((c: Character) => isGM || c.ownerId === userId, [isGM, userId]);
  const diceRef = useRef<Dice3DHandle>(null);
  /**
   * Mostra os dados caindo no tabuleiro (o resultado já foi sorteado). Várias rolagens podem cair
   * ao mesmo tempo. O "depois" (anunciar no log etc.) roda quando os dados param.
   */
  const throwDice = useCallback((dice: DieRequest[], after: () => void) => {
    // Meus dados, na minha cor (os outros veem a mesma cor: o servidor diz de quem é a rolagem).
    const mine = diceColors(membersRef.current.find(m => m.id === userId));
    const shown = diceRef.current ? diceRef.current.roll(dice, mine) : Promise.resolve();
    shown
      .catch(err => console.error('Falha nos dados 3D', err))
      .finally(after);
  }, [userId]);

  const applyState = useCallback((data: TableState) => {
    setMaps(data.maps);
    setGridSize(data.map.gridSize);
    setNightMode(data.fogEnabled);
    setCharacters(data.characters);
    setWalls(data.walls);
    setShapes(data.shapes);
    setLogs(data.logs);
    setCombat(data.combat);
    setMarkers(data.markers);
    setSelectedCharId(null);
  }, []);

  const buildState = useCallback((): TableState => ({
    map: { ...primaryMap(maps, gridSize), gridSize },
    maps,
    fogEnabled: nightMode,
    characters, walls, shapes, logs,
    combat,
    markers,
  }), [maps, gridSize, nightMode, characters, walls, shapes, logs, combat, markers]);

  // --- Mapas ---
  const updateMap = useCallback((id: string, updates: Partial<MapLayer>) => {
    setMaps(prev => prev.map(m => (m.id === id ? { ...m, ...updates } : m)));
  }, []);
  const addMap = useCallback((layer: MapLayer) => {
    setMaps(prev => [...prev, layer]);
    setSelectedMapId(layer.id);
  }, []);
  const deleteMap = useCallback((id: string) => {
    setMaps(prev => prev.filter(m => m.id !== id));
    setSelectedMapId(cur => (cur === id ? null : cur));
  }, []);
  /** Sobe (+1) ou desce (-1) o mapa na pilha (qual fica por cima quando se encostam). */
  const reorderMap = useCallback((id: string, dir: 1 | -1) => {
    setMaps(prev => reorderMaps(prev, id, dir));
  }, []);
  /** Sobe (+1) ou desce (-1) as paredes entre os mapas. */
  const moveWallsLayer = useCallback((dir: 1 | -1) => {
    setMaps(prev => moveWalls(prev, dir));
  }, []);


  /*
   * TEMPO REAL (lib/sync.ts): a mesa conversa com o servidor por WebSocket. A cada mudança na tela,
   * manda só a diferença para a `base` (a mesa como o servidor conhece); o que chega dos outros é
   * aplicado na base e na tela. O servidor confere o que cada um pode fazer e grava no banco.
   */
  const [conn, setConn] = useState<ConnStatus>('connecting');
  const latestState = useRef(buildState);
  latestState.current = buildState;
  const baseRef = useRef<TableState>(initialState);
  const wsRef = useRef<WebSocket | null>(null);
  const userIdRef = useRef(userId);
  userIdRef.current = userId;
  /** Ping meu: aparece na hora para mim e vai para os outros. `pull` (só mestre) leva a câmera de todos. */
  const sendPing = useCallback((x: number, y: number, pull: boolean) => {
    const now = Date.now();
    myPings.current = myPings.current.filter(t => now - t < 2_000);
    // Um ping por vez: clique duplo com Alt (ou cliques seguidos) não solta dois.
    if (myPings.current.length >= 3 || now - (myPings.current[myPings.current.length - 1] ?? 0) < PING_GAP_MS) return;
    myPings.current.push(now);
    showPing({ x, y, userId, gm: isGM });
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'ping', x, y, pull: isGM && pull }));
  }, [showPing, userId, isGM]);
  /** Já recebeu o estado do servidor nesta conexão (antes disso, não manda nada). */
  const joinedRef = useRef(false);
  const sendTimer = useRef<number | null>(null);
  /**
   * Chegou algo do servidor e a tela ainda não redesenhou: até redesenhar, `latestState` é a mesa
   * de antes, e comparar com ela desfaria o que acabou de chegar. Então espera o próximo desenho.
   */
  const staleRef = useRef(false);
  const onExitRef = useRef(onExit);
  onExitRef.current = onExit;
  const onMembersRef = useRef(onMembersChanged);
  onMembersRef.current = onMembersChanged;

  /*
   * Ctrl+Z / Ctrl+Y (lib/history.ts): o que este navegador manda vira histórico. Um clique ou
   * arraste inteiro é uma entrada só (o "gesto" conta a partir do botão do mouse apertado).
   */
  const undoRef = useRef<HistoryEntry[]>([]);
  const redoRef = useRef<HistoryEntry[]>([]);
  const gestureRef = useRef(0);
  const pointerDownRef = useRef(false);
  /**
   * O próximo envio é o próprio desfazer/refazer (não entra no histórico como mudança nova). Vale
   * até o envio sair de fato (não por tempo: sem conexão ou com a tela atrasada, o envio espera).
   */
  const restoringRef = useRef(false);
  /**
   * Campos que ficam fora do Ctrl+Z desde o último envio: id do token/área → campos. São os mexidos
   * DENTRO da ficha e o grupo desfeito por causa de mudança de outra pessoa.
   */
  const noHistoryRef = useRef<Map<string, Set<string>>>(new Map());
  const markNoHistory = useCallback((id: string, keys: string[]) => {
    const set = noHistoryRef.current.get(id) ?? new Set<string>();
    keys.forEach(k => set.add(k));
    noHistoryRef.current.set(id, set);
  }, []);
  const isGMRef = useRef(isGM);
  isGMRef.current = isGM;

  const flush = useCallback(() => {
    if (sendTimer.current !== null) window.clearTimeout(sendTimer.current);
    sendTimer.current = null;
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN || !joinedRef.current || staleRef.current) return;
    const cur = latestState.current();
    const ops = diffState(baseRef.current, cur);
    const restoring = restoringRef.current;
    restoringRef.current = false;
    if (ops.length && !restoring) {
      const stack = undoRef.current;
      const before = stack.length;
      const entry = entryFor(stack, gestureRef.current, pointerDownRef.current, Date.now());
      const skip = noHistoryRef.current;
      // Jogador só cria marcador (apagar é do mestre): desfazer a criação seria recusado pelo servidor.
      const tracked = isGMRef.current ? ops : ops.filter(o => o.t !== 'markers');
      const any = recordOps(entry, baseRef.current, tracked, (id, k) => !!skip.get(id)?.has(k));
      if (any) redoRef.current = [];
      else if (stack.length > before && entryIsEmpty(entry)) stack.pop();
    }
    noHistoryRef.current = new Map();
    baseRef.current = cur;
    if (ops.length) ws.send(JSON.stringify({ type: 'ops', ops }));
  }, []);

  // Redesenhou: a tela já tem o que chegou do servidor.
  useEffect(() => { staleRef.current = false; });
  // Mudou algo na mesa: manda daqui a pouco (junta o que mudar nesse meio-tempo).
  useEffect(() => {
    if (sendTimer.current === null) sendTimer.current = window.setTimeout(flush, SEND_DELAY_MS);
  }, [buildState, flush]);

  /** Mudanças de outra pessoa: entram na base e na tela. */
  const applyRemote = useCallback((ops: Op[]) => {
    const before = latestState.current();
    baseRef.current = applyOps(baseRef.current, ops, MAX_LOGS);
    staleRef.current = true;
    if (ops.some(o => o.t === 'char' || o.t === 'charDel')) setCharacters(prev => applyCharOps(prev, ops));
    if (ops.some(o => o.t === 'wall' || o.t === 'wallDel')) setWalls(prev => applyWallOps(prev, ops));
    if (ops.some(o => o.t === 'shape' || o.t === 'shapeDel')) setShapes(prev => applyShapeOps(prev, ops));
    if (ops.some(o => o.t === 'log')) {
      setLogs(prev => applyLogOps(prev, ops, MAX_LOGS));
      // Mensagem de outra pessoa no chat (as rolagens já têm o som dos dados).
      if (ops.some(o => o.t === 'log' && o.item.type === 'chat')) playChat();
    }
    const m = lastValue(ops, 'maps');
    if (m) setMaps(m);
    const mk = lastValue(ops, 'markers');
    if (mk) setMarkers(mk);
    const cb = lastValue(ops, 'combat');
    if (cb) {
      // O mestre começou o combate: a ordem de iniciativa abre para todo mundo.
      if (cb.active && !before.combat.active) setInitiativeOpen(true);
      // Chegou a vez de um personagem meu.
      if (cb.active && cb.currentTurnId && cb.currentTurnId !== before.combat.currentTurnId
        && before.characters.some(c => c.id === cb.currentTurnId && c.ownerId && c.ownerId === userIdRef.current)) playTurn();
      setCombat(cb);
    }
    const st = lastSettings(ops);
    if (st.fogEnabled !== undefined) setNightMode(st.fogEnabled);
    if (st.gridSize !== undefined) setGridSize(st.gridSize);
  }, []);

  /**
   * Estado inteiro vindo do servidor. Ao (re)conectar, o que este navegador mudou enquanto estava
   * sem conexão é reaplicado por cima e enviado. Se o servidor recusou algo, vale o dele.
   */
  const applyServerState = useCallback((raw: unknown, keepPending: boolean) => {
    const server = normalizeTableState(raw);
    if (!server) return;
    const pending = keepPending ? diffState(baseRef.current, latestState.current()) : [];
    baseRef.current = server;
    staleRef.current = true;
    const next = pending.length ? applyOps(server, pending, MAX_LOGS) : server;
    setMaps(next.maps);
    setGridSize(next.map.gridSize);
    setNightMode(next.fogEnabled);
    setCharacters(next.characters);
    setWalls(next.walls);
    setShapes(next.shapes);
    setLogs(next.logs);
    setCombat(next.combat);
    setMarkers(next.markers);
  }, []);

  useEffect(() => {
    let stopped = false;
    let retry = 0;
    let timer: number | undefined;
    const connect = () => {
      const ws = new WebSocket(syncUrl(tableId, getDevActAs()));
      wsRef.current = ws;
      joinedRef.current = false;
      ws.onmessage = (e) => {
        let msg: ServerMessage;
        try { msg = JSON.parse(String(e.data)); } catch { return; }
        if (msg.type === 'state') {
          if (msg.reason === 'reject') console.warn('O servidor recusou uma mudança; a mesa voltou ao estado dele.');
          applyServerState(msg.state, msg.reason === 'join');
          joinedRef.current = true;
          retry = 0;
          setConn('online'); // o envio do que estava pendente sai depois do redesenho
        } else if (msg.type === 'ops') {
          applyRemote(msg.ops);
        } else if (msg.type === 'members') {
          onMembersRef.current?.();
        } else if (msg.type === 'ping') {
          showPing(msg);
          if (msg.pull) setCameraTo({ x: msg.x, y: msg.y, n: Date.now() });
        } else if (msg.type === 'dice') {
          // Dados de outra pessoa caindo, junto com os que já estiverem na mesa.
          diceRef.current?.roll(msg.dice, diceColors(membersRef.current.find(m => m.id === msg.userId))).catch(() => {});
        }
      };
      ws.onclose = (e) => {
        if (wsRef.current === ws) { wsRef.current = null; joinedRef.current = false; }
        if (stopped) return;
        // 4403: tirado da mesa (ou mesa apagada). Não adianta reconectar.
        if (e.code === 4403) {
          stopped = true;
          window.alert(e.reason || 'Você não está mais nesta mesa.');
          onExitRef.current();
          return;
        }
        setConn('offline');
        timer = window.setTimeout(connect, RECONNECT_MS[Math.min(retry++, RECONNECT_MS.length - 1)]);
      };
    };
    connect();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      flush(); // o que estava esperando os 50 ms vai antes de fechar
      wsRef.current?.close(1000);
      wsRef.current = null;
    };
    // userId: no modo de teste "ver como", trocar de jogador reconecta como ele.
  }, [tableId, userId, flush, applyRemote, applyServerState]);

  // Trocou para a visão de jogador (modo de teste) com uma ferramenta só do mestre na mão: volta ao "selecionar".
  useEffect(() => { if (!isGM && (toolMode === ToolMode.WALL || toolMode === ToolMode.MAP)) setToolMode(ToolMode.SELECT); }, [isGM, toolMode]);

  // Sem conexão: avisa antes de fechar a aba (o que mudou ainda não chegou ao servidor).
  useEffect(() => {
    if (conn !== 'offline') return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [conn]);

  /** Rolagem oculta do mestre ligada: as rolagens dele só aparecem para ele. */
  const [secretRolls, setSecretRolls] = useState(false);
  /** Mestre: ver (ou não) o alcance de visão dos próprios tokens. Fica guardado neste navegador. */
  const [showGMVision, setShowGMVision] = useState(() => {
    try { return localStorage.getItem('penumbra:visao-mestre') !== '0'; } catch { return true; }
  });
  const toggleGMVision = useCallback((on: boolean) => {
    setShowGMVision(on);
    try { localStorage.setItem('penumbra:visao-mestre', on ? '1' : '0'); } catch { /* sem espaço: só não guarda */ }
  }, []);
  const secretRef = useRef(false);
  secretRef.current = isGM && secretRolls;

  // Mensagens do sistema falam pela voz do Narrador das Sombras.
  /** Aviso só para este navegador (não vai para a mesa): ex. "os dados não rolaram". */
  const addLocalLog = useCallback((text: string) => {
    setLogs(prev => [...prev, { id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, sender: NARRATOR, text, type: 'system', timestamp: Date.now(), local: true }]);
  }, []);

  const addLog = useCallback((text: string, type: ChatMessage['type'] = 'system', sender = NARRATOR, explicitId?: string) => {
    const id = explicitId || `log-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    const gmOnly = type === 'roll' && secretRef.current;
    setLogs(prev => {
       if (prev.some(msg => msg.id === id)) return prev;
       const msg: ChatMessage = { id, sender, text, type, timestamp: Date.now(), ...(gmOnly ? { gmOnly: true } : {}) };
       // Os jogadores só sabem que o mestre rolou algo nas sombras, nunca o quê.
       const hint: ChatMessage[] = gmOnly
         ? [{ id: `${id}-hint`, sender: NARRATOR, text: 'O mestre rola dados nas sombras…', type: 'system', timestamp: Date.now(), playersOnly: true }]
         : [];
       return [...prev, msg, ...hint];
    });
  }, []);

  /*
   * Fichas da biblioteca: o que muda na ficha (não no token) é salvo na biblioteca do dono,
   * por quem pode editar (o dono ou o mestre). Assim a ficha é a mesma dentro e fora da mesa.
   */
  const latestChars = useRef(characters);
  latestChars.current = characters;
  const shapesRef = useRef(shapes);
  shapesRef.current = shapes;
  const libraryTimers = useRef(new Map<string, number>());
  const saveLibrary = useCallback((libraryId: string) => {
    libraryTimers.current.delete(libraryId);
    const c = latestChars.current.find(x => x.libraryId === libraryId);
    if (!c) return;
    api(`/characters/${libraryId}`, { method: 'PUT', body: { data: sheetOf(c) } })
      .catch(err => console.error('Falha ao salvar a ficha', err));
  }, []);
  const scheduleLibrarySave = useCallback((charId: string) => {
    const c = latestChars.current.find(x => x.id === charId);
    if (!c?.libraryId) return;
    window.clearTimeout(libraryTimers.current.get(c.libraryId));
    libraryTimers.current.set(c.libraryId, window.setTimeout(() => saveLibrary(c.libraryId!), 700));
  }, [saveLibrary]);
  /**
   * Desfaz (ou refaz) a última entrada: só os itens que ela tocou voltam ao valor guardado, e só
   * os que ainda estão como este navegador deixou. Entrada em que nada mais dá para desfazer
   * (outros mexeram em tudo) é pulada.
   */
  const stepHistory = useCallback((dir: 'undo' | 'redo') => {
    // Sem conexão (ou com a tela ainda atrasada), o envio esperaria e a restauração viraria
    // mudança nova no histórico: não desfaz.
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN || !joinedRef.current) {
      addLocalLog('Sem conexão com a mesa: desfazer/refazer volta quando reconectar.');
      return;
    }
    if (staleRef.current) return;
    const from = dir === 'undo' ? undoRef.current : redoRef.current;
    const to = dir === 'undo' ? redoRef.current : undoRef.current;
    flush(); // o que ainda não foi enviado entra no histórico antes
    for (let e = from.pop(); e; e = from.pop()) {
      const inv = invertEntry(e, latestState.current());
      if (entryIsEmpty(inv)) continue;
      to.push(inv);
      restoringRef.current = true;
      const step = e;
      if (inv.chars.size) {
        setCharacters(prev => restoreChars(prev, step.chars));
        // Ficha da biblioteca com PV desfeito (botões do token) também volta lá.
        window.setTimeout(() => inv.chars.forEach((_, id) => scheduleLibrarySave(id)), 0);
      }
      if (inv.walls.size) setWalls(prev => restoreList(prev, step.walls));
      if (inv.shapes.size) setShapes(prev => restoreList(prev, step.shapes));
      if (inv.markers.size) setMarkers(prev => restoreList(prev, step.markers));
      if (inv.maps) setMaps(prev => restoreMaps(prev, step.maps));
      return;
    }
  }, [flush, scheduleLibrarySave, addLocalLog]);

  // "Ver como" (mestre testando como jogador) ou outra mesa: o histórico era de outra pessoa.
  useEffect(() => {
    undoRef.current = [];
    redoRef.current = [];
  }, [tableId, userId]);

  useEffect(() => {
    const down = () => { pointerDownRef.current = true; gestureRef.current++; };
    const up = () => { pointerDownRef.current = false; };
    const key = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k !== 'z' && k !== 'y') return;
      // Em campo de texto, o Ctrl+Z é o do próprio campo.
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      e.preventDefault();
      stepHistory(k === 'y' || e.shiftKey ? 'redo' : 'undo');
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('pointerdown', down, true); window.removeEventListener('pointerup', up, true); window.removeEventListener('keydown', key); };
  }, [stepHistory]);

  useEffect(() => () => {
    // Saindo da mesa com ficha esperando o timer: grava agora.
    libraryTimers.current.forEach((t, libId) => { window.clearTimeout(t); saveLibrary(libId); });
  }, [saveLibrary]);

  /** Marcadores da mesa: qualquer um cria (e já liga no token); só o mestre apaga, e some de todos os tokens. */
  const conditionTools = useMemo<ConditionTools>(() => ({
    markers,
    onCreateMarker: (m) => {
      const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      setMarkers(prev => [...prev, { ...m, id }]);
      return markerKey(id);
    },
    onDeleteMarker: isGM ? (id) => {
      const key = markerKey(id);
      setMarkers(prev => prev.filter(x => x.id !== id));
      setCharacters(prev => prev.map(c => (c.conditions?.includes(key) ? { ...c, conditions: c.conditions.filter(k => k !== key) } : c)));
    } : undefined,
  }), [markers, isGM]);

  const updateCharacter = useCallback((id: string, raw: Partial<Character>) => {
    const updates = clampSheet(raw); // tamanho, visão, CA, PV... dentro dos limites (lib/limits.ts)
    if (touchesSheet(updates)) scheduleLibrarySave(id);
    setCharacters(prev => prev.map(c => {
      if (c.id === id) {
        // Ficha entregue a um jogador deixa de ser token oculto do mestre.
        if (updates.ownerId) return { ...c, ...updates, hidden: false };
        return { ...c, ...updates };
      }
      return c;
    }));
  }, [scheduleLibrarySave]);

  /** Colocar no mapa pelo botão (definido mais abaixo, depende de placeOnMap). */
  const placeAtViewRef = useRef<(id: string) => void>(() => {});
  /** Guardar na bancada (definido mais abaixo, depende de updateShape). */
  const storeTokensRef = useRef<(ids: string[]) => void>(() => {});
  /** Mudança feita dentro da ficha: vale igual, mas fica fora do Ctrl+Z da mesa. */
  const updateFromSheet = useCallback((id: string, updates: Partial<Character>) => {
    // "Tirar do mapa" na ficha: a mesma regra de guardar na bancada (sai do grupo de quem fica).
    if (updates.isOnBoard === false && Object.keys(updates).length === 1) { storeTokensRef.current([id]); return; }
    // "Colocar no mapa" na ficha: no meio do que a pessoa está vendo (não onde o token estava antes).
    if (updates.isOnBoard === true && Object.keys(updates).length === 1) { placeAtViewRef.current(id); return; }
    markNoHistory(id, Object.keys(updates));
    updateCharacter(id, updates);
  }, [updateCharacter, markNoHistory]);


  const moveCharacter = useCallback((id: string, x: number, y: number) => {
    setCharacters(prev => prev.map(c => (c.id === id && (c.x !== x || c.y !== y)) ? { ...c, x, y } : c));
  }, []);

  const updateShape = useCallback((id: string, updates: Partial<MapShape>) => {
    setShapes(prev => prev.map(s => s.id === id ? { ...s, ...updates } : s));
  }, []);

  // Grupo que ficou com um item só (o resto foi apagado) deixa de ser grupo. Cada um desfaz nos
  // itens que pode mexer: o mestre em todos, o jogador nos dele.
  useEffect(() => {
    const count = new Map<string, number>();
    for (const c of characters) if (c.groupId) count.set(c.groupId, (count.get(c.groupId) ?? 0) + 1);
    for (const s of shapes) if (s.groupId) count.set(s.groupId, (count.get(s.groupId) ?? 0) + 1);
    const lone = new Set([...count].filter(([, n]) => n < 2).map(([g]) => g));
    if (!lone.size) return;
    const mine = (owner?: string) => isGM || owner === userId;
    const loose = (x: { groupId?: string; ownerId?: string }) => !!x.groupId && lone.has(x.groupId) && mine(x.ownerId);
    // Se o grupo já está sozinho na base (a mesa como o servidor conhece), quem desfez o grupo foi
    // outra pessoa: soltar o que sobrou não entra no Ctrl+Z daqui. Se foi daqui (a base ainda tem
    // o grupo inteiro), entra junto com a mudança, e desfazer devolve o grupo todo.
    const base = baseRef.current;
    const baseCount = new Map<string, number>();
    for (const x of [...base.characters, ...base.shapes]) if (x.groupId) baseCount.set(x.groupId, (baseCount.get(x.groupId) ?? 0) + 1);
    for (const x of [...characters, ...shapes]) if (loose(x) && (baseCount.get(x.groupId!) ?? 0) < 2) markNoHistory(x.id, ['groupId']);
    if (characters.some(loose)) setCharacters(prev => prev.map(c => (loose(c) ? { ...c, groupId: undefined } : c)));
    if (shapes.some(loose)) setShapes(prev => prev.map(s => (loose(s) ? { ...s, groupId: undefined } : s)));
  }, [characters, shapes, isGM, userId, markNoHistory]);

  /**
   * Quem sorteia os dados é o servidor (o navegador só anima), e é ele que escreve o resultado
   * no chat e na iniciativa: ninguém forja dado. Se falhar, avisa só aqui, solta a trava de
   * rolagem e devolve null: sem servidor, não há rolagem.
   */
  const rollDice = useCallback(async (dice: DiceGroup[], opts: RollOptions = {}) => {
    try {
      // Rolagem oculta do mestre: os outros não veem nem os dados caindo, só o aviso no chat.
      return await drawDice(tableId, dice, { secret: secretRef.current, ...opts });
    } catch (err) {
      addLocalLog(`Os dados não rolaram: ${err instanceof Error ? err.message : 'falha no servidor'}`);
      return null;
    }
  }, [tableId, addLocalLog]);

  /** Os dados pararam na tela: o servidor publica o resultado (se o aviso não chegar, ele publica sozinho). */
  const announceRoll = useCallback((id: string) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'rolled', id }));
  }, []);

  const handleQuickRoll = useCallback((count: number, sides: number, bonus: number, label?: string, initiativeFor?: string, after?: () => void) => {
    rollDice([{ sides, count }], { bonus, label, initiativeFor }).then(result => {
      if (!result) return;
      throwDice(result.rolls[0].map(value => ({ sides, value })), () => {
        announceRoll(result.id);
        after?.();
      });
    });
  }, [throwDice, rollDice, announceRoll]);

  /** Clique na ficha: atributo (1d20 + modificador) ou iniciativa (1d20 + bônus, entra na ordem). */
  const rollFromSheet = useCallback((charId: string, kind: SheetRoll) => {
    const c = characters.find(x => x.id === charId);
    if (!c) return;
    if (kind === 'init') {
      // O servidor põe o total na ordem do combate junto com a mensagem.
      handleQuickRoll(1, 20, initiativeBonus(c), `Iniciativa · ${c.name}`, c.id, () => setInitiativeOpen(true));
      return;
    }
    handleQuickRoll(1, 20, modOf(attrValue(c, kind)), `${ATTR_NAMES[kind]} · ${c.name}`);
  }, [characters, handleQuickRoll]);

  /** Mestre: rola de uma vez a iniciativa dos tokens dele no mapa que ainda não rolaram (sem dados 3D). */
  const rollGMInitiative = useCallback(() => {
    const pending = characters.filter(c => c.isOnBoard !== false && !c.dead && !c.ownerId && !combat.order.some(o => o.id === c.id));
    if (!pending.length) return;
    rollDice([{ sides: 20, count: pending.length }], { show: false, announce: false }).then(result => {
      if (!result) return;
      const rolled = pending.map((c, i) => ({ id: c.id, value: result.rolls[0][i] + initiativeBonus(c) }));
      setCombat(cb => ({ ...cb, order: [...cb.order.filter(o => !rolled.some(r => r.id === o.id)), ...rolled] }));
    });
  }, [characters, combat.order, addLog, myName, rollDice]);

  const handleDiceTrayRoll = useCallback((details: any) => {
    // Cada dado sorteado cai no tabuleiro (com vantagem/desvantagem, os dois d20).
    const dice: DieRequest[] = details.results.flatMap((r: { type: string; rolls: number[] }) =>
      r.rolls.map(value => ({ sides: parseInt(r.type.slice(1)), value })));
    // A mensagem no chat quem escreve é o servidor (ele sorteou): aqui só avisa que os dados pararam.
    const id = trayRollId.current;
    trayRollId.current = null;
    throwDice(dice, () => { if (id) announceRoll(id); });
  }, [throwDice, announceRoll]);

  const handleChatMessage = useCallback((text: string, sender: string = myName) => {
    const trimmed = text.trim();
    // /rolar (ou /r, ou o antigo /roll) 1d20+3 comentário; regras em lib/rollCommand.ts
    const rollCmd = /^\/(rolar|roll|r)(\s|$)/i.exec(trimmed);
    if (rollCmd) {
      const cmd = parseRollCommand(trimmed.slice(rollCmd[1].length + 1));
      if (typeof cmd === 'string') { addLocalLog(cmd); return; }
      rollDice(cmd.groups, { bonus: cmd.bonus, label: cmd.label, mode: cmd.mode }).then(result => {
        if (!result) return;
        // Todos os dados caem na mesa, inclusive o segundo d20 da vantagem e os que ficam de fora.
        throwDice(cmd.groups.flatMap((g, i) => result.rolls[i].map(value => ({ sides: g.sides, value }))), () => announceRoll(result.id));
      });
      return;
    }
    addLog(text, 'chat', sender);
  }, [addLog, addLocalLog, rollDice, throwDice, announceRoll, myName]);

  /** Id da rolagem da bandeja (sorteada na Toolbar, animada em handleDiceTrayRoll). */
  const trayRollId = useRef<string | null>(null);

  const addCharacter = useCallback((overrides: Partial<Character> = {}) => {
    // Token novo é do mestre e começa oculto (inimigo): some da party dos jogadores e só aparece
    // no mapa quando o grupo enxerga. Para um NPC amigável, o mestre desmarca "Oculto".
    const isHidden = overrides.hidden !== false;
    const newChar: Character = {
      ...blankCharacter(),
      ...overrides,
      hidden: isHidden,
    };
    setCharacters(prev => [...prev, newChar]);
  }, [addLog]);

  /**
   * Jogador: token novo só desta mesa (um pet, uma invocação), já no mapa ao lado do personagem dele.
   * Abre a ficha para dar nome e foto. O servidor limita a quantidade e trava visão/oculto.
   */
  /** Arrastar da lista para o mapa: o mapa diz onde (em casas) cai um ponto da tela. */
  const viewCenter = useRef<(() => { x: number; y: number } | null) | null>(null);
  const mapDrop = useRef<((clientX: number, clientY: number) => { x: number; y: number; cellPx: number } | null) | null>(null);
  const mapPointAt = useCallback((cx: number, cy: number) => mapDrop.current?.(cx, cy) ?? null, []);
  /** Token solto no mapa vindo da lista: fica centrado onde o dedo/mouse soltou, e sai da bancada. */
  const placeOnMap = useCallback((id: string, at: { x: number; y: number }, free = false) => {
    const c = latestChars.current.find(ch => ch.id === id);
    if (!c) return;
    // O token é desenhado centrado na casa (x, y), de qualquer tamanho: vai para a casa sob o ponteiro.
    // Com Alt, o centro fica exatamente onde soltou.
    const x = free ? at.x - 0.5 : Math.floor(at.x), y = free ? at.y - 0.5 : Math.floor(at.y);
    updateCharacter(id, { isOnBoard: true, x, y });
    // A aura dele (a área que segue este token) vai junto, na mesma distância.
    const dx = x - c.x, dy = y - c.y;
    if (c.groupId && (dx || dy)) {
      shapesRef.current.filter(sh => anchorOf(sh, latestChars.current)?.id === id).forEach(sh => {
        updateShape(sh.id, { x1: sh.x1 + dx, y1: sh.y1 + dy, x2: sh.x2 + dx, y2: sh.y2 + dy });
      });
    }
  }, [updateCharacter, updateShape]);

  /**
   * Botão "Colocar no mapa": no centro do que a pessoa está vendo agora (o mestre pode ter mudado o
   * mapa de lugar). Casa ocupada: a livre mais perto. Sem mapa na tela, volta para onde estava.
   */
  const placeAtView = useCallback((id: string) => {
    const c = latestChars.current.find(ch => ch.id === id);
    const at = viewCenter.current?.();
    if (!c || !at) { updateCharacter(id, { isOnBoard: true }); return; }
    const cx = Math.floor(at.x), cy = Math.floor(at.y);
    const others = latestChars.current.filter(o => o.id !== id);
    const cell = freeCellNear(cx, cy, c.size, others, 0);
    placeOnMap(id, { x: cell.x + 0.5, y: cell.y + 0.5 });
  }, [placeOnMap, updateCharacter]);
  placeAtViewRef.current = placeAtView;

  /**
   * Guardar na bancada (arrastando até a barra lateral ou pelo botão da ficha). Quem vai junto (`ids`)
   * continua no mesmo grupo; se do grupo ainda sobra token no mapa, os guardados saem dele (ao voltar,
   * não andam junto com o inimigo que ficou). A aura de quem é guardado sai junto, num grupo só dele.
   */
  const storeTokens = useCallback((ids: string[]) => {
    const chars = latestChars.current, going = new Set(ids);
    const split = new Map<string, string | undefined>(); // grupo antigo -> grupo novo dos que saem
    ids.forEach(id => {
      const c = chars.find(ch => ch.id === id);
      if (!c) return;
      const g = c.groupId;
      const staying = g && chars.some(o => o.groupId === g && !going.has(o.id) && o.isOnBoard !== false);
      if (!g || !staying) { updateCharacter(id, { isOnBoard: false }); return; }
      const auras = shapesRef.current.filter(sh => anchorOf(sh, chars)?.id === id);
      // Aura que esta pessoa não pode mudar de grupo (do mestre, no token do jogador): fica tudo como está.
      if (auras.some(sh => !isGM && sh.ownerId !== userId)) { updateCharacter(id, { isOnBoard: false }); return; }
      const sameMove = ids.filter(o => chars.find(ch => ch.id === o)?.groupId === g);
      if (!split.has(g)) split.set(g, sameMove.length > 1 || auras.length ? `g${Date.now()}${Math.random().toString(36).slice(2, 6)}` : undefined);
      const ng = split.get(g);
      updateCharacter(id, { isOnBoard: false, groupId: ng });
      auras.forEach(sh => updateShape(sh.id, { groupId: ng, anchorId: id }));
    });
  }, [updateCharacter, updateShape, isGM, userId]);
  storeTokensRef.current = storeTokens;

  const addOwnToken = useCallback(() => {
    if (isGM) return;
    const mine = characters.find(c => c.ownerId === userId && c.isOnBoard !== false);
    const cell = mine ? freeCellNear(mine.x, mine.y, 1, characters, 1) : { x: 15, y: 15 };
    const c: Character = { ...blankCharacter(), name: 'Novo token', ownerId: userId, hidden: false, isOnBoard: true, x: cell.x, y: cell.y };
    setCharacters(prev => [...prev, c]);
    setSelectedCharId(c.id);
  }, [isGM, userId, characters]);

  /**
   * Mestre: cópias independentes de tokens (ficha e vida próprias, sem dono nem biblioteca, fora de grupo).
   * Sem `at`, cada uma nasce numa casa livre ao lado da original; com `at` (colar no cursor), a primeira
   * vai para lá e as outras mantêm a distância que tinham entre si.
   */
  const cloneCharacters = useCallback((sources: Character[], at?: { x: number; y: number }) => {
    if (!isGM || !sources.length) return;
    setCharacters(prev => {
      const next = [...prev];
      const first = sources[0];
      sources.forEach((src, i) => {
        const want = at ? { x: at.x + (src.x - first.x), y: at.y + (src.y - first.y) } : { x: src.x, y: src.y };
        const cell = freeCellNear(want.x, want.y, src.size, next, at ? 0 : 1);
        const { libraryId: _lib, ownerId: _owner, groupId: _group, ...rest } = src;
        next.push({
          ...rest,
          id: `c${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`,
          name: copyName(src.name, next.map(c => c.name)),
          ...cell,
          isOnBoard: true,
        });
      });
      return next;
    });
  }, [isGM]);

  const deleteCharacter = useCallback((id: string) => {
    const linked = latestChars.current.find(c => c.id === id)?.libraryId;
    // Ficha da biblioteca: sai da mesa no servidor (continua na biblioteca do dono).
    if (linked) api(`/tables/${tableId}/characters/${linked}`, { method: 'DELETE' }).catch(err => console.error(err));
    setSelectedCharId(prev => prev === id ? null : prev);
    setCharacters(prev => prev.filter(c => c.id !== id));
  }, [addLog, tableId]);

  const handleExportCharacter = useCallback((id: string) => {
    const char = characters.find(c => c.id === id);
    if (!char) return;
    try {
      const blob = new Blob([JSON.stringify(char, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${char.name.toLowerCase().replace(/\s+/g, '_')}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      addLocalLog(`Exportado ${char.name} com sucesso.`);
    } catch (e) { addLocalLog('Falha ao exportar personagem.'); }
  }, [characters, addLocalLog]);

  const handleImportCharacter = useCallback((file: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const json = JSON.parse(e.target?.result as string);
        if (json.map && json.walls) { alert("Este arquivo parece um Save de Campanha. Use o botão Carregar Campanha."); return; }
        if (typeof json.name !== 'string' || !json.name.trim()) { alert("Arquivo inválido: falta o nome do personagem."); return; }
        const newChar: Character = { ...json, id: `c${Date.now()}-${Math.random().toString(36).substr(2, 5)}`, isOnBoard: false, hidden: true };
        const avatarReady = typeof newChar.avatar === 'string' && newChar.avatar.startsWith('data:')
          ? uploadDataUrl(newChar.avatar).then(url => ({ ...newChar, avatar: url }))
          : Promise.resolve(newChar);
        if (!isGM) {
          // Jogador: a ficha vira um personagem da biblioteca dele e entra na mesa como os trazidos de lá.
          avatarReady
            .then(ready => api<{ id: string }>('/characters', { method: 'POST', body: { data: sheetOf(ready) } }))
            .then(lib => api<Character>(`/tables/${tableId}/characters`, { method: 'POST', body: { characterId: lib.id } }))
            .then(token => { setCharacters(prev => [...prev.filter(c => c.id !== token.id), token]); })
            .catch(err => alert(err instanceof Error ? err.message : 'Não foi possível importar a ficha.'));
          return;
        }
        avatarReady
          .then(ready => { setCharacters(prev => [...prev, ready]); })
          .catch(() => alert('Falha ao enviar a foto do personagem.'));
      } catch (err) { alert("Falha ao ler arquivo de personagem."); }
    };
    reader.readAsText(file);
  }, [addLog, isGM, tableId]);

  /**
   * "Salvar em Personagens": sempre uma CÓPIA independente nos Personagens de quem salvou
   * (marcada como cópia no hub). O token da mesa continua como está.
   */
  const saveToLibrary = useCallback(async (id: string) => {
    const char = latestChars.current.find(c => c.id === id);
    if (!char) return;
    await api(`/tables/${tableId}/characters/copy`, { method: 'POST', body: { tokenId: id, data: sheetOf(char) } });
  }, [tableId]);

  /** Mestre: uma cópia de um personagem da biblioteca vira token dele (começa oculto, na bancada). */
  const importFromLibrary = useCallback(async (characterId: string) => {
    const r = await api<{ data: unknown }>(`/characters/${characterId}`);
    const sheet = fromLibrary(characterId, r.data);
    const copy: Character = {
      ...sheet,
      id: `c${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      libraryId: undefined,
      ownerId: undefined,
      x: 15, y: 15,
      isOnBoard: false,
      hidden: true,
    };
    setCharacters(prev => [...prev, copy]);
  }, [addLog]);

  // Todos os tokens aparecem no mapa (o "oculto" só tira o token da lista da party dos jogadores).
  // Ficha: só o mestre e o dono abrem.
  const canOpenSheet = (c: Character) => isGM || c.ownerId === userId;
  const selectedChar = characters.find(c => c.id === selectedCharId && canOpenSheet(c));


  return (
    <div className={`flex ${screen === 'portrait' ? 'flex-col' : ''} h-dvh w-screen overflow-hidden bg-fantasy-900 text-gray-100 select-none font-sans relative`}>
      <div className="flex-1 relative flex flex-col min-w-0 min-h-0">
        <Toolbar
          compact={phone}
          isGM={isGM}
          currentMode={toolMode}
          setMode={setToolMode}
          shapeType={shapeType}
          setShapeType={setShapeType}
          shapeColor={shapeColor}
          setShapeColor={setShapeColor}
          onRoll={handleDiceTrayRoll}
          initiativeOpen={initiativeOpen}
          secretRolls={isGM && secretRolls}
          drawDice={(groups, opts) => rollDice(groups, { ...opts, style: 'tray' }).then(r => { trayRollId.current = r?.id ?? null; return r?.rolls ?? null; })}
          onToggleSecret={() => setSecretRolls(v => !v)}
          onToggleInitiative={() => setInitiativeOpen(o => !o)}
        />
        {initiativeOpen && (
          <InitiativeTracker
            compact={phone}
            characters={characters}
            combat={combat}
            setCombat={setCombat}
            isGM={isGM}
            canControl={canControlChar}
            onRollFor={(id) => rollFromSheet(id, 'init')}
            onRollGMTokens={rollGMInitiative}
            onLog={(text) => addLog(text, 'system')}
            onClose={() => setInitiativeOpen(false)}
          />
        )}
        <Dice3DLayer ref={diceRef} />
        <MapCanvas
          dropRef={mapDrop}
          viewCenterRef={viewCenter}
          onStoreTokens={storeTokens}
          showGMVision={showGMVision}
          characters={characters}
          walls={walls}
          shapes={shapes}
          onCharacterMove={moveCharacter}
          onShapeMove={updateShape}
          onUpdateCharacter={updateCharacter}
          onAddWall={(w) => setWalls(prev => [...prev, w])}
          onDeleteWall={(id) => setWalls(prev => prev.filter(w => w.id !== id))}
          onAddShape={(s) => setShapes(prev => [...prev, s])}
          onDeleteShape={(id) => setShapes(prev => prev.filter(sh => sh.id !== id))}
          toolMode={toolMode}
          isGM={isGM}
          userId={userId}
          nightMode={nightMode}
          visionEnabled={visionEnabled}
          highlightTokenId={hoveredCharId}
          maps={maps}
          onUpdateMap={updateMap}
          selectedMapId={selectedMapId}
          onSelectMap={setSelectedMapId}
          gridSize={gridSize}
          shapeType={shapeType}
          shapeColor={shapeColor}
          conditionTools={conditionTools}
          onClone={isGM ? cloneCharacters : undefined}
          ownerColors={ownerColors}
          pings={pings}
          onPing={sendPing}
          cameraTo={cameraTo}
        />
        <TableTitle tableName={tableName} offline={conn === 'offline'} />
        <TableCorner onExit={onExit} />
        {bringMode && (
          <BringCharacterModal
            mode={bringMode}
            alreadyHere={new Set(bringMode === 'link' ? characters.map(c => c.libraryId).filter((x): x is string => !!x) : [])}
            onClose={() => setBringMode(null)}
            onBring={bringMode === 'copy' ? importFromLibrary : async (characterId) => {
              const token = await api<Character>(`/tables/${tableId}/characters`, { method: 'POST', body: { characterId } });
              setCharacters(prev => [...prev.filter(c => c.id !== token.id), token]);
            }}
          />
        )}
        {selectedChar && (
          <CharacterSheetWindow modal={phone} isGM={isGM} members={members} character={selectedChar} onClose={() => setSelectedCharId(null)} onUpdateCharacter={updateFromSheet} onRoll={(kind) => rollFromSheet(selectedChar.id, kind)} conditionTools={conditionTools} />
        )}

        {/* Em pé: só uma seta no meio, embaixo do mapa; abre e fecha a gaveta por inteiro. */}
        {screen === 'portrait' && (
          <button
            onClick={() => setDrawerOpen(o => !o)}
            className="absolute bottom-0 left-1/2 -translate-x-1/2 z-50 bg-fantasy-800 text-fantasy-accent px-3 pt-0.5 rounded-t-md border-x border-t border-fantasy-700 active:text-white shadow-lg"
            aria-label={drawerOpen ? 'Fechar o painel de tokens e chat' : 'Abrir o painel de tokens e chat'}
            aria-expanded={drawerOpen}
          >
            {drawerOpen ? <ChevronDown size={20} /> : <ChevronUp size={20} />}
          </button>
        )}
        {screen !== 'portrait' && <button onClick={() => setSidebarCollapsed(!sidebarCollapsed)} className="absolute right-0 top-1/2 -translate-y-1/2 z-50 bg-fantasy-800 text-fantasy-accent p-1 rounded-l-md border-y border-l border-fantasy-700 hover:text-white shadow-lg transform transition-transform">{sidebarCollapsed ? <ChevronLeft size={20} /> : <ChevronRight size={20} />}</button>}
      </div>

      <div className={screen === 'portrait'
        // Em pé: gaveta embaixo do mapa. Fechada, some por inteiro (fica só a seta); aberta, pouco mais da metade da tela.
        ? `relative z-40 bg-fantasy-800 flex flex-col shrink-0 overflow-hidden transition-[height] duration-300 ease-out ${drawerOpen ? 'h-[58%] border-t border-fantasy-700' : 'h-0'}`
        : `relative z-40 transition-all duration-300 ease-in-out border-l border-fantasy-700 bg-fantasy-800 flex flex-col ${sidebarCollapsed ? 'w-0 opacity-0 overflow-hidden' : screen === 'landscape' ? 'w-72 opacity-100' : 'w-80 opacity-100'}`}>
        <Sidebar
          logs={chatLogs}
          characters={characters}
          userId={userId}
          members={members}
          speakOptions={speakOptions}
          myName={myName}
          onRename={renameMe}
          onPickColor={isGM ? undefined : pickColor}
          onHoverCharacter={setHoveredCharId}
          onBringCharacter={isGM ? undefined : () => setBringMode('link')}
          onNewOwnToken={isGM ? undefined : addOwnToken}
          mapPointAt={mapPointAt}
          onPlaceOnMap={placeOnMap}
          onPlaceAtView={placeAtView}
          onImportFromLibrary={() => setBringMode('link')}
          onSaveToLibrary={saveToLibrary}
          collapsed={screen !== 'portrait' && sidebarCollapsed}
          drawer={screen === 'portrait' ? { open: drawerOpen, onToggle: setDrawerOpen } : undefined}
          onSelectCharacter={setSelectedCharId}
          onSendMessage={(text) => handleChatMessage(text)}
          onAddCharacter={addCharacter}
          onDeleteCharacter={deleteCharacter}
          maps={maps}
          onAddMap={addMap}
          onUpdateMap={updateMap}
          onDeleteMap={deleteMap}
          onReorderMap={reorderMap}
          onMoveWalls={moveWallsLayer}
          selectedMapId={selectedMapId}
          onSelectMap={id => { setSelectedMapId(id); if (id) setToolMode(ToolMode.MAP); }}
          gridSize={gridSize}
          setGridSize={setGridSize}
          onExportCharacter={handleExportCharacter}
          onImportCharacter={handleImportCharacter}
          onUpdateCharacter={updateCharacter}
          orderKey={`penumbra:ordem-party:${tableId}:${userId}`}
          showGMVision={showGMVision}
          onToggleGMVision={toggleGMVision}
          visionEnabled={visionEnabled}
          nightMode={nightMode}
          onSetNightMode={setNightMode}
          chatReadKey={`penumbra:chat-lido:${tableId}:${userId}`}
          isGM={isGM}
        />
      </div>
    </div>
  );
}

/**
 * Nome da mesa no topo, centralizado, como um pergaminho aberto (rolos nas pontas).
 * Embaixo, bem pequeno, o aviso quando a conexão com o servidor cai.
 */
function TableTitle({ tableName, offline }: { tableName: string; offline: boolean }) {
  // Desce ao abrir a mesa, fica uns 3 s e recolhe para cima. Só volta sozinho se a conexão cair.
  const [phase, setPhase] = useState<'enter' | 'shown' | 'gone'>('enter');
  useEffect(() => {
    const show = window.setTimeout(() => setPhase('shown'), 80);
    const hide = window.setTimeout(() => setPhase('gone'), 80 + 700 + 2800);
    return () => { window.clearTimeout(show); window.clearTimeout(hide); };
  }, []);
  const visible = phase === 'shown' || offline;
  return (
    <Scroll className={`absolute top-3 left-1/2 -translate-x-1/2 z-10 max-w-[min(32rem,60%)] transition-all duration-700 ease-out ${visible ? 'translate-y-0 opacity-100' : '-translate-y-[170%] opacity-0'}`}>
      <div className={`${scrollText} text-[17px]`}><Nome texto={tableName} /></div>
      {offline && <div className="text-[13.5px] font-bold uppercase tracking-[0.2em] leading-none mt-0.5 text-red-800">Sem conexão · reconectando…</div>}
    </Scroll>
  );
}

/**
 * Canto inferior esquerdo do mapa: a marca PENUMBRA bem embaixo e, colado nela,
 * "Voltar às mesas" bem apagado (fica nítido no hover).
 */
function TableCorner({ onExit }: { onExit: () => void }) {
  return (
    <div className="absolute bottom-2 left-4 phone:bottom-1.5 phone:left-3 z-10 select-none pointer-events-none">
      <h1 className="text-4xl phone:text-[22px] leading-none text-white/[0.07] tracking-wide font-nome pointer-events-none">Penumbra</h1>
      <button
        onClick={onExit}
        className="group pointer-events-auto mt-0.5 inline-flex items-center gap-1.5 phone:gap-1 text-[12.5px] phone:text-[10px] phone:py-1 leading-none font-bold uppercase tracking-wider text-white/20 hover:text-white/90 focus-visible:text-white/90 transition-colors outline-none"
        title="Voltar para suas mesas"
      >
        <ArrowLeft size={12} className="phone:w-2.5 phone:h-2.5 transition-transform group-hover:-translate-x-0.5" /> Voltar às mesas
      </button>
    </div>
  );
}
