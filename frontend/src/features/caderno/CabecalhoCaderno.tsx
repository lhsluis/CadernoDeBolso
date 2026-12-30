import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarraVisoes, BotaoHoje, type Visao } from '../../components/caderno/BarraVisoes';
import { BuscaAtividades } from './dialogos/BuscaAtividades';
import type { AlvoBusca } from './useCentralizarItem';
import { InstalarNoMenu } from '../pwa/InstalarNoMenu';
import { SinoNotificacoes } from '../notificacoes/SinoNotificacoes';
import './CadernoPage.css';

export interface CabecalhoCadernoProps {
  visao: Visao;
  onMudar: (visao: Visao) => void;
  onAdicionar: () => void;
  onHoje: () => void;
  hojeDesabilitado: boolean;
  onAbrirDia: (alvo: AlvoBusca) => void;
  /** Convites só aparecem para o administrador. */
  admin: boolean;
  onCategorias: () => void;
  /** Mostrar feriados (guardado por conta no aparelho). */
  feriadosLigados: boolean;
  onAlternarFeriados: () => void;
  /** Link da prévia de impressão, com a visão e a data atuais. */
  hrefImprimir: string;
  onSair: () => void;
}

/**
 * Barra única da página do caderno: marca, busca, visões, Hoje, "+" e o menu Conta.
 * No celular, a busca abre por um ícone e as visões ficam na barra de baixo (como antes).
 */
export function CabecalhoCaderno({
  visao,
  onMudar,
  onAdicionar,
  onHoje,
  hojeDesabilitado,
  onAbrirDia,
  admin,
  onCategorias,
  feriadosLigados,
  onAlternarFeriados,
  hrefImprimir,
  onSair,
}: CabecalhoCadernoProps) {
  const [buscaAberta, setBuscaAberta] = useState(false);

  return (
    <header className="caderno-topo">
      <Link to="/" className="caderno-topo__marca">
        {/* alt vazio: o nome ao lado já identifica o link */}
        <img className="caderno-topo__logo" src="/logo-pequena.webp" alt="" width={123} height={144} />
        <h1 className="caderno-topo__nome">Caderno de Bolso</h1>
      </Link>

      <button
        type="button"
        className="caderno-topo__lupa"
        aria-label={buscaAberta ? 'Fechar busca' : 'Buscar atividades'}
        aria-expanded={buscaAberta}
        aria-controls="caderno-busca"
        onClick={() => setBuscaAberta((aberta) => !aberta)}
      >
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
          <circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
          <line x1="15.5" y1="15.5" x2="21" y2="21" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>

      <div id="caderno-busca" className="caderno-topo__busca" data-aberta={buscaAberta ? 'true' : 'false'}>
        <BuscaAtividades onAbrirDia={onAbrirDia} />
      </div>

      <BotaoHoje className="caderno-topo__hoje" onIr={onHoje} desabilitado={hojeDesabilitado} />

      <div className="caderno-topo__visoes">
        <BarraVisoes
          visao={visao}
          onMudar={onMudar}
          onAdicionar={onAdicionar}
          onHoje={onHoje}
          hojeDesabilitado={hojeDesabilitado}
          mostrarHoje={false}
        />
      </div>

      <SinoNotificacoes />

      <MenuConta admin={admin} onCategorias={onCategorias} feriadosLigados={feriadosLigados} onAlternarFeriados={onAlternarFeriados} hrefImprimir={hrefImprimir} onSair={onSair} />
    </header>
  );
}

function MenuConta({ admin, onCategorias, feriadosLigados, onAlternarFeriados, hrefImprimir, onSair }: Pick<CabecalhoCadernoProps, 'admin' | 'onCategorias' | 'feriadosLigados' | 'onAlternarFeriados' | 'hrefImprimir' | 'onSair'>) {
  const [aberto, setAberto] = useState(false);
  const idMenu = useId();
  const area = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);

  // Fecha ao clicar fora ou com Esc (o foco volta ao botão).
  useEffect(() => {
    if (!aberto) return;
    const aoClicar = (evento: MouseEvent) => {
      // Clique num diálogo aberto por cima (ex.: descartar texto não salvo) não fecha o menu: a ação escolhida segue.
      const alvo = evento.target as Element;
      if (!area.current?.contains(alvo) && !alvo.closest?.('dialog')) setAberto(false);
    };
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.key !== 'Escape') return;
      setAberto(false);
      botao.current?.focus();
    };
    document.addEventListener('mousedown', aoClicar);
    document.addEventListener('keydown', aoTeclar);
    return () => {
      document.removeEventListener('mousedown', aoClicar);
      document.removeEventListener('keydown', aoTeclar);
    };
  }, [aberto]);

  return (
    <div className="conta" ref={area}>
      <button
        ref={botao}
        type="button"
        className="conta__botao"
        aria-haspopup="true"
        aria-expanded={aberto}
        aria-controls={idMenu}
        onClick={() => setAberto((valor) => !valor)}
      >
        Conta
      </button>
      {aberto && (
        <ul id={idMenu} className="conta__menu" aria-label="Conta">
          <li>
            <Link to="/perfil" className="conta__item" onClick={() => setAberto(false)}>
              Perfil
            </Link>
          </li>
          <li>
            <Link to="/notas" className="conta__item" onClick={() => setAberto(false)}>
              Notas
            </Link>
          </li>
          {admin && (
            <li>
              <Link to="/convites" className="conta__item" onClick={() => setAberto(false)}>
                Convites
              </Link>
            </li>
          )}
          <li>
            <button
              type="button"
              className="conta__item"
              onClick={() => {
                setAberto(false);
                onCategorias();
              }}
            >
              Categorias
            </button>
          </li>
          <li>
            <button type="button" className="conta__item" aria-pressed={feriadosLigados} onClick={() => onAlternarFeriados()}>
              Feriados: {feriadosLigados ? 'ligados' : 'desligados'}
            </button>
          </li>
          <li>
            <Link to={hrefImprimir} className="conta__item" onClick={() => setAberto(false)}>
              Imprimir
            </Link>
          </li>
          <li>
            <Link to="/ajuda" className="conta__item" onClick={() => setAberto(false)}>
              Ajuda
            </Link>
          </li>
          <InstalarNoMenu />
          <li>
            <button
              type="button"
              className="conta__item conta__item--sair"
              onClick={() => {
                setAberto(false);
                onSair();
              }}
            >
              Sair
            </button>
          </li>
        </ul>
      )}
    </div>
  );
}
