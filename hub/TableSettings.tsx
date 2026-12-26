import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, FileDown, ImagePlus, Lock, RefreshCw, Trash2, Unlock, UserMinus } from 'lucide-react';
import { api, inviteLink, memberName, TableDetail, TableSummary } from '../lib/api';
import { shrinkImage, uploadImage } from '../lib/images';
import { TableState, uploadEmbeddedImages } from '../lib/campaign';
import { btn, Cover, ErrorText, errorMessage, input, label, Modal, UserAvatar } from './ui';
import { canCrop, ImageCropper } from '../components/ImageCropper';
import { MAX_NAME } from '../lib/limits';

/** Escolha da capa: envia na hora e devolve o endereço da imagem. */
function CoverPicker({ value, name, onChange }: { value: string | null; name: string; onChange: (url: string | null) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [cropFile, setCropFile] = useState<File | null>(null);
  const send = async (blob: Blob) => {
    setBusy(true);
    setError('');
    try {
      onChange(await uploadImage(blob));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  // Capa escolhida: primeiro o recorte em 16:9 (o formato do cartão); GIF vai direto.
  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (canCrop(file)) setCropFile(file);
    else {
      try { await send(await shrinkImage(file, 1280)); } catch (err) { setError(errorMessage(err)); }
    }
  };

  return (
    <div>
      <span className={label}>Capa</span>
      <div className="relative aspect-video rounded-sm overflow-hidden border border-fantasy-700 group">
        <Cover src={value} name={name} className="w-full h-full" />
        <div className="absolute inset-0 flex items-center justify-center gap-2 bg-black/50 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
          <button type="button" className={btn.ghost} onClick={() => ref.current?.click()} disabled={busy}>
            <ImagePlus size={14} /> {busy ? 'Enviando…' : value ? 'Trocar' : 'Escolher'}
          </button>
          {value && <button type="button" className={btn.ghost} onClick={() => onChange(null)}>Remover</button>}
        </div>
      </div>
      <input ref={ref} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={pick} />
      <ErrorText>{error}</ErrorText>
      {cropFile && (
        <ImageCropper
          file={cropFile}
          options={{ aspect: 16 / 9, width: 1280, title: 'Ajustar capa da mesa' }}
          onCancel={() => setCropFile(null)}
          onDone={blob => { setCropFile(null); void send(blob); }}
        />
      )}
    </div>
  );
}

/** Mesa lida de um arquivo exportado: cria a mesa nova já com esse conteúdo. */
export interface ImportedTable { fileName: string; name: string; state: TableState }

/** Token que é ficha dos Personagens de um jogador (não do mestre): não sai da mesa. */
const isPlayersOwn = (c: { libraryId?: string; ownerId?: string }) => !!c.libraryId && !!c.ownerId;

/**
 * O que vai no arquivo exportado: mapa, grade, paredes, as áreas desenhadas pelo mestre e os tokens
 * do mestre (inclusive os que ele entregou a jogadores). Fichas dos próprios jogadores e o chat ficam.
 */
function forExport(state: TableState, gmIds: Set<string>): TableState {
  return {
    ...state,
    characters: state.characters.filter(c => !isPlayersOwn(c)),
    shapes: state.shapes.filter(sh => !sh.ownerId || gmIds.has(sh.ownerId)),
    logs: [],
    combat: { active: false, currentTurnId: null, round: 0, order: [] },
  };
}

/**
 * Tokens que eram fichas de Personagens de alguém (na mesa de origem) viram fichas só desta mesa,
 * e sem dono: os jogadores ainda não estão aqui. O mestre entrega de novo em "Dono da ficha".
 */
function asNewTable(state: TableState): TableState {
  return {
    ...state,
    combat: { active: false, currentTurnId: null, round: 0, order: [] },
    logs: [],
    // Arquivos antigos podiam trazer fichas de jogadores: ficam de fora também.
    characters: state.characters.filter(c => !isPlayersOwn(c)).map((c, i) => {
      const { libraryId: _lib, ownerId: _owner, ...rest } = c;
      return { ...rest, id: c.libraryId || c.ownerId ? `c${Date.now()}-${i}` : c.id };
    }),
  };
}

/** Criar mesa: nome, capa e senha opcional. Quem cria vira o mestre. */
export function CreateTableModal({ onClose, onCreated, imported }: { onClose: () => void; onCreated: (t: TableSummary) => void; imported?: ImportedTable }) {
  const [name, setName] = useState((imported?.name ?? '').slice(0, MAX_NAME));
  const [cover, setCover] = useState<string | null>(null);
  const [usePassword, setUsePassword] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const table = await api<TableSummary>('/tables', {
        method: 'POST',
        body: { name, coverImage: cover, ...(usePassword ? { password } : {}) },
      });
      if (imported) {
        await api(`/tables/${table.id}/state`, { method: 'PUT', body: await uploadEmbeddedImages(asNewTable(imported.state)) });
      }
      onCreated(table);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Modal title={imported ? 'Importar mesa' : 'Nova mesa'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-5">
        {imported && (
          <p className="text-xs text-gray-400 bg-fantasy-900 border border-fantasy-700 rounded-sm px-3 py-2">
            A mesa nova vem com o mapa, as paredes, as áreas e os tokens do mestre de <b className="text-gray-200">{imported.fileName}</b>. Tokens que eram entregues a jogadores entram sem dono: entregue de novo depois que eles entrarem.
          </p>
        )}
        <div>
          <label className={label} htmlFor="table-name">Nome</label>
          <input id="table-name" className={input} value={name} onChange={e => setName(e.target.value)} maxLength={MAX_NAME} placeholder="Ex.: A Maldição de Strahd" autoFocus />
        </div>
        <CoverPicker value={cover} name={name} onChange={setCover} />
        <div>
          <label className="flex items-center gap-2 text-sm text-gray-300 cursor-pointer">
            <input type="checkbox" checked={usePassword} onChange={e => setUsePassword(e.target.checked)} className="accent-zinc-300" />
            Pedir senha para entrar
          </label>
          {usePassword && (
            <input className={`${input} mt-2`} type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Mínimo de 4 caracteres" autoComplete="new-password" />
          )}
          <p className="text-[13.5px] phone:text-[12.5px] text-gray-500 leading-snug mt-2">Sem senha, entra quem tiver o link. Com senha, precisa dos dois.</p>
        </div>
        <ErrorText>{error}</ErrorText>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className={btn.ghost} onClick={onClose}>Cancelar</button>
          <button className={btn.primary} disabled={busy || !name.trim() || (usePassword && password.length < 4)}>
            {busy ? (imported ? 'Importando…' : 'Criando…') : (imported ? 'Importar mesa' : 'Criar mesa')}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Configurações da mesa (só o mestre): nome, capa, senha, convite, jogadores e apagar. */
export function TableSettingsModal({ tableId, onClose, onChanged, onDeleted }: {
  tableId: string;
  onClose: () => void;
  onChanged: () => void;
  onDeleted: () => void;
}) {
  const [table, setTable] = useState<TableDetail | null>(null);
  const [name, setName] = useState('');
  const [cover, setCover] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [editingPassword, setEditingPassword] = useState(false);
  const [copied, setCopied] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = () =>
    api<TableDetail>(`/tables/${tableId}`).then(t => {
      setTable(t);
      setName(t.name.slice(0, MAX_NAME));
      setCover(t.coverImage);
    });

  useEffect(() => { load().catch(err => setError(errorMessage(err))); }, [tableId]);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      await load();
      onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const saveBasics = () => run(() => api(`/tables/${tableId}`, { method: 'PATCH', body: { name, coverImage: cover } }));
  const savePassword = () => run(async () => {
    await api(`/tables/${tableId}`, { method: 'PATCH', body: { password: newPassword } });
    setNewPassword('');
    setEditingPassword(false);
  });
  const removePassword = () => run(() => api(`/tables/${tableId}`, { method: 'PATCH', body: { password: null } }));
  const toggleVision = () => run(() => api(`/tables/${tableId}`, { method: 'PATCH', body: { visionEnabled: !table?.visionEnabled } }));
  const newInvite = () => run(() => api(`/tables/${tableId}/invite`, { method: 'POST' }));
  const kick = (userId: string) => run(() => api(`/tables/${tableId}/members/${userId}`, { method: 'DELETE' }));

  const copyLink = async () => {
    if (!table?.inviteCode) return;
    await navigator.clipboard.writeText(inviteLink(table.inviteCode));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const deleteTable = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      window.setTimeout(() => setConfirmDelete(false), 4000);
      return;
    }
    setBusy(true);
    try {
      await api(`/tables/${tableId}`, { method: 'DELETE' });
      onDeleted();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  /** Exportar: baixa a mesa inteira (mapa, tokens com as fichas, paredes, áreas e chat) num .json. */
  const exportTable = () => run(async () => {
    const state = await api<TableState>(`/tables/${tableId}/state`);
    const gmIds = new Set((table?.members ?? []).filter(m => m.role === 'GM').map(m => m.id));
    // O nome vai junto: ao importar no hub, a mesa nova já vem com ele.
    const blob = new Blob([JSON.stringify({ name: table?.name, ...forExport(state, gmIds) }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(table?.name ?? 'mesa').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'mesa'}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  const basicsChanged = table && (name.trim() !== table.name || cover !== table.coverImage);

  return (
    <Modal title="Configurações da mesa" onClose={onClose} wide>
      {!table ? (
        error ? <ErrorText>{error}</ErrorText> : <p className="text-sm text-gray-500">Carregando…</p>
      ) : (
        <div className="space-y-7 phone:space-y-5">
          {/* Convite primeiro: é o que o mestre mais procura depois de criar. */}
          <section>
            <span className={label}>Link de convite</span>
            <div className="flex gap-2">
              <input className={`${input} font-mono text-xs`} readOnly value={table.inviteCode ? inviteLink(table.inviteCode) : ''} onFocus={e => e.target.select()} />
              <button className={btn.primary} onClick={copyLink}>{copied ? <><Check size={14} /> Copiado</> : <><Copy size={14} /> Copiar</>}</button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 mt-2">
              <p className="flex-1 basis-56 text-[13.5px] phone:text-[12.5px] text-gray-500 leading-snug">Mande no Discord. Quem abrir entra como jogador{table.hasPassword ? ', depois de digitar a senha' : ''}.</p>
              <button className={`${btn.text} inline-flex items-center gap-1 shrink-0`} onClick={newInvite} disabled={busy} title="O link atual para de funcionar">
                <RefreshCw size={12} /> Gerar novo link
              </button>
            </div>
          </section>

          <section className="grid sm:grid-cols-2 gap-5">
            <div className="space-y-4">
              <div>
                <label className={label} htmlFor="settings-name">Nome</label>
                <input id="settings-name" className={input} value={name} onChange={e => setName(e.target.value)} maxLength={MAX_NAME} />
              </div>
              <div>
                <span className={label}>Senha</span>
                {editingPassword ? (
                  <div className="flex gap-2">
                    <input className={input} type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} placeholder="Nova senha" autoComplete="new-password" autoFocus />
                    <button className={btn.primary} onClick={savePassword} disabled={busy || newPassword.length < 4}>Salvar</button>
                  </div>
                ) : (
                  <div className="flex items-center gap-3">
                    <span className="inline-flex items-center gap-1.5 text-sm text-gray-300">
                      {table.hasPassword ? <><Lock size={14} /> Com senha</> : <><Unlock size={14} /> Só o link</>}
                    </span>
                    <button className={btn.text} onClick={() => setEditingPassword(true)}>{table.hasPassword ? 'Trocar' : 'Definir senha'}</button>
                    {table.hasPassword && <button className={btn.text} onClick={removePassword} disabled={busy}>Remover</button>}
                  </div>
                )}
                {editingPassword && <button className={`${btn.text} mt-2`} onClick={() => { setEditingPassword(false); setNewPassword(''); }}>Cancelar</button>}
              </div>
              <div>
                <span className={label}>Penumbra</span>
                <label className="flex items-start gap-3 cursor-pointer select-none">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={table.visionEnabled}
                    onClick={toggleVision}
                    disabled={busy}
                    className={`mt-0.5 relative w-9 h-5 shrink-0 rounded-full transition-colors ${table.visionEnabled ? 'bg-fantasy-accent' : 'bg-fantasy-700'}`}
                  >
                    <span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-fantasy-900 transition-transform ${table.visionEnabled ? 'translate-x-4' : ''}`} />
                  </button>
                  <span className="text-[13.5px] phone:text-[12.5px] text-gray-400 leading-snug">
                    {table.visionEnabled
                      ? 'Ligada: cada jogador vê só o que o grupo enxerga (paredes bloqueiam). Dia e noite se trocam na aba Mestre, dentro da mesa.'
                      : 'Desligada: todo mundo vê o mapa inteiro e todos os tokens.'}
                  </span>
                </label>
              </div>
            </div>
            <CoverPicker value={cover} name={name} onChange={setCover} />
          </section>
          {basicsChanged && (
            <div className="flex justify-end -mt-3">
              <button className={btn.primary} onClick={saveBasics} disabled={busy || !name.trim()}>Salvar nome e capa</button>
            </div>
          )}

          <section>
            <span className={label}>Pessoas na mesa ({table.members.length})</span>
            <ul className="divide-y divide-fantasy-700 border border-fantasy-700 rounded-sm">
              {table.members.map(m => (
                <li key={m.id} className="flex items-center gap-3 px-3 py-2.5 phone:py-2">
                  <UserAvatar name={m.displayName} url={m.avatarUrl} size={28} />
                  <span className="flex-1 text-sm phone:text-[13.5px] text-gray-200 truncate">{memberName(m)}{m.nickname && <span className="text-gray-500 italic"> · conta {m.displayName}</span>}</span>
                  {m.role === 'GM' ? (
                    <span className="text-[12.5px] font-bold uppercase tracking-wider text-fantasy-accent">Mestre</span>
                  ) : (
                    <button className={`${btn.text} inline-flex items-center gap-1 hover:text-red-400`} onClick={() => kick(m.id)} disabled={busy}>
                      <UserMinus size={13} /> Remover
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>

          <section>
            <span className={label}>Arquivo da mesa</span>
            <div className="border border-fantasy-700 rounded-sm p-3 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
                <p className="flex-1 basis-60 text-[13.5px] phone:text-[12.5px] text-gray-500 leading-snug">Baixa o mapa, as paredes, as áreas e os tokens do mestre (sem os personagens dos jogadores e sem o chat). Para abrir de novo, use "Importar" em Suas mesas.</p>
                <button className={`${btn.ghost} shrink-0 phone:!py-1.5 phone:!text-[14px]`} onClick={exportTable} disabled={busy}><FileDown size={14} /> Exportar</button>
              </div>
            </div>
          </section>

          <ErrorText>{error}</ErrorText>

          <section className="pt-5 phone:pt-4 border-t border-fantasy-700 flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
            <p className="flex-1 basis-60 text-[13.5px] phone:text-[12.5px] text-gray-500 leading-snug">Apagar a mesa remove o mapa, os tokens e o chat para todos. Não tem volta.</p>
            <button className={`${btn.danger} shrink-0 phone:!py-1.5 phone:!text-[14px]`} onClick={deleteTable} disabled={busy}>
              <Trash2 size={14} /> {confirmDelete ? 'Confirmar: apagar' : 'Apagar mesa'}
            </button>
          </section>
        </div>
      )}
    </Modal>
  );
}
