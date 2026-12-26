import React, { useRef, useState } from 'react';
import { Camera, Loader2, Trash2 } from 'lucide-react';
import { api, Me } from '../lib/api';
import { shrinkImage, uploadImage } from '../lib/images';
import { btn, ErrorText, errorMessage, input, label, UserAvatar } from './ui';
import { canCrop, ImageCropper } from '../components/ImageCropper';
import { AccountSection, SoundSection, TableSection } from './ProfileSettings';

/**
 * Perfil da conta: o nome e a foto que aparecem para o mestre e para os outros jogadores
 * (na lista de pessoas da mesa, no hub). O nome e a foto de cada personagem ficam na ficha dele.
 * Embaixo, os sons e as opções da mesa deste navegador, e a conta (sair de todos, excluir).
 */
export function ProfilePage({ me, onSaved, onGone }: { me: Me; onSaved: (me: Me) => void; onGone: () => void }) {
  const [name, setName] = useState(me.displayName);
  const [avatar, setAvatar] = useState<string | null>(me.avatarUrl);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const changed = name.trim() !== me.displayName || avatar !== me.avatarUrl;

  const [cropFile, setCropFile] = useState<File | null>(null);
  const send = async (blob: Blob) => {
    setUploading(true);
    setError('');
    try {
      setAvatar(await uploadImage(blob));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setUploading(false);
    }
  };
  // Foto escolhida: primeiro o recorte (quadrado, guia redonda); GIF vai direto.
  const pickPhoto = async (file: File | undefined) => {
    if (!file) return;
    if (canCrop(file)) setCropFile(file);
    else {
      try { await send(await shrinkImage(file, 256)); } catch (err) { setError(errorMessage(err)); }
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const updated = await api<Me>('/auth/me', { method: 'PATCH', body: { displayName: name.trim(), avatarUrl: avatar } });
      onSaved(updated);
      setSaved(true);
      window.setTimeout(() => setSaved(false), 2000);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="max-w-xl mx-auto px-6 py-10 phone:px-4 phone:py-5">
      <h1 className="hub-titulo">Seu perfil</h1>
      <p className="hub-sub">
        Como você aparece para o mestre e para os outros jogadores. O nome e a foto dos seus personagens ficam na ficha de cada um.
      </p>

      <div className="mt-8 space-y-6 phone:mt-5 phone:space-y-4">
      <form onSubmit={save} className="madeira cantos relative border border-fantasy-600 rounded-sm p-6 phone:p-4 shadow-[0_14px_32px_-6px_rgba(0,0,0,0.9)]">
        {/* Mesmo título dos outros quadros (Section, em ProfileSettings). */}
        <h2 className="text-[23px] phone:text-[21px] text-[#efe5d0]">Foto e nome</h2>
        <div className="mt-5 phone:mt-3 flex flex-col sm:flex-row gap-6 phone:gap-4">
          {/* Foto: clicar troca (o selo de câmera mostra que dá); remover fica logo embaixo. */}
          <div className="flex flex-col items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              className="relative group rounded-full outline-none focus-visible:ring-2 focus-visible:ring-fantasy-accent"
              title="Trocar foto"
              aria-label="Trocar foto"
            >
              <UserAvatar name={name || me.displayName} url={avatar} size={96} />
              <span className="absolute inset-0 rounded-full bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity" />
              <span className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-fantasy-800 border border-fantasy-500 text-fantasy-accent flex items-center justify-center shadow group-hover:text-white transition-colors">
                {uploading ? <Loader2 size={15} className="animate-spin" /> : <Camera size={15} />}
              </span>
            </button>
            {avatar && !uploading && (
              <button type="button" className={`${btn.text} flex items-center gap-1`} onClick={() => setAvatar(null)}>
                <Trash2 size={12} /> Remover
              </button>
            )}
          </div>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={e => { pickPhoto(e.target.files?.[0]); e.target.value = ''; }} />
          {cropFile && (
            <ImageCropper
              file={cropFile}
              options={{ aspect: 1, width: 256, round: true, title: 'Ajustar foto de perfil' }}
              onCancel={() => setCropFile(null)}
              onDone={blob => { setCropFile(null); void send(blob); }}
            />
          )}

          <div className="flex-1 min-w-0">
            <label className={label} htmlFor="profile-name">Nome</label>
            <input id="profile-name" className={input} value={name} onChange={e => setName(e.target.value)} maxLength={40} />
            <ErrorText>{error}</ErrorText>
            <div className="mt-4 flex items-center justify-end gap-3">
              {saved && <span className="text-[13px] text-gray-400">Salvo.</span>}
              <button className={btn.primary} disabled={busy || uploading || !changed || name.trim().length < 2}>Salvar</button>
            </div>
          </div>
        </div>
      </form>
      <SoundSection />
      <TableSection />
      <AccountSection onGone={onGone} />
      </div>
    </main>
  );
}
