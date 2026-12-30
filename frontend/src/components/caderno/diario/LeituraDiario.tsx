import { useState, type ReactNode } from 'react';
import { ConfirmarDiario } from './ConfirmarDiario';
import type { NotaDiario } from './tipos';

export interface LeituraDiarioProps {
  nota: NotaDiario;
  /** Data da nota por extenso, no alto da folha. */
  dataTexto: string;
  /** "Voltar" no dia, "Voltar às notas" na lista. */
  rotuloVoltar: string;
  onVoltar: () => void;
  onEditar: () => void;
  onExcluir: () => void;
  /** Ação extra ao lado dos botões (ex.: "Ver o dia" na lista de notas). */
  acaoExtra?: ReactNode;
}

/** Nota lida na mesma folha pautada da escrita, com quebras de linha preservadas. */
export function LeituraDiario({ nota, dataTexto, rotuloVoltar, onVoltar, onEditar, onExcluir, acaoExtra }: LeituraDiarioProps) {
  const [confirmando, setConfirmando] = useState(false);

  return (
    <article className="diario-leitura">
      <div className="diario-folha diario-folha--nota">
        <p className="diario-folha__data">{dataTexto}</p>
        <h2 className="diario-folha__titulo">{nota.titulo}</h2>
        <div className="diario-leitura__corpo">{nota.corpo}</div>
      </div>
      <div className="diario-acoes">
        <button type="button" className="diario-botao" onClick={onVoltar}>
          {rotuloVoltar}
        </button>
        <button type="button" className="diario-botao" onClick={onEditar}>
          Editar
        </button>
        <button type="button" className="diario-botao diario-botao--perigo" onClick={() => setConfirmando(true)}>
          Excluir
        </button>
        {acaoExtra}
      </div>
      {confirmando && (
        <ConfirmarDiario
          rotulo="Excluir nota"
          pergunta={`Excluir a nota "${nota.titulo}"? Não dá para desfazer.`}
          textoConfirmar="Excluir"
          perigo
          onConfirmar={onExcluir}
          onCancelar={() => setConfirmando(false)}
        />
      )}
    </article>
  );
}
