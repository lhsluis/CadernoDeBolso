import { useEffect, useId, useRef, useState } from 'react';
// Mesmas classes do menu Conta real (CabecalhoCaderno.tsx), para o visual ser o mesmo.
import '../caderno/CadernoPage.css';

export type TelaAmostraConta = 'perfil' | 'notas';

export interface MenuContaAmostraProps {
  onIr: (tela: TelaAmostraConta) => void;
}

/** Menu Conta da amostra: Perfil e Notas funcionam; os outros itens são só para ver como fica. */
export function MenuContaAmostra({ onIr }: MenuContaAmostraProps) {
  const [aberto, setAberto] = useState(false);
  const idMenu = useId();
  const area = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);

  // Fecha ao clicar fora ou com Esc (o foco volta ao botão).
  useEffect(() => {
    if (!aberto) return;
    const aoClicar = (evento: MouseEvent) => {
      if (!area.current?.contains(evento.target as Node)) setAberto(false);
    };
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.key !== 'Escape') return;
      setAberto(false);
      botao.current?.focus();
    };
    document.addEventListener('mousedown', aoClicar);
    document.addEventListener('keydown', aoTeclar);
    return () => {
      document.removeEventListener('mousedown', aoClicar);
      document.removeEventListener('keydown', aoTeclar);
    };
  }, [aberto]);

  function ir(tela: TelaAmostraConta) {
    setAberto(false);
    onIr(tela);
  }

  return (
    <div className="conta" ref={area}>
      <button
        ref={botao}
        type="button"
        className="conta__botao"
        aria-haspopup="true"
        aria-expanded={aberto}
        aria-controls={idMenu}
        onClick={() => setAberto((valor) => !valor)}
      >
        Conta
      </button>
      {aberto && (
        <ul id={idMenu} className="conta__menu" aria-label="Conta">
          <li>
            <button type="button" className="conta__item" onClick={() => ir('perfil')}>
              Perfil
            </button>
          </li>
          <li>
            <button type="button" className="conta__item" onClick={() => ir('notas')}>
              Notas
            </button>
          </li>
          <li>
            <button type="button" className="conta__item" disabled>
              Convites
            </button>
          </li>
          <li>
            <button type="button" className="conta__item" disabled>
              Feriados
            </button>
          </li>
          <li>
            <button type="button" className="conta__item" disabled>
              Imprimir
            </button>
          </li>
          <li>
            <button type="button" className="conta__item" disabled>
              Ajuda
            </button>
          </li>
          <li>
            <button type="button" className="conta__item conta__item--sair" disabled>
              Sair
            </button>
          </li>
        </ul>
      )}
    </div>
  );
}
