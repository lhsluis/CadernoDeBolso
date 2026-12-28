import { useId, useRef, useState, type CSSProperties } from 'react';
import { Dialogo } from '../caderno/Dialogo';
import { SeletorDeCor, type SeletorDeCorProps } from './SeletorDeCor';

export interface PopoverCorProps extends Omit<SeletorDeCorProps, 'textoPrevia'> {
  /** Nome da tarefa, usado nos rótulos e na prévia. */
  nomeTarefa: string;
}

/**
 * Botão com a cor atual que abre o seletor num diálogo nativo: prende o foco, fecha com Esc
 * e devolve o foco ao botão. No computador fica centrado; no celular, numa folha inferior.
 */
export function PopoverCor({ nomeTarefa, value, onChange, minhasCores, onSalvarCor, onRemoverCor }: PopoverCorProps) {
  const [aberto, setAberto] = useState(false);
  const idTitulo = useId();
  const gatilho = useRef<HTMLButtonElement>(null);

  function fechar() {
    setAberto(false);
  }

  return (
    <div className="cor-popover">
      <button
        ref={gatilho}
        type="button"
        className="cor-popover__gatilho"
        aria-haspopup="dialog"
        aria-expanded={aberto}
        aria-label={`Cor de ${nomeTarefa}`}
        title={`Cor de ${nomeTarefa}`}
        style={{ '--cor-gatilho': value } as CSSProperties}
        onClick={() => setAberto(true)}
      />

      {aberto && (
        <Dialogo rotulo={`Escolher a cor de ${nomeTarefa}`} onFechar={fechar} className="cor-dialogo">
          <div className="cor-popover__painel cor-popover__painel--modal" aria-labelledby={idTitulo}>
            <div className="cor-popover__cabecalho">
              <span className="cor-popover__titulo" id={idTitulo}>
                Cor da tarefa
              </span>
              <button type="button" className="cor-popover__fechar" onClick={fechar}>
                Fechar
              </button>
            </div>
            <SeletorDeCor
              value={value}
              onChange={onChange}
              minhasCores={minhasCores}
              onSalvarCor={onSalvarCor}
              onRemoverCor={onRemoverCor}
              textoPrevia={nomeTarefa}
            />
          </div>
        </Dialogo>
      )}
    </div>
  );
}
