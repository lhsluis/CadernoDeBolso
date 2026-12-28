export interface IconeNotaProps {
  /** Tamanho em px. */
  tamanho?: number;
}

/** Papel pequeno com linhas: avisa que a tarefa tem observação escrita. */
export function IconeNota({ tamanho = 14 }: IconeNotaProps) {
  return (
    <svg
      className="icone-nota"
      width={tamanho}
      height={tamanho}
      viewBox="0 0 16 16"
      role="img"
      aria-label="Tem observação"
      focusable="false"
    >
      <path
        d="M3.5 1.5h6.2l2.8 2.8v10.2h-9z"
        fill="#fffef8"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      <path d="M5.5 7h5M5.5 9.5h5M5.5 12h3" stroke="currentColor" strokeWidth="1" strokeLinecap="round" />
    </svg>
  );
}
