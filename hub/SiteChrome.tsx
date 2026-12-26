import React, { useEffect, useState } from 'react';
import { Assinatura } from '../components/Assinatura';
import { Nome } from '../components/Nome';
import { api, Me } from '../lib/api';
import { ArrowLeft } from 'lucide-react';
import { navigate } from '../lib/router';

/**
 * Cabeçalho e rodapé das páginas públicas (início, termos, privacidade e entrada), para todas terem a mesma cara.
 * O estilo fica em index.css, no bloco .inicio.
 */

/** Para onde vão os botões de entrar: quem já entrou vai para as mesas; senão, direto para o Discord
 *  (ou para a tela de entrada, se o Discord não estiver configurado neste servidor). */
export function useEntrar(me: Me | null | undefined) {
  const [discord, setDiscord] = useState<boolean | null>(null);
  useEffect(() => {
    if (me) return;
    api<{ discord: boolean }>('/auth/config').then(c => setDiscord(c.discord)).catch(() => setDiscord(false));
  }, [me]);
  if (me) return { logado: true, href: '/mesas', onClick: (e: React.MouseEvent) => { e.preventDefault(); navigate('/mesas'); } };
  if (discord) return { logado: false, href: '/api/auth/discord?next=%2Fmesas', onClick: undefined };
  return { logado: false, href: '/entrar', onClick: (e: React.MouseEvent) => { e.preventDefault(); navigate('/entrar'); } };
}

const ir = (to: string) => (e: React.MouseEvent) => { e.preventDefault(); navigate(to); };

/** voltar: no lugar do botão de entrar, um "Voltar" com seta que leva a este endereço (termos e privacidade:
 *  sempre a página inicial; novidades: de onde a pessoa entrou na aba). */
export function SiteHeader({ me, children, semEntrar, voltar }: { me: Me | null | undefined; children?: React.ReactNode; semEntrar?: boolean; voltar?: string }) {
  const entrar = useEntrar(me);
  return (
    <header>
      <a href="/" onClick={ir('/')} className="no-underline" aria-label="Penumbra, página inicial"><Nome texto="Penumbra" className="inicio-logo" /></a>
      <nav aria-label="Navegação do site">
        {children}
        {voltar && <a href={voltar} onClick={ir(voltar)} className="voltar inline-flex items-center gap-1.5"><ArrowLeft size={17} aria-hidden /> Voltar</a>}
        {!semEntrar && !voltar && <a className="entrar" href={entrar.href} onClick={entrar.onClick}>{entrar.logado ? 'Minhas mesas' : 'Entrar'}</a>}
      </nav>
    </header>
  );
}

/** creditos: crédito das pinturas dos retratos, só onde elas aparecem (a página inicial).
 *  atual: a página aberta, cujo link some do rodapé (nos termos não aparece "Termos de uso"). */
export function SiteFooter({ creditos, atual }: { creditos?: boolean; atual?: string }) {
  return (
    <footer>
      <a href="/" onClick={ir('/')} className="no-underline" aria-label="Penumbra, página inicial"><Nome texto="Penumbra" className="inicio-logo pe" /></a>
      <span className="links">
        {creditos && <span className="credito">Retratos: Millais, Burne-Jones e Redon (domínio público)</span>}
        {atual !== '/termos' && <a href="/termos" onClick={ir('/termos')}>Termos de uso</a>}
        {atual !== '/privacidade' && <a href="/privacidade" onClick={ir('/privacidade')}>Privacidade</a>}
      </span>
      <Assinatura className="dedica" />
    </footer>
  );
}
