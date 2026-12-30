import { Dialogo } from '../Dialogo';

export interface ConfirmarDiarioProps {
  /** Nome acessível do diálogo. */
  rotulo: string;
  pergunta: string;
  textoConfirmar: string;
  textoCancelar?: string;
  /** Ação que apaga algo: botão em destaque de perigo. */
  perigo?: boolean;
  onConfirmar: () => void;
  /** Cancelar, Esc e clique no fundo. */
  onCancelar: () => void;
}

/** Pergunta de confirmação em cima do caderno (usa o diálogo do caderno). */
export function ConfirmarDiario({ rotulo, pergunta, textoConfirmar, textoCancelar = 'Cancelar', perigo = false, onConfirmar, onCancelar }: ConfirmarDiarioProps) {
  return (
    <Dialogo rotulo={rotulo} onFechar={onCancelar} className="diario-dialogo">
      <div className="diario-confirma">
        <p className="diario-confirma__pergunta">{pergunta}</p>
        <div className="diario-acoes">
          <button type="button" className="diario-botao" onClick={onCancelar} autoFocus>
            {textoCancelar}
          </button>
          <button type="button" className={perigo ? 'diario-botao diario-botao--perigo' : 'diario-botao diario-botao--principal'} onClick={onConfirmar}>
            {textoConfirmar}
          </button>
        </div>
      </div>
    </Dialogo>
  );
}
