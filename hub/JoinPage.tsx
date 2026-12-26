import React, { useEffect, useState } from 'react';
import { Nome } from '../components/Nome';
import { ArrowLeft, Lock, Users } from 'lucide-react';
import { api, ApiError, InvitePreview, type Me } from '../lib/api';
import { navigate } from '../lib/router';
import { btn, Cover, ErrorText, errorMessage, input, label } from './ui';

/** Quem abre o link de convite cai aqui: vê a mesa e confirma a entrada (com senha, se houver). */
export function JoinPage({ code, me }: { code: string; me: Me }) {
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [password, setPassword] = useState('');
  /** Nome nesta mesa. Começa com o nome da conta; pode trocar agora ou depois, no chat. */
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notFound, setNotFound] = useState('');
  /** Falha passageira (rede, servidor, muitas tentativas): o convite pode estar valendo. */
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    setLoadError('');
    setNotFound('');
    api<InvitePreview>(`/invites/${encodeURIComponent(code)}`)
      .then(setPreview)
      .catch(err => {
        if (err instanceof ApiError && (err.status === 400 || err.status === 404)) setNotFound(errorMessage(err));
        else setLoadError(errorMessage(err));
      });
  }, [code]);

  const join = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { tableId } = await api<{ tableId: string }>(`/invites/${encodeURIComponent(code)}/join`, {
        method: 'POST',
        body: { ...(preview?.hasPassword ? { password } : {}) },
      });
      navigate(`/mesa/${tableId}`, true);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  const voltar = (e: React.MouseEvent) => { e.preventDefault(); navigate('/mesas'); };

  return (
    <main className="inicio-caixa py-10 phone:py-5">
      <div className="mx-auto w-full max-w-md animate-fade-in">
        <a href="/mesas" onClick={voltar} className="hub-voltar"><ArrowLeft size={17} aria-hidden /> Suas mesas</a>

        {notFound ? (
          <div className="madeira cantos relative border border-fantasy-600 rounded-sm p-8 text-center">
            <h1 className="text-[26px] text-[#efe5d0]">Convite indisponível</h1>
            <p className="text-[16px] text-[#b8ad9b] mt-2">{notFound}</p>
            <p className="text-[15px] text-[#8f8574] mt-4">Peça um link novo ao mestre da mesa.</p>
          </div>
        ) : loadError ? (
          <div className="madeira cantos relative border border-fantasy-600 rounded-sm p-8 text-center">
            <h1 className="text-[26px] text-[#efe5d0]">Não deu para abrir o convite</h1>
            <p className="text-[16px] text-[#b8ad9b] mt-2">{loadError}</p>
            <p className="text-[15px] text-[#8f8574] mt-4">O convite pode estar valendo. Tente de novo em instantes.</p>
          </div>
        ) : !preview ? (
          <p className="text-[16px] text-[#b8ad9b] text-center">Carregando convite…</p>
        ) : (
          <div className="madeira cantos relative border border-fantasy-600 rounded-sm overflow-hidden shadow-2xl">
            <Cover src={preview.coverImage} name={preview.name} className="w-full aspect-video" />
            <div className="p-6 phone:p-5">
              <p className="text-[13px] uppercase tracking-[0.14em] text-[#b09a6a]">Convite para a mesa</p>
              <h1 className="text-[30px] phone:text-[26px] leading-tight text-[#efe5d0] mt-1"><Nome texto={preview.name} /></h1>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[15px] text-[#b8ad9b]">
                <span>Mestre: {preview.ownerName}</span>
                <span className="inline-flex items-center gap-1.5"><Users size={15} aria-hidden /> {preview.memberCount} {preview.memberCount === 1 ? 'pessoa' : 'pessoas'}</span>
                {preview.hasPassword && <span className="inline-flex items-center gap-1.5"><Lock size={14} aria-hidden /> Com senha</span>}
              </div>

              {preview.alreadyMember ? (
                <button className={`${btn.primary} w-full mt-6`} onClick={() => navigate(`/mesa/${preview.tableId}`, true)}>
                  Você já está nesta mesa: abrir
                </button>
              ) : (
                <form onSubmit={join} className="mt-6 space-y-3">
                  {/* No chat você entra com o nome da conta; depois dá para falar como um dos seus tokens. */}
                  {preview.hasPassword && (
                    <div>
                      <label className={label} htmlFor="join-password">Senha da mesa</label>
                      <input id="join-password" className={input} type="password" value={password} onChange={e => setPassword(e.target.value)} autoFocus autoComplete="off" />
                    </div>
                  )}
                  <button className={`${btn.primary} w-full`} disabled={busy || (preview.hasPassword && !password)}>
                    {busy ? 'Entrando…' : 'Entrar como jogador'}
                  </button>
                  <ErrorText>{error}</ErrorText>
                </form>
              )}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
