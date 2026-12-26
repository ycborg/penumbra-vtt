/**
 * Sons da mesa: gravações curtas em public/sons (créditos no menu de som e em CREDITOS.txt).
 * Enquanto os arquivos não carregam, toca uma versão sintetizada. Cada pessoa liga, desliga e
 * ajusta o volume (geral e de cada som) no próprio navegador, na página do perfil.
 */

export type SoundKind = 'chat' | 'dice' | 'turn';

export interface SoundSettings {
  /** 0 a 1. */
  volume: number;
  /** Mudo geral (os tipos ficam como estavam). */
  muted: boolean;
  chat: boolean;
  dice: boolean;
  turn: boolean;
  /** Volume de cada som em relação ao geral: 0 a MAX_LEVEL (1 = como foi mixado). */
  levels: Record<SoundKind, number>;
}

const KEY = 'penumbra:som';
export const SOUND_KINDS: SoundKind[] = ['chat', 'dice', 'turn'];
export const MAX_LEVEL = 1.5;
const defaults = (): SoundSettings => ({ volume: 0.6, muted: false, chat: true, dice: true, turn: true, levels: { chat: 1, dice: 1, turn: 1 } });

function load(): SoundSettings {
  const out = defaults();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    if (typeof raw.volume === 'number' && raw.volume >= 0 && raw.volume <= 1) out.volume = raw.volume;
    for (const k of ['muted', 'chat', 'dice', 'turn'] as const) if (typeof raw[k] === 'boolean') out[k] = raw[k];
    for (const k of SOUND_KINDS) {
      const v = raw.levels?.[k];
      if (typeof v === 'number' && v >= 0 && v <= MAX_LEVEL) out.levels[k] = v;
    }
  } catch { /* ajuste corrompido: volta ao padrão */ }
  return out;
}

let settings: SoundSettings = typeof localStorage === 'undefined' ? defaults() : load();
const listeners = new Set<() => void>();

export const getSoundSettings = () => settings;
export function setSoundSettings(patch: Partial<SoundSettings>) {
  settings = { ...settings, ...patch, levels: { ...settings.levels, ...patch.levels } };
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* navegador sem espaço: vale só nesta aba */ }
  if (master && ctx) master.gain.setTargetAtTime(settings.muted ? 0 : settings.volume, ctx.currentTime, 0.02);
  if (ctx) for (const k of SOUND_KINDS) buses[k]?.gain.setTargetAtTime(settings.levels[k], ctx.currentTime, 0.02);
  listeners.forEach(fn => fn());
}
export function onSoundSettings(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

// --- Motor ---

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
/** Um volume para cada som, antes do geral. */
const buses: Partial<Record<SoundKind, GainNode>> = {};

function makeNoise(c: BaseAudioContext): AudioBuffer {
  const b = c.createBuffer(1, Math.floor(c.sampleRate * 0.5), c.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

/**
 * O navegador só deixa tocar som depois que a pessoa interagiu com a página. O contexto é criado
 * no primeiro clique ou tecla e fica pronto para os sons que vierem depois (de outros jogadores).
 */
function audio(): AudioContext | null {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return null;
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = settings.muted ? 0 : settings.volume;
    // Limitador: nada passa de um teto, nem 30 dados batendo juntos.
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.knee.value = 6; comp.ratio.value = 12;
    comp.attack.value = 0.002; comp.release.value = 0.12;
    master.connect(comp).connect(ctx.destination);
    for (const k of SOUND_KINDS) {
      const g = ctx.createGain();
      g.gain.value = settings.levels[k];
      g.connect(master);
      buses[k] = g;
    }
    noiseBuf = makeNoise(ctx);
    loadSamples(ctx);
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

if (typeof window !== 'undefined') {
  const unlock = () => { audio(); window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); };
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);
}

const allowed = (kind: SoundKind) => !settings.muted && settings.volume > 0 && settings[kind] && settings.levels[kind] > 0;

/*
 * Todos os sons são notas e ruídos curtos que só decaem: nenhum laço de realimentação, então
 * nenhum deles pode crescer sozinho.
 */

/** Senoide com ataque curto e queda exponencial. */
function sine(c: BaseAudioContext, out: AudioNode, at: number, freq: number, dur: number, gain: number) {
  const o = c.createOscillator(), g = c.createGain();
  o.frequency.setValueAtTime(freq, at);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(out);
  o.start(at); o.stop(at + dur + 0.02);
}

/** Nota de marimba (madeira): fundamental + parcial 4x que some bem antes. */
function marimba(c: BaseAudioContext, out: AudioNode, at: number, freq: number, gain: number, dur = 0.45) {
  sine(c, out, at, freq, dur, gain);
  sine(c, out, at, freq * 4, dur * 0.18, gain * 0.22);
}

/** Estalo de ruído filtrado (o "clique" do contato). */
function click(c: BaseAudioContext, out: AudioNode, noise: AudioBuffer, at: number, freq: number, q: number, dur: number, gain: number) {
  const src = c.createBufferSource();
  src.buffer = noise;
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass'; bp.frequency.value = freq; bp.Q.value = q;
  const g = c.createGain();
  g.gain.setValueAtTime(gain, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(bp).connect(g).connect(out);
  src.start(at, Math.random() * 0.4, dur + 0.01);
}

/** Batida de um dado (`delayMs` a partir de agora): na mesa ou em outro dado. */
export interface DiceHit { delayMs: number; strength: number; onDie: boolean; /** Primeira batida do dado na mesa: a queda, mais forte. */ first?: boolean }

/** Sintetizadores, separados do volume e das opções (também usados para medir os sons). */
export const synth = {
  chat(c: BaseAudioContext, out: AudioNode, at: number) {
    sine(c, out, at, 1175, 0.22, 0.075);
    sine(c, out, at + 0.07, 1568, 0.28, 0.055);
  },
  turn(c: BaseAudioContext, out: AudioNode, at: number) {
    marimba(c, out, at, 523, 0.09, 0.5);
    marimba(c, out, at + 0.15, 659, 0.09, 0.5);
    marimba(c, out, at + 0.3, 784, 0.1, 0.7);
  },
  /** Batidas de uma rolagem, no tempo da animação. Fracas e coladas demais são descartadas. */
  dice(c: BaseAudioContext, out: AudioNode, noise: AudioBuffer, at0: number, hits: DiceHit[]) {
    let windowAt = -1, inWindow = 0, played = 0;
    for (const h of hits.slice().sort((a, b) => a.delayMs - b.delayMs)) {
      if (h.strength < 2 || played >= 70) continue;
      const at = at0 + h.delayMs / 1000;
      // No máximo 2 batidas a cada 40 ms: vários dados juntos soam como dados, não cascalho.
      if (at - windowAt < 0.04) { if (++inWindow >= 2) continue; } else { windowAt = at; inWindow = 0; }
      played++;
      const k = Math.min(1, h.strength / 14);
      const g = 0.03 + 0.3 * Math.pow(k, 1.5);
      const jitter = 0.9 + Math.random() * 0.2;
      if (h.onDie) {
        // Dado em dado: "tlec" seco e agudo, de resina.
        click(c, out, noise, at, 5200 * jitter, 3, 0.012, g * 0.9);
        sine(c, out, at, 2900 * jitter, 0.03, g * 0.25);
      } else {
        // Dado na mesa de madeira: estalo do canto do dado + "toc" curto do tampo.
        click(c, out, noise, at, 3400 * jitter, 2, 0.015, g);
        sine(c, out, at, 820 * jitter, 0.045, g * 0.55);
        sine(c, out, at, 1650 * jitter, 0.025, g * 0.2);
      }
    }
  },
};

/** Toca um trecho de uma gravação, com tom, volume e reforço de graves. */
function sample(c: BaseAudioContext, out: AudioNode, buf: AudioBuffer, at: number, o: { rate?: number; gain: number; bass?: number; start?: number; dur?: number }) {
  const src = c.createBufferSource();
  src.buffer = buf;
  const rate = o.rate ?? 1;
  src.playbackRate.value = rate;
  const g = c.createGain();
  g.gain.value = o.gain;
  let node: AudioNode = src;
  if (o.bass) {
    const body = c.createBiquadFilter();
    body.type = 'lowshelf'; body.frequency.value = 300; body.gain.value = o.bass;
    node = node.connect(body);
  }
  node.connect(g).connect(out);
  const start = o.start ?? 0;
  const dur = o.dur ?? buf.duration - start;
  if (o.dur) {
    // Recorte no meio de uma gravação: some em 30 ms em vez de cortar seco.
    const end = at + dur / rate;
    g.gain.setValueAtTime(o.gain, Math.max(at, end - 0.03));
    g.gain.linearRampToValueAtTime(0, end);
  }
  src.start(at, start, dur);
}

/** Sons com as gravações. */
export const recorded = {
  /** Folha de livro virando, baixinho. */
  chat(c: BaseAudioContext, out: AudioNode, at: number, page: AudioBuffer) {
    sample(c, out, page, at, { gain: 0.22 });
  },
  /** "Toc-toc" na madeira, o segundo um pouco mais fraco. */
  turn(c: BaseAudioContext, out: AudioNode, at: number, knock: AudioBuffer) {
    sample(c, out, knock, at, { rate: 0.92, gain: 0.4, bass: 3 });
    sample(c, out, knock, at + 0.17, { rate: 0.9, gain: 0.3, bass: 3 });
  },
};

/** Mensagem nova de outra pessoa no chat. */
export function playChat() {
  const c = allowed('chat') ? audio() : null;
  const out = buses.chat;
  if (!c || !out) return;
  if (bufs.page) recorded.chat(c, out, c.currentTime + 0.01, bufs.page);
  else synth.chat(c, out, c.currentTime + 0.01);
}

/** Se o chat está aberto na tela (a barra lateral avisa). */
let chatVisible = false;
export function setChatVisible(v: boolean) { chatVisible = v; }

/**
 * Rolagem com os dados 3D desligados: em vez do som dos dados, a página do chat, porque o
 * resultado só aparece lá. Com o chat já aberto na tela, fica em silêncio.
 */
export function playRollInChat() {
  if (!chatVisible) playChat();
}

/** Começou o turno de um personagem seu. */
export function playTurn() {
  const c = allowed('turn') ? audio() : null;
  const out = buses.turn;
  if (!c || !out) return;
  if (bufs.knock) recorded.turn(c, out, c.currentTime + 0.01, bufs.knock);
  else synth.turn(c, out, c.currentTime + 0.01);
}

/**
 * Batidas de dado gravadas de verdade (public/sons/dado-batidas.wav): as 9 batidas na mesa do
 * "Dice Roll" do Sound Effects Factory (sem o chacoalhar na mão; crédito no menu de som). As
 * batidas reais vêm coladas, então cada recorte termina antes da próxima batida forte e recebe a
 * cauda natural da última (o dado ainda rolando e a madeira ressoando), até 0,23-0,3 s.
 * [início, duração] em segundos, da batida original mais forte para a mais fraca (todas
 * normalizadas: a força muda o timbre, o volume vem da física).
 */
const DICE_SLICES: [number, number][] = [[0,0.232],[0.242,0.232],[0.484,0.232],[0.726,0.232],[0.968,0.232],[1.21,0.232],[1.452,0.232],[1.694,0.298],[2.002,0.232]];
/**
 * Gravações: dado-batidas.wav (acima), Sound Effects Factory; pagina.wav, folha de livro, de fellur (Freesound 429724);
 * batida.wav, nó de dedo na madeira, de audacitier (Freesound 632329).
 */
const FILES = { dice: '/sons/dado-batidas.wav', page: '/sons/pagina.wav', knock: '/sons/batida.wav' } as const;
const bufs: Partial<Record<keyof typeof FILES, AudioBuffer>> = {};
function loadSamples(c: AudioContext) {
  for (const [key, url] of Object.entries(FILES) as [keyof typeof FILES, string][]) {
    fetch(url)
      .then(r => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
      .then(b => c.decodeAudioData(b))
      .then(buf => { bufs[key] = buf; })
      .catch(() => { /* sem o arquivo, fica o som sintetizado */ });
  }
}

/** Toca as batidas com as gravações: cada uma sorteia um recorte, com tom e volume um pouco diferentes. */
export function samplesDice(c: BaseAudioContext, out: AudioNode, buf: AudioBuffer, at0: number, hits: DiceHit[]) {
  let windowAt = -1, inWindow = 0, played = 0, lastIdx = -1;
  const n = DICE_SLICES.length;
  // Muitos dados: as caudas se somam; cada batida fica um pouco mais baixa para o total não estourar.
  // Conta pelos dados (as quedas), não pelas batidas: 30 dados quicando dão milhares de batidas fracas.
  const nDice = hits.filter(h => h.first).length || Math.max(1, Math.round(hits.length / 8));
  const crowd = Math.min(1, Math.sqrt(3 / Math.max(3, nDice)));
  for (const h of hits.slice().sort((a, b) => a.delayMs - b.delayMs)) {
    if (!h.first && (h.strength < 1.5 || played >= 80)) continue;
    const at = at0 + h.delayMs / 1000;
    // No máximo 2 batidas a cada 30 ms: com as caudas longas, muitos dados juntos não embolam.
    // A queda de cada dado sempre toca.
    if (at - windowAt < 0.03) { if (++inWindow >= 2 && !h.first) continue; } else { windowAt = at; inWindow = 0; }
    played++;
    // A queda (o dado vem do alto) usa as batidas mais fortes da gravação e soa mais alto que o resto.
    const k = h.first ? 1 : Math.min(1, h.strength / 14);
    // Batida forte usa recortes das batidas fortes da gravação (mais estalados); fraca, das leves.
    const center = (1 - k) * (n - 1);
    let idx = Math.round(center + (Math.random() - 0.5) * n * 0.35);
    idx = Math.max(0, Math.min(n - 1, idx));
    if (idx === lastIdx) idx = (idx + 1 + Math.floor(Math.random() * 3)) % n;
    lastIdx = idx;
    const [start, dur] = DICE_SLICES[idx];
    const src = c.createBufferSource();
    src.buffer = buf;
    // No tom gravado, variando um pouco para batidas repetidas não soarem iguais; dado em dado, um pouco mais agudo.
    src.playbackRate.value = (h.onDie ? 1.0 : 0.95) + Math.random() * 0.07;
    const g = c.createGain();
    g.gain.value = (h.first ? 0.5 : 0.028 + 0.2 * Math.pow(k, 1.3)) * crowd;
    src.connect(g).connect(out);
    src.start(at, start, dur);
  }
}

export function playDiceHits(hits: DiceHit[]) {
  const c = allowed('dice') ? audio() : null;
  const out = buses.dice;
  if (!c || !out || !hits.length) return;
  if (bufs.dice) samplesDice(c, out, bufs.dice, c.currentTime + 0.02, hits);
  else if (noiseBuf) synth.dice(c, out, noiseBuf, c.currentTime + 0.02, hits);
}

/** Só para medir os sons (pico e volume) sem tocar: renderiza fora do alto-falante. */
export async function measure(render: (c: BaseAudioContext, out: AudioNode, noise: AudioBuffer) => void, seconds = 2) {
  const c = new OfflineAudioContext(1, Math.floor(44100 * seconds), 44100);
  render(c, c.destination, makeNoise(c));
  const d = (await c.startRendering()).getChannelData(0);
  let peak = 0, sum = 0;
  for (const v of d) { peak = Math.max(peak, Math.abs(v)); sum += v * v; }
  return { peak: +peak.toFixed(3), rms: +Math.sqrt(sum / d.length).toFixed(4) };
}
