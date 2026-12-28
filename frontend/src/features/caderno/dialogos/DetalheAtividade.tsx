import { useId, useState } from 'react';
import { Dialogo } from '../../../components/caderno/Dialogo';
import { Adesivo } from '../../../components/caderno/adesivos/Adesivo';
import { CORES_PRONTAS } from '../../../components/cor/paleta';
import type { Categoria } from '../../../api/types';
import { dataPorExtenso } from '../../../lib/calendario';
import { descreverRepeticao } from '../dados/repeticao';
import { diferencaEmDias } from '../dados/rascunhoAtividade';
import type { ItemDia } from '../periodos';
import { dataDeChave } from '../periodos';

export interface DetalheAtividadeProps {
  item: ItemDia;
  categorias: Categoria[];
  ocupado: boolean;
  onConcluir: () => void;
  onEditar: () => void;
  onExcluir: () => void;
  /** Move para a data escolhida; o período acompanha o deslocamento. */
  onMover: (novoDia: string) => void;
  onFechar: () => void;
}

function nomeDaCor(hex: string): string {
  return CORES_PRONTAS.find((cor) => cor.hex.toLowerCase() === hex.toLowerCase())?.nome ?? hex;
}

function faixaDeHoras(item: ItemDia): string | null {
  const { start_time: inicio, end_time: fim } = item.origem;
  if (!inicio) return null;
  return fim ? `${inicio} às ${fim}` : inicio;
}

/**
 * Detalhe da atividade num papel. Concluir, editar, excluir e mover ficam aqui: o mover é um campo
 * de data com botão, então funciona por teclado e toque (o arrastar é só para o computador).
 */
export function DetalheAtividade({ item, categorias, ocupado, onConcluir, onEditar, onExcluir, onMover, onFechar }: DetalheAtividadeProps) {
  const idBase = useId();
  const [novoDia, setNovoDia] = useState(item.dia);
  const origem = item.origem;
  const categoria = categorias.find((c) => c.id === origem.category_id);
  const repeticao = origem.recurrence ? descreverRepeticao(origem.recurrence) : 'Não repete';
  const periodo = origem.end_date && !origem.recurrence ? `de ${dataPorExtenso(dataDeChave(origem.date))} até ${dataPorExtenso(dataDeChave(origem.end_date))}` : null;
  const horas = faixaDeHoras(item);
  const corPropria = origem.own_color !== null;
  const dias = origem.end_date && origem.end_date > origem.date ? diferencaEmDias(origem.date, origem.end_date) + 1 : 1;

  return (
    <Dialogo rotulo={origem.title} onFechar={onFechar}>
      <div className="detalhe">
        <header className="detalhe__cabecalho">
          <span className="detalhe__cor" style={{ backgroundColor: origem.color }} aria-hidden="true" />
          <h2 className="detalhe__titulo" id={`${idBase}-titulo`}>
            {origem.title}
          </h2>
          {origem.sticker && <Adesivo emoji={origem.sticker} chave={origem.id} tamanho="grande" className="detalhe__adesivo" />}
          <button type="button" className="detalhe__fechar" onClick={onFechar}>
            Fechar
          </button>
        </header>

        <dl className="detalhe__dados">
          <div>
            <dt>Dia</dt>
            <dd>{dataPorExtenso(dataDeChave(item.dia))}</dd>
          </div>
          <div>
            <dt>Horário</dt>
            <dd>{horas ?? 'Sem hora'}</dd>
          </div>
          {periodo && (
            <div>
              <dt>Período</dt>
              <dd>
                {dias} {dias === 1 ? 'dia' : 'dias'}, {periodo}
              </dd>
            </div>
          )}
          <div>
            <dt>Categoria</dt>
            <dd>{categoria?.name ?? 'Sem categoria'}</dd>
          </div>
          <div>
            <dt>Cor</dt>
            <dd className="detalhe__cor-nome">
              <span className="detalhe__amostra-cor" style={{ backgroundColor: origem.color }} aria-hidden="true" />
              {nomeDaCor(origem.color)}
              {!corPropria && ' (herdada)'}
            </dd>
          </div>
          <div>
            <dt>Repetição</dt>
            <dd>{repeticao}</dd>
          </div>
          <div>
            <dt>Situação</dt>
            <dd>{origem.done ? 'Concluída' : 'Pendente'}</dd>
          </div>
        </dl>

        <section className="detalhe__observacao" aria-labelledby={`${idBase}-obs`}>
          <h3 id={`${idBase}-obs`} className="detalhe__subtitulo">
            Observação
          </h3>
          {origem.note ? (
            <p className="detalhe__nota">{origem.note}</p>
          ) : (
            <p className="detalhe__nota detalhe__nota--vazia">Nenhuma observação escrita.</p>
          )}
        </section>

        <form
          className="detalhe__mover"
          onSubmit={(evento) => {
            evento.preventDefault();
            if (novoDia && novoDia !== item.dia) onMover(novoDia);
          }}
        >
          <label>
            <span>Mover para outro dia</span>
            <input type="date" className="nova__input" value={novoDia} onChange={(e) => setNovoDia(e.target.value)} />
          </label>
          <button type="submit" className="detalhe__acao" disabled={ocupado || !novoDia || novoDia === item.dia}>
            Mover
          </button>
        </form>

        <footer className="detalhe__acoes">
          <button type="button" className="detalhe__acao detalhe__acao--perigo" onClick={onExcluir} disabled={ocupado}>
            Excluir
          </button>
          <button type="button" className="detalhe__acao" onClick={onEditar} disabled={ocupado}>
            Editar
          </button>
          <button type="button" className="nova__principal" onClick={onConcluir} disabled={ocupado}>
            {origem.done ? 'Reabrir' : 'Concluir'}
          </button>
        </footer>
      </div>
    </Dialogo>
  );
}
