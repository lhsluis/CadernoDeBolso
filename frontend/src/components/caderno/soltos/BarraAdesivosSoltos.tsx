import type { ReactNode } from 'react';
import type { TamanhoAdesivo } from '../../../api/types';
import type { ResultadoAdesivosSoltos } from '../../../features/caderno/dados/useAdesivosSoltos';
import { girarPara, MAXIMO_ADESIVOS_PAGINA, ordemDaFrente } from '../../../features/caderno/soltos/regras';
import { Dialogo } from '../Dialogo';
import { SeletorAdesivo } from '../adesivos/SeletorAdesivo';
import './soltos.css';

export interface ControleAdesivosProps {
  soltos: ResultadoAdesivosSoltos;
}

/** Limite perto de cheio: só então a contagem aparece. */
const CONTAGEM_A_PARTIR_DE = MAXIMO_ADESIVOS_PAGINA - 3;

const TAMANHOS: Array<{ id: TamanhoAdesivo; letra: string; nome: string }> = [
  { id: 'pequeno', letra: 'P', nome: 'pequeno' },
  { id: 'medio', letra: 'M', nome: 'médio' },
  { id: 'grande', letra: 'G', nome: 'grande' },
];

/** Ícones próprios, de traço. Quem usa o botão ouve o nome (aria-label); o ícone é decorativo. */
function Icone({ children }: { children: ReactNode }) {
  return (
    <svg className="soltos-barra__icone" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

const ICONES = {
  girarEsquerda: (
    <Icone>
      <path d="M3 12a9 9 0 1 0 3-6.7" />
      <path d="M3 4v5h5" />
    </Icone>
  ),
  girarDireita: (
    <Icone>
      <path d="M21 12a9 9 0 1 1-3-6.7" />
      <path d="M21 4v5h-5" />
    </Icone>
  ),
  frente: (
    <Icone>
      <path d="M12 19V5" />
      <path d="M5 12l7-7 7 7" />
      <path d="M5 21h14" />
    </Icone>
  ),
  remover: (
    <Icone>
      <path d="M3 6h18" />
      <path d="M8 6V4h8v2" />
      <path d="M6 6l1 14h10l1-14" />
    </Icone>
  ),
  desfazer: (
    <Icone>
      <path d="M9 14L4 9l5-5" />
      <path d="M4 9h10a6 6 0 0 1 0 12h-3" />
    </Icone>
  ),
};

/** Entrada discreta, fora do modo: uma só, no cabeçalho dos post-its. Liga o modo (colar e mover). */
export function EntradaAdesivos({ soltos }: ControleAdesivosProps) {
  if (soltos.modo) return null;
  return (
    <button
      type="button"
      className="soltos-entrada"
      onClick={() => soltos.setModo(true)}
      disabled={soltos.semInternet || soltos.itens === undefined}
      title={soltos.semInternet ? 'Sem internet: adesivos só para ver' : undefined}
    >
      Adesivos
    </button>
  );
}

/** Seletor de emoji. Ao escolher, o adesivo cai num lugar livre e a página entra no modo. */
export function EscolhaAdesivo({ soltos }: ControleAdesivosProps) {
  if (!soltos.escolhendo) return null;
  return (
    <Dialogo rotulo="Colar adesivo" onFechar={soltos.fecharEscolha}>
      <SeletorAdesivo onEscolher={(emoji) => void soltos.colarEscolhido(emoji)} onFechar={soltos.fecharEscolha} />
    </Dialogo>
  );
}

/**
 * Ferramentas do modo de adesivos, acima do caderno. Só aparecem no modo; "Pronto" sai dele.
 * Duas linhas, também no celular: 1) colar, tamanho e pronto; 2) girar, frente, remover e desfazer (ícones).
 * Todos os alvos têm 44 px.
 */
export function BarraAdesivosSoltos({ soltos }: ControleAdesivosProps) {
  if (!soltos.modo) return null;
  const itens = soltos.itens ?? [];
  const selecionado = itens.find((item) => item.id === soltos.selecionado) ?? null;
  const semSelecao = selecionado === null;

  return (
    <section className="soltos-barra" aria-label="Ferramentas dos adesivos">
      <div className="soltos-barra__linha" role="toolbar" aria-label="Adesivos">
        <button
          type="button"
          className="soltos-barra__botao"
          aria-label="Colar adesivo"
          onClick={soltos.abrirEscolha}
          disabled={soltos.lotada || soltos.semInternet}
        >
          Colar
        </button>
        <span className="soltos-barra__grupo" role="group" aria-label="Tamanho">
          {TAMANHOS.map(({ id, letra, nome }) => (
            <button
              key={id}
              type="button"
              className="soltos-barra__botao soltos-barra__botao--curto"
              aria-label={`Tamanho ${nome}`}
              aria-pressed={selecionado?.tamanho === id}
              disabled={semSelecao}
              onClick={() => selecionado && soltos.ajustar(selecionado.id, { tamanho: id })}
            >
              {letra}
            </button>
          ))}
        </span>
        <button type="button" className="soltos-barra__botao soltos-barra__botao--pronto" onClick={() => soltos.setModo(false)}>
          Pronto
        </button>
      </div>
      <div className="soltos-barra__linha soltos-barra__ferramentas" role="toolbar" aria-label="Ferramentas do adesivo selecionado">
        <button
          type="button"
          className="soltos-barra__botao soltos-barra__botao--icone"
          aria-label="Girar para a esquerda"
          disabled={semSelecao}
          onClick={() => selecionado && soltos.ajustar(selecionado.id, { giro: girarPara(selecionado.giro, -1) })}
        >
          {ICONES.girarEsquerda}
        </button>
        <button
          type="button"
          className="soltos-barra__botao soltos-barra__botao--icone"
          aria-label="Girar para a direita"
          disabled={semSelecao}
          onClick={() => selecionado && soltos.ajustar(selecionado.id, { giro: girarPara(selecionado.giro, 1) })}
        >
          {ICONES.girarDireita}
        </button>
        <button
          type="button"
          className="soltos-barra__botao soltos-barra__botao--icone"
          aria-label="Trazer para frente"
          disabled={semSelecao}
          onClick={() => selecionado && soltos.ajustar(selecionado.id, { ordem: ordemDaFrente(itens) })}
        >
          {ICONES.frente}
        </button>
        <button
          type="button"
          className="soltos-barra__botao soltos-barra__botao--icone"
          aria-label="Remover"
          disabled={semSelecao}
          onClick={() => selecionado && soltos.remover(selecionado.id)}
        >
          {ICONES.remover}
        </button>
        <button
          type="button"
          className="soltos-barra__botao soltos-barra__botao--icone"
          aria-label="Desfazer"
          disabled={!soltos.podeDesfazer}
          onClick={soltos.desfazer}
        >
          {ICONES.desfazer}
        </button>
        {itens.length >= CONTAGEM_A_PARTIR_DE && (
          <span className="soltos-barra__contagem" aria-live="polite">
            {itens.length} de {MAXIMO_ADESIVOS_PAGINA}
          </span>
        )}
      </div>
      {soltos.lotada && (
        <p className="soltos-barra__aviso">Esta página já tem {MAXIMO_ADESIVOS_PAGINA} adesivos. Tire um para colar outro.</p>
      )}
      {(soltos.aviso || soltos.erro) && (
        <p className="soltos-barra__aviso" role="alert">
          {soltos.aviso ?? soltos.erro}{' '}
          <button type="button" className="soltos-barra__fechar" onClick={soltos.limparErro}>
            Fechar
          </button>
        </p>
      )}
    </section>
  );
}
