import { useId, type InputHTMLAttributes, type ReactNode } from 'react';

interface CampoProps extends InputHTMLAttributes<HTMLInputElement> {
  rotulo: string;
  dica?: string;
  erro?: string;
  /** Conteúdo extra à direita do rótulo (ex.: link). */
  acao?: ReactNode;
}

/** Campo de texto com rótulo, dica e erro ligados por aria-describedby. Fonte de 16 px (sem zoom no iOS). */
export function Campo({ rotulo, dica, erro, acao, id, className, ...resto }: CampoProps) {
  const gerado = useId();
  const idCampo = id ?? gerado;
  const idDica = `${idCampo}-dica`;
  const idErro = `${idCampo}-erro`;
  const descritores = [dica ? idDica : null, erro ? idErro : null].filter(Boolean).join(' ') || undefined;

  return (
    <div className={`campo ${className ?? ''}`.trim()}>
      <div className="campo__linha">
        <label htmlFor={idCampo} className="campo__rotulo">
          {rotulo}
        </label>
        {acao}
      </div>
      <input
        {...resto}
        id={idCampo}
        className="campo__input"
        aria-invalid={erro ? true : undefined}
        aria-describedby={descritores}
      />
      {dica ? (
        <p id={idDica} className="campo__dica">
          {dica}
        </p>
      ) : null}
      {erro ? (
        <p id={idErro} className="campo__erro">
          {erro}
        </p>
      ) : null}
    </div>
  );
}
