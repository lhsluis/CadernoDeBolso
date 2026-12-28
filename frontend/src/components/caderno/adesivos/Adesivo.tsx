import type { CSSProperties } from 'react';
import { giroDoId } from './util';
import './adesivos.css';

export interface AdesivoProps {
  /** Um emoji (validado pelo servidor). */
  emoji: string;
  /** Chave estável (id da tarefa, do post-it) que define a inclinação. Sem ela, usa o próprio emoji. */
  chave?: string | number;
  tamanho?: 'pequeno' | 'medio' | 'grande';
  className?: string;
}

/**
 * Adesivo colado: o emoji nativo do aparelho, com contorno branco recortado e uma inclinação pequena.
 * É decorativo (aria-hidden): o nome da tarefa ou do post-it já é lido na mesma área.
 */
export function Adesivo({ emoji, chave, tamanho = 'medio', className }: AdesivoProps) {
  const giro = giroDoId(chave ?? emoji);
  const classes = ['adesivo', `adesivo--${tamanho}`, className].filter(Boolean).join(' ');
  return (
    <span className={classes} style={{ '--giro': `${giro}deg` } as CSSProperties} aria-hidden="true">
      {emoji}
    </span>
  );
}
