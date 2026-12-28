import type { ButtonHTMLAttributes } from 'react';

export type TomBotao = 'primario' | 'papel' | 'perigo';

interface BotaoProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  tom?: TomBotao;
  /** Mostra estado de envio: desabilita o botão e avisa leitores de tela. */
  carregando?: boolean;
}

export function Botao({ tom = 'primario', carregando = false, disabled, className, children, type = 'button', ...resto }: BotaoProps) {
  const classes = ['botao', `botao--${tom}`, carregando ? 'botao--carregando' : '', className ?? ''].join(' ').trim();
  return (
    <button {...resto} type={type} className={classes} disabled={disabled || carregando} aria-busy={carregando || undefined}>
      {carregando ? <span className="botao__giro" aria-hidden="true" /> : null}
      <span>{children}</span>
    </button>
  );
}
