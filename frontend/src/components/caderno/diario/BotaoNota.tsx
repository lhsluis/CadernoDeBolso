export interface BotaoNotaProps {
  onAbrir: () => void;
}

/** Botão "Nota" com lápis, ao lado de "+ post-it" (mesmo formato, outra cor). */
export function BotaoNota({ onAbrir }: BotaoNotaProps) {
  return (
    <button type="button" className="diario-botao-nota" onClick={onAbrir}>
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
        <path d="M4 20 L8.5 18.8 L19 8.3 L15.7 5 L5.2 15.5 Z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M14 6.7 L17.3 10" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
      <span>Nota</span>
    </button>
  );
}
