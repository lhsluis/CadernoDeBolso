import './caderno.css';

export type Visao = 'ano' | 'mes' | 'semana' | 'dia';

const VISOES: { valor: Visao; rotulo: string }[] = [
  { valor: 'ano', rotulo: 'Ano' },
  { valor: 'mes', rotulo: 'Mês' },
  { valor: 'semana', rotulo: 'Semana' },
  { valor: 'dia', rotulo: 'Dia' },
];

export interface BotaoHojeProps {
  onIr: () => void;
  /** Desabilitado quando a seleção já está em hoje. */
  desabilitado: boolean;
  className?: string;
}

/** Atalho discreto que leva ao dia de hoje, mantendo a visão atual. */
export function BotaoHoje({ onIr, desabilitado, className = '' }: BotaoHojeProps) {
  return (
    <button type="button" className={`botao-hoje ${className}`.trim()} onClick={onIr} disabled={desabilitado}>
      Hoje
    </button>
  );
}

export interface BarraVisoesProps {
  visao: Visao;
  onMudar: (visao: Visao) => void;
  onAdicionar: () => void;
  onHoje: () => void;
  hojeDesabilitado: boolean;
  /** Falso quando o cabeçalho já mostra o botão Hoje. */
  mostrarHoje?: boolean;
}

/**
 * Escolha entre ano, mês, semana e dia. No computador e no tablet fica no topo, com o atalho Hoje;
 * no celular, numa barra fixa embaixo, ao alcance do polegar, com o botão "+" (Hoje vai para o cabeçalho).
 */
export function BarraVisoes({ visao, onMudar, onAdicionar, onHoje, hojeDesabilitado, mostrarHoje = true }: BarraVisoesProps) {
  return (
    <nav className="visoes" aria-label="Visões do planner">
      <div className="visoes__grupo">
        {VISOES.map(({ valor, rotulo }) => (
          <button
            key={valor}
            type="button"
            className="visoes__botao"
            aria-pressed={visao === valor}
            onClick={() => onMudar(valor)}
          >
            {rotulo}
          </button>
        ))}
      </div>
      {mostrarHoje && <BotaoHoje className="visoes__hoje" onIr={onHoje} desabilitado={hojeDesabilitado} />}
      <button type="button" className="visoes__adicionar" aria-label="Nova tarefa" onClick={onAdicionar}>
        +
      </button>
    </nav>
  );
}
