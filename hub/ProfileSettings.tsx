import React, { useState, useSyncExternalStore } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { getSoundSettings, MAX_LEVEL, onSoundSettings, playChat, playDiceHits, playTurn, setSoundSettings, type SoundKind } from '../lib/sound';
import { getLocalPrefs, onLocalPrefs, setLocalPrefs } from '../lib/localPrefs';
import { api } from '../lib/api';
import { btn, ErrorText, errorMessage, input, label, Modal } from './ui';

/** Bloco do perfil: título, explicação curta e o conteúdo, no mesmo quadro de madeira do resto. */
export function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="madeira cantos relative border border-fantasy-600 rounded-sm p-6 phone:p-4 shadow-[0_14px_32px_-6px_rgba(0,0,0,0.9)]">
      <h2 className="text-[23px] phone:text-[21px] text-[#efe5d0]">{title}</h2>
      {hint && <p className="text-sm phone:text-[13px] phone:text-[12.5px] text-gray-500 leading-snug mt-1 leading-snug">{hint}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

/** Linha com uma caixa de marcar: nome à esquerda, explicação embaixo. */
function Check({ checked, onChange, title, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; title: string; hint: string; disabled?: boolean }) {
  return (
    <label className={`flex items-start gap-3 py-2 ${disabled ? 'opacity-40 pointer-events-none' : 'cursor-pointer'}`}>
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} className="mt-1 accent-[#d9b25f]" />
      <span>
        <span className="block text-[15px] phone:text-[14px] text-gray-200">{title}</span>
        <span className="block text-[13px] phone:text-[12.5px] text-gray-500 leading-snug">{hint}</span>
      </span>
    </label>
  );
}

/** Uma rolagem curta para ouvir o som dos dados. */
const demoDice = () => playDiceHits([
  { delayMs: 0, strength: 14, onDie: false, first: true },
  { delayMs: 160, strength: 7, onDie: false },
  { delayMs: 300, strength: 4, onDie: false },
]);

const KINDS: { key: SoundKind; title: string; hint: string; demo: () => void }[] = [
  { key: 'dice', title: 'Dados', hint: 'Dados batendo na mesa.', demo: demoDice },
  { key: 'chat', title: 'Chat', hint: 'Mensagem nova de outra pessoa.', demo: playChat },
  { key: 'turn', title: 'Sua vez', hint: 'Começou o turno de um personagem seu.', demo: playTurn },
];

/** Volume e quais sons tocam. Fica neste navegador: cada aparelho tem o seu ajuste. */
export function SoundSection() {
  const s = useSyncExternalStore(onSoundSettings, getSoundSettings);
  return (
    <Section title="Sons" hint="Vale só neste navegador: no celular e no computador o ajuste pode ser diferente.">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => setSoundSettings({ muted: !s.muted })}
          className="text-fantasy-accent hover:text-white transition-colors"
          title={s.muted ? 'Ligar o som' : 'Desligar o som'}
          aria-label={s.muted ? 'Ligar o som' : 'Desligar o som'}
        >
          {s.muted ? <VolumeX size={20} /> : <Volume2 size={20} />}
        </button>
        <span className="text-[15px] phone:text-[14px] text-gray-200">Geral</span>
        <input
          type="range" min={0} max={100} step={5}
          value={Math.round(s.volume * 100)}
          onChange={e => setSoundSettings({ volume: Number(e.target.value) / 100, muted: false })}
          onPointerUp={() => playChat()}
          onKeyUp={() => playChat()}
          className="flex-1 accent-[#d9b25f] cursor-pointer"
          aria-label="Volume geral"
        />
        <span className="w-12 text-right text-gray-400 tabular-nums text-[14px] phone:text-[13px]">{s.muted ? 'mudo' : `${Math.round(s.volume * 100)}%`}</span>
      </div>
      <div className="mt-3 border-t border-fantasy-700 pt-2">
        {KINDS.map(k => {
          const on = s[k.key];
          const pct = Math.round(s.levels[k.key] * 100);
          return (
            <div key={k.key} className={`flex flex-wrap items-center gap-x-4 ${s.muted ? 'opacity-40 pointer-events-none' : ''}`}>
              <div className="flex-1 min-w-[220px]">
                <Check
                  checked={on}
                  onChange={v => { setSoundSettings({ [k.key]: v }); if (v) k.demo(); }}
                  title={k.title}
                  hint={k.hint}
                />
              </div>
              <div className={`flex items-center gap-3 w-full sm:w-56 pb-2 sm:pb-0 ${on ? '' : 'opacity-40 pointer-events-none'}`}>
                <input
                  type="range" min={0} max={MAX_LEVEL * 100} step={5}
                  value={pct}
                  onChange={e => setSoundSettings({ levels: { ...s.levels, [k.key]: Number(e.target.value) / 100 } })}
                  onPointerUp={k.demo}
                  onKeyUp={k.demo}
                  className="flex-1 accent-[#d9b25f] cursor-pointer"
                  aria-label={`Volume: ${k.title}`}
                  disabled={!on}
                />
                <span className="w-12 text-right text-gray-400 tabular-nums text-[14px] phone:text-[13px]">{pct}%</span>
              </div>
            </div>
          );
        })}
      </div>
      <p className="mt-4 text-[12px] text-gray-500 leading-relaxed">
        Créditos dos sons. Dados:{' '}
        <a href="https://www.soundeffectsfactory.com/" target="_blank" rel="noopener noreferrer" className="underline hover:text-gray-300">Sound Effects Factory</a>.
        {' '}Chat: “book_page”, de{' '}
        <a href="https://freesound.org/s/429724/" target="_blank" rel="noopener noreferrer" className="underline hover:text-gray-300">fellur</a> (Freesound).
        {' '}Sua vez: “knock 2”, de{' '}
        <a href="https://freesound.org/s/632329/" target="_blank" rel="noopener noreferrer" className="underline hover:text-gray-300">audacitier</a> (Freesound).
      </p>
    </Section>
  );
}

/** Opções da mesa que valem só neste navegador. */
export function TableSection() {
  const p = useSyncExternalStore(onLocalPrefs, getLocalPrefs);
  return (
    <Section title="Mesa" hint="Vale só neste navegador.">
      <Check
        checked={p.dice3d}
        onChange={v => setLocalPrefs({ dice3d: v })}
        title="Dados 3D"
        hint="Os dados rolam na tela antes do resultado. Desligado, o resultado vai direto para o chat, sem o som dos dados; se o chat estiver fechado, toca o som da página (bom para aparelhos mais fracos)."
      />
    </Section>
  );
}

/** Sair em todos os aparelhos e apagar a conta. As duas pedem confirmação. */
export function AccountSection({ onGone }: { onGone: () => void }) {
  const [ask, setAsk] = useState<'logout' | 'delete' | null>(null);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const close = () => { if (busy) return; setAsk(null); setTyped(''); setError(''); };
  // asSelf: no modo de teste "ver como", age na conta de quem está logado, nunca na do jogador visto.
  const run = async (path: string, method: string, body?: unknown) => {
    setBusy(true);
    setError('');
    try {
      await api(path, { method, body, asSelf: true });
      onGone();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Section title="Conta">
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-[15px] phone:text-[14px] text-gray-200">Sair em todos os aparelhos</p>
            <p className="text-[13px] phone:text-[12.5px] text-gray-500 leading-snug">Encerra a sua conta em todo lugar onde ela está aberta, inclusive aqui. Use se esqueceu a conta aberta em outro aparelho.</p>
          </div>
          <button type="button" className={btn.ghost} onClick={() => setAsk('logout')}>Sair de todos</button>
        </div>
        <div className="flex items-center justify-between gap-4 border-t border-fantasy-700 pt-5">
          <div>
            <p className="text-[15px] phone:text-[14px] text-gray-200">Excluir conta</p>
            <p className="text-[13px] phone:text-[12.5px] text-gray-500 leading-snug">Apaga a sua conta, os seus personagens e as mesas em que você é o mestre. Não tem volta.</p>
          </div>
          <button type="button" className={btn.danger} onClick={() => setAsk('delete')}>Excluir</button>
        </div>
      </div>

      {ask === 'logout' && (
        <Modal title="Sair em todos os aparelhos?" onClose={close}>
          <p className="text-[15px] phone:text-[14px] text-gray-300">A sua conta vai ser encerrada em todos os aparelhos, inclusive neste. Quem estiver numa mesa com a sua conta sai dela na hora. Para voltar, é só entrar de novo.</p>
          <ErrorText>{error}</ErrorText>
          <div className="mt-5 flex justify-end gap-3">
            <button type="button" className={btn.ghost} onClick={close} disabled={busy}>Cancelar</button>
            <button type="button" className={btn.primary} onClick={() => run('/auth/logout-all', 'POST')} disabled={busy}>{busy ? 'Saindo…' : 'Sair de todos'}</button>
          </div>
        </Modal>
      )}

      {ask === 'delete' && (
        <Modal title="Excluir a sua conta?" onClose={close}>
          <div className="text-[15px] phone:text-[14px] text-gray-300 space-y-3">
            <p>Isto apaga de vez:</p>
            <ul className="list-disc pl-5 space-y-1 text-gray-400">
              <li>a sua conta (nome e foto);</li>
              <li>todos os seus personagens;</li>
              <li>as mesas em que você é o mestre, com mapas, tokens e chat, <span className="text-gray-200">para todos os jogadores delas</span>.</li>
            </ul>
            <p className="text-gray-400">Nas mesas dos outros, você sai da mesa; os seus tokens que já estavam lá continuam com o mestre.</p>
            <p>Não dá para desfazer. Para confirmar, digite <span className="text-gray-100 font-medium">EXCLUIR</span>:</p>
          </div>
          <label className={`${label} sr-only`} htmlFor="confirm-delete">Confirmação</label>
          <input id="confirm-delete" className={`${input} mt-2`} value={typed} onChange={e => setTyped(e.target.value)} autoComplete="off" placeholder="EXCLUIR" />
          <ErrorText>{error}</ErrorText>
          <div className="mt-5 flex justify-end gap-3">
            <button type="button" className={btn.ghost} onClick={close} disabled={busy}>Cancelar</button>
            <button type="button" className={btn.danger} onClick={() => run('/auth/me', 'DELETE', { confirm: typed.trim() })} disabled={busy || typed.trim() !== 'EXCLUIR'}>
              {busy ? 'Excluindo…' : 'Excluir conta'}
            </button>
          </div>
        </Modal>
      )}
    </Section>
  );
}
