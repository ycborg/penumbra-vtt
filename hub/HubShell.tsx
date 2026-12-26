import React from 'react';
import { Nome } from '../components/Nome';
import { Vela } from '../components/Vela';
import { LogOut } from 'lucide-react';
import { api, Me } from '../lib/api';
import { useTemNovidade } from '../lib/novidades';
import { navigate, usePath } from '../lib/router';
import { UserAvatar } from './ui';

/**
 * Moldura das páginas do hub, com a cara da página inicial (classe .hub em index.css): marca, abas (Mesas,
 * Personagens, Novidades) e a conta. No celular as abas descem para uma linha própria, dividindo a largura.
 */
export function HubShell({ me, onLogout, children }: { me: Me; onLogout: () => void; children: React.ReactNode }) {
  const path = usePath();
  const novo = useTemNovidade(true);
  const logout = async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    onLogout();
  };
  const ir = (to: string) => (e: React.MouseEvent) => { e.preventDefault(); navigate(to); };
  const aba = (to: string, text: string, extra?: React.ReactNode) => {
    const on = path.startsWith(to);
    return (
      <a href={to} onClick={ir(to)} aria-current={on ? 'page' : undefined} className={on ? 'on' : undefined}>
        <span className="relative">{text}{extra}</span>
      </a>
    );
  };

  return (
    <div className="hub h-dvh overflow-y-auto">
      <Vela fraca fixa />
      <header className="hub-topo">
        {/* Mesma caixa e mesma altura do cabeçalho da página inicial: a marca não se mexe ao trocar de página. */}
        <div className="inicio-caixa flex flex-wrap items-center justify-between gap-x-10">
          <a href="/" onClick={ir('/')} title="Página inicial" className="hub-logo"><Nome texto="Penumbra" className="inicio-logo" /></a>
          <nav className="hub-abas" aria-label="Seções">
            {aba('/mesas', 'Mesas')}
            {aba('/personagens', 'Personagens')}
            {aba('/hub/novidades', 'Novidades', novo && <span className="selo-novo"><span className="sr-only"> (há novidades)</span></span>)}
          </nav>
          <div className="hub-conta">
            <a href="/perfil" onClick={ir('/perfil')} className={path === '/perfil' ? 'on' : undefined} title="Seu perfil">
              <UserAvatar name={me.displayName} url={me.avatarUrl} size={32} />
              <span className="nome-conta">{me.displayName}</span>
            </a>
            <button onClick={logout} title="Sair da conta" aria-label="Sair da conta"><LogOut size={16} /> <span className="sair">Sair</span></button>
          </div>
        </div>
      </header>
      {/* relative sem z-index: fica acima da vela sem prender os modais abaixo do cabeçalho. */}
      <div className="relative">{children}</div>
    </div>
  );
}
