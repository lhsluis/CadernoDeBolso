import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { textColorFor } from '../../lib/color';
import type { ItemCaderno } from './tipos';
import { IconeNota } from './IconeNota';
import { Adesivo } from './adesivos/Adesivo';
import './caderno.css';

/** Altura de uma hora, em px. O dia inteiro (00:00 a 24:00) rola dentro da página. */
const ALTURA_HORA = 48;
const LARGURA_HORARIOS = 64;
const DURACAO_PADRAO = 60;
const ALTURA_MINIMA_BLOCO = 34;
const HORAS = Array.from({ length: 24 }, (_, i) => i);

interface ItemPosicionado<T extends ItemCaderno> {
  tarefa: T;
  inicio: number;
  fim: number;
  faixa: number;
}

export interface BlocoPosicionado<T extends ItemCaderno> {
  tarefa: T;
  topo: number;
  altura: number;
  /** Coluna do bloco dentro do grupo de sobreposição. */
  faixa: number;
  /** Quantas colunas tem o grupo de sobreposição a que o bloco pertence. */
  faixas: number;
}

function minutosDe(horario: string): number {
  const [hh, mm] = horario.split(':').map(Number);
  return hh * 60 + mm;
}

/**
 * Posiciona os blocos com horário. Horários que se sobrepõem formam um grupo e dividem a largura
 * em colunas lado a lado; um bloco isolado ocupa a largura toda.
 */
export function posicionarBlocos<T extends ItemCaderno>(tarefas: T[]): BlocoPosicionado<T>[] {
  const itens = tarefas
    .filter((tarefa) => tarefa.horario)
    .map((tarefa) => {
      const inicio = minutosDe(tarefa.horario ?? '00:00');
      return { tarefa, inicio, fim: inicio + (tarefa.duracao ?? DURACAO_PADRAO) };
    })
    .sort((a, b) => a.inicio - b.inicio || a.fim - b.fim);

  const resultado: BlocoPosicionado<T>[] = [];
  let grupo: ItemPosicionado<T>[] = [];
  let fimDoGrupo = 0;
  let fimDasFaixas: number[] = [];

  function fecharGrupo() {
    const faixas = Math.max(1, fimDasFaixas.length);
    for (const item of grupo) {
      resultado.push({
        tarefa: item.tarefa,
        topo: (item.inicio / 60) * ALTURA_HORA,
        altura: Math.max(ALTURA_MINIMA_BLOCO, ((item.fim - item.inicio) / 60) * ALTURA_HORA - 3),
        faixa: item.faixa,
        faixas,
      });
    }
    grupo = [];
    fimDasFaixas = [];
    fimDoGrupo = 0;
  }

  for (const item of itens) {
    if (grupo.length > 0 && item.inicio >= fimDoGrupo) fecharGrupo();
    let faixa = fimDasFaixas.findIndex((fim) => fim <= item.inicio);
    if (faixa === -1) {
      faixa = fimDasFaixas.length;
      fimDasFaixas.push(item.fim);
    } else {
      fimDasFaixas[faixa] = item.fim;
    }
    fimDoGrupo = Math.max(fimDoGrupo, item.fim);
    grupo.push({ ...item, faixa });
  }
  if (grupo.length > 0) fecharGrupo();
  return resultado;
}

export interface LinhaDoDiaProps<T extends ItemCaderno> {
  /** Todas as tarefas do dia. Só as com horário aparecem aqui; as sem hora ficam na lista ao lado. */
  tarefas: T[];
  onAlternarFeita: (id: string) => void;
  onAbrirDetalhe: (tarefa: T) => void;
  /** Minuto do dia (0 a 1439) que fica perto do topo ao abrir. */
  minutoFoco: number;
  /** Minuto atual, para a linha fina de "agora"; null quando o dia não é hoje. */
  minutoAtual: number | null;
}

/**
 * Lado esquerdo do dia: as 24 horas, com rolagem interna. As tarefas com horário são blocos
 * proporcionais à duração; sobrepostas, dividem a largura. Marcar o bloco risca o título a lápis.
 */
export function LinhaDoDia<T extends ItemCaderno>({
  tarefas,
  onAlternarFeita,
  onAbrirDetalhe,
  minutoFoco,
  minutoAtual,
}: LinhaDoDiaProps<T>) {
  const rolagem = useRef<HTMLDivElement>(null);
  const blocos = posicionarBlocos(tarefas);

  // Ao abrir, a rolagem vai para uma hora antes do minuto de foco (ou 07:00, por padrão).
  useLayoutEffect(() => {
    const area = rolagem.current;
    if (!area) return;
    // A grade começa depois da folga de topo (margem), então soma o recuo dela.
    const recuo = area.querySelector<HTMLElement>('.linha-dia__grade')?.offsetTop ?? 0;
    area.scrollTop = recuo + Math.max(0, minutoFoco / 60 - 1) * ALTURA_HORA;
    // Só na montagem: a página é remontada ao trocar de dia.
  }, []);

  return (
    <div className="linha-dia" ref={rolagem} aria-label="Horários do dia">
      <div className="linha-dia__grade" data-soltos-regiao="horas" style={{ height: HORAS.length * ALTURA_HORA }}>
        {HORAS.map((hora) => (
          <div key={hora} className="linha-dia__hora" style={{ top: hora * ALTURA_HORA }}>
            <span className="linha-dia__rotulo">{String(hora).padStart(2, '0')}:00</span>
          </div>
        ))}

        {minutoAtual !== null && (
          <div className="linha-dia__agora" style={{ top: (minutoAtual / 60) * ALTURA_HORA }} aria-hidden="true" />
        )}

        {blocos.map(({ tarefa, topo, altura, faixa, faixas }) => {
          const estilo = {
            top: topo,
            height: altura,
            left: `calc(${LARGURA_HORARIOS}px + ${faixa} * ((100% - ${LARGURA_HORARIOS}px) / ${faixas}))`,
            width: `calc((100% - ${LARGURA_HORARIOS}px) / ${faixas} - 4px)`,
            '--cor-tarefa': tarefa.cor,
            '--cor-texto-tarefa': textColorFor(tarefa.cor),
          } as CSSProperties;
          const classes = ['linha-dia__bloco'];
          if (tarefa.feita) classes.push('linha-dia__bloco--feita');
          if (tarefa.adesivo) classes.push('linha-dia__bloco--com-adesivo');
          return (
            <div key={tarefa.id} className={classes.join(' ')} style={estilo} data-item-id={tarefa.id}>
              <label className="linha-dia__marca">
                <input
                  type="checkbox"
                  className="dia__check"
                  checked={tarefa.feita}
                  aria-label={`Concluída: ${tarefa.titulo}`}
                  onChange={() => onAlternarFeita(tarefa.id)}
                />
                <span className="dia__caixa" aria-hidden="true" />
              </label>
              <button type="button" className="linha-dia__abrir" onClick={() => onAbrirDetalhe(tarefa)}>
                <span className="linha-dia__bloco-hora">{tarefa.horario}</span>
                <span className="linha-dia__bloco-titulo">
                  <span className="dia__palavras">{tarefa.titulo}</span>
                </span>
                {tarefa.nota && <IconeNota tamanho={12} />}
              </button>
              {tarefa.adesivo && <Adesivo emoji={tarefa.adesivo} chave={tarefa.id} tamanho="medio" className="adesivo-canto" />}
            </div>
          );
        })}
      </div>
    </div>
  );
}
