import { useId } from 'react';
import { Dialogo } from '../../../components/caderno/Dialogo';

export interface OpcaoEscopo {
  rotulo: string;
  /** Destaca a ação como destrutiva (excluir). */
  perigo?: boolean;
  acao: () => void;
}

export interface EscolhaEscopoProps {
  titulo: string;
  texto: string;
  opcoes: OpcaoEscopo[];
  onFechar: () => void;
  /** Enquanto a ação roda, os botões ficam desabilitados. */
  ocupado?: boolean;
}

/** Pergunta de escopo: "só esta" ou "toda a série", por exemplo. */
export function EscolhaEscopo({ titulo, texto, opcoes, onFechar, ocupado = false }: EscolhaEscopoProps) {
  const idTitulo = useId();
  return (
    <Dialogo rotulo={titulo} onFechar={onFechar}>
      <section className="nova escolha-escopo" aria-labelledby={idTitulo}>
        <header className="nova__cabecalho">
          <h2 id={idTitulo} className="nova__titulo">
            {titulo}
          </h2>
        </header>
        <p className="escolha-escopo__texto">{texto}</p>
        <div className="escolha-escopo__opcoes">
          {opcoes.map((opcao) => (
            <button
              key={opcao.rotulo}
              type="button"
              className={opcao.perigo ? 'detalhe__acao detalhe__acao--perigo' : 'nova__principal'}
              disabled={ocupado}
              onClick={opcao.acao}
            >
              {opcao.rotulo}
            </button>
          ))}
          <button type="button" className="nova__secundario" onClick={onFechar} disabled={ocupado}>
            Cancelar
          </button>
        </div>
      </section>
    </Dialogo>
  );
}
