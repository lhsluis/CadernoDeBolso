import type { ReactNode } from 'react';

export type TomAviso = 'erro' | 'sucesso' | 'info';

interface AvisoProps {
  tom?: TomAviso;
  children: ReactNode;
}

/** Mensagem de estado. Erros usam role="alert" (lidos na hora); os demais, role="status". */
export function Aviso({ tom = 'info', children }: AvisoProps) {
  return (
    <div className={`aviso aviso--${tom}`} role={tom === 'erro' ? 'alert' : 'status'}>
      {children}
    </div>
  );
}
