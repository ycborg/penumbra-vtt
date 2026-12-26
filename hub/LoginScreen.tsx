import React, { useEffect, useState } from 'react';
import { Lock, Users } from 'lucide-react';
import { Assinatura } from '../components/Assinatura';
import { Nome } from '../components/Nome';
import { api, ApiError, type InvitePreview } from '../lib/api';
import { navigate } from '../lib/router';
import { SiteHeader } from './SiteChrome';
import { btn, Cover, ErrorText, errorMessage, input } from './ui';

/** Logo do Discord (marca oficial, usada só no botão de login). */
const DiscordMark = () => (
  <svg width="18" height="14" viewBox="0 0 71 55" aria-hidden="true" fill="currentColor">
    <path d="M60.1 4.9A58.5 58.5 0 0 0 45.6.4a.2.2 0 0 0-.2.1 40.8 40.8 0 0 0-1.8 3.7 54 54 0 0 0-16.2 0A37.4 37.4 0 0 0 25.5.5a.2.2 0 0 0-.2-.1A58.4 58.4 0 0 0 10.8 4.9a.2.2 0 0 0-.1.1C1.5 18.7-1 32.2.3 45.5v.2a58.8 58.8 0 0 0 17.7 9 .2.2 0 0 0 .3-.1 42 42 0 0 0 3.6-5.9.2.2 0 0 0-.1-.3 38.7 38.7 0 0 1-5.5-2.6.2.2 0 0 1 0-.4l1.1-.9a.2.2 0 0 1 .2 0 42 42 0 0 0 35.6 0 .2.2 0 0 1 .2 0l1.1.9a.2.2 0 0 1 0 .4 36.3 36.3 0 0 1-5.5 2.6.2.2 0 0 0-.1.3 47.2 47.2 0 0 0 3.6 5.9.2.2 0 0 0 .3.1 58.6 58.6 0 0 0 17.7-9 .2.2 0 0 0 .1-.2c1.5-15.3-2.5-28.7-10.6-40.5a.2.2 0 0 0-.1-.1ZM23.7 37.3c-3.5 0-6.4-3.2-6.4-7.2s2.8-7.2 6.4-7.2c3.6 0 6.5 3.3 6.4 7.2 0 4-2.8 7.2-6.4 7.2Zm23.6 0c-3.5 0-6.4-3.2-6.4-7.2s2.8-7.2 6.4-7.2c3.6 0 6.5 3.3 6.4 7.2 0 4-2.8 7.2-6.4 7.2Z" />
  </svg>
);

/** Textos fixos dos códigos que o servidor manda em "?erro=". Nunca se mostra texto vindo da barra de endereço. */
const ERROS_LOGIN: Record<string, string> = {
  cancelado: 'Login cancelado no Discord.',
  expirado: 'O login expirou. Tente de novo.',
  recusado: 'O Discord recusou o login. Tente de novo.',
  conta: 'Não foi possível ler sua conta do Discord.',
  desligado: 'Login com Discord ainda não configurado.',
  falha: 'Não foi possível entrar agora. Tente de novo.',
};
const erroDoEndereco = () => {
  const codigo = new URLSearchParams(window.location.search).get('erro');
  if (codigo === null) return '';
  return Object.prototype.hasOwnProperty.call(ERROS_LOGIN, codigo) ? ERROS_LOGIN[codigo] : ERROS_LOGIN.falha;
};

/** O convite que se quer aceitar, lido do "next" (/convite/CÓDIGO). */
const codigoDoConvite = (next: string) => /^\/convite\/([\w-]{8,64})\/?$/.exec(next)?.[1] ?? null;

/**
 * Tela de entrada: um cartão com o que se vai abrir (o convite, com a mesa) e o botão do Discord, e ao lado
 * uma explicação curta do Penumbra para quem chegou por um link e nunca ouviu falar dele.
 */
export function LoginScreen({ next, onLoggedIn }: { next: string; onLoggedIn: () => void }) {
  const [config, setConfig] = useState<{ discord: boolean; devLogin: boolean } | null>(null);
  const [devName, setDevName] = useState('');
  const [error, setError] = useState(erroDoEndereco);
  const [busy, setBusy] = useState(false);
  const codigo = codigoDoConvite(next);
  const [convite, setConvite] = useState<InvitePreview | null>(null);
  const [conviteErro, setConviteErro] = useState('');
  /** Só 400/404 significam "convite acabou"; rede, 500 e 429 são problema passageiro e o convite segue valendo. */
  const [conviteAcabou, setConviteAcabou] = useState(false);

  useEffect(() => {
    api<{ discord: boolean; devLogin: boolean }>('/auth/config')
      .then(setConfig)
      .catch(() => setError('Não foi possível falar com o servidor.'));
    // Tira o "?erro=" da barra de endereço depois de mostrar.
    if (window.location.search) window.history.replaceState(null, '', window.location.pathname);
  }, []);

  useEffect(() => {
    if (!codigo) return;
    api<InvitePreview>(`/invites/${encodeURIComponent(codigo)}`)
      .then(setConvite)
      .catch(err => {
        setConviteErro(errorMessage(err));
        setConviteAcabou(err instanceof ApiError && (err.status === 400 || err.status === 404));
      });
  }, [codigo]);

  const devLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/auth/dev-login', { method: 'POST', body: { name: devName } });
      onLoggedIn();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  // Convite que não existe mais: entrar leva às mesas, não ao convite quebrado.
  const destino = codigo && conviteAcabou ? '/mesas' : next;
  const ir = (para: string) => (e: React.MouseEvent) => { e.preventDefault(); navigate(para); };

  let cabeca: React.ReactNode;
  if (codigo && conviteErro && !conviteAcabou) {
    cabeca = (
      <>
        <p className="entrada-rotulo">Convite</p>
        <h1 className="entrada-titulo">Não deu para abrir o convite agora</h1>
        <p className="entrada-texto">{conviteErro} Você ainda pode entrar e tentar de novo.</p>
      </>
    );
  } else if (codigo && conviteAcabou) {
    cabeca = (
      <>
        <p className="entrada-rotulo">Convite</p>
        <h1 className="entrada-titulo">Convite indisponível</h1>
        <p className="entrada-texto">{conviteErro} Peça um link novo ao mestre da mesa.</p>
      </>
    );
  } else if (codigo) {
    cabeca = (
      <>
        <p className="entrada-rotulo">Você foi convidado para</p>
        {convite ? (
          <>
            <h1 className="entrada-titulo"><Nome texto={convite.name} /></h1>
            <p className="entrada-meta">
              <span>Mestre: {convite.ownerName}</span>
              <span className="inline-flex items-center gap-1.5"><Users size={15} aria-hidden /> {convite.memberCount} {convite.memberCount === 1 ? 'pessoa' : 'pessoas'}</span>
              {convite.hasPassword && <span className="inline-flex items-center gap-1.5"><Lock size={14} aria-hidden /> Com senha</span>}
            </p>
          </>
        ) : (
          <p className="entrada-texto">Carregando convite…</p>
        )}
      </>
    );
  } else {
    cabeca = (
      <>
        <h1 className="entrada-titulo">Entrar</h1>
        <p className="entrada-texto">
          {next.startsWith('/mesa/') ? 'Entre com sua conta do Discord para abrir esta mesa.' : 'Use sua conta do Discord. Não precisa criar cadastro.'}
        </p>
      </>
    );
  }

  return (
    <div className="inicio flex flex-col">
      <div className="inicio-caixa w-full"><SiteHeader me={null} semEntrar /></div>
      <main className="flex-1 inicio-caixa w-full flex items-center py-10 phone:py-6">
        <div className="entrada animate-fade-in">
          <div className="entrada-cartao madeira cantos relative">
            {codigo && convite && <Cover src={convite.coverImage} name={convite.name} className="w-full aspect-video" />}
            <div className="p-6 phone:p-5">
              {cabeca}
              <div className="mt-5 space-y-3">
                {config?.discord ? (
                  <a href={`/api/auth/discord?next=${encodeURIComponent(destino)}`} className="inicio-botao gap-3 w-full">
                    <DiscordMark /> {codigo && convite ? 'Entrar com Discord e aceitar' : 'Entrar com Discord'}
                  </a>
                ) : config && (
                  <p className="entrada-texto border border-[#3a3229] p-3">O login com Discord ainda não foi configurado neste servidor.</p>
                )}
                {config?.devLogin && (
                  <form onSubmit={devLogin} className="pt-4 border-t border-[#3a3229]">
                    <p className="entrada-rotulo mb-2">Conta de teste (só em desenvolvimento)</p>
                    <div className="flex gap-2">
                      <input className={input} placeholder="Nome" value={devName} onChange={e => setDevName(e.target.value)} />
                      <button className={btn.ghost} disabled={busy || devName.trim().length < 2}>Entrar</button>
                    </div>
                  </form>
                )}
                <ErrorText>{error}</ErrorText>
              </div>
              <p className="entrada-lei">
                Ao entrar você concorda com os <a href="/termos" onClick={ir('/termos')}>termos de uso</a> e
                a <a href="/privacidade" onClick={ir('/privacidade')}>política de privacidade</a>.
              </p>
            </div>
          </div>

          <div className="entrada-sobre">
            <h2>Mesa virtual de RPG, no navegador</h2>
            <p>O mestre monta o mapa e você joga daqui mesmo, no computador ou no celular.</p>
            <ul>
              <li>Grátis, sem plano pago</li>
              <li>Nada para instalar</li>
              <li>Sua conta é a do Discord</li>
            </ul>
            <a href="/" onClick={ir('/')}>Conhecer o Penumbra</a>
          </div>
        </div>
      </main>
      <p className="entrada-assinatura"><Assinatura /></p>
    </div>
  );
}
