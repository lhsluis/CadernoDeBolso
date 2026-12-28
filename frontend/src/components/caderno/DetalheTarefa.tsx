import { useId } from 'react';
import { CORES_PRONTAS } from '../cor/paleta';
import type { Tarefa } from '../../features/amostra/dados';
import { Dialogo } from './Dialogo';
import './caderno.css';

export interface DetalheTarefaProps {
  tarefa: Tarefa;
  /** Data por extenso, já formatada (ex.: "Segunda-feira, 28 de dezembro de 2026"). */
  dataTexto: string;
  onEditar: () => void;
  onConcluir: () => void;
  onExcluir: () => void;
  onFechar: () => void;
}

function nomeDaCor(hex: string): string {
  return CORES_PRONTAS.find((cor) => cor.hex.toLowerCase() === hex.toLowerCase())?.nome ?? hex;
}

/**
 * Detalhe da tarefa num papel: no computador, um papel no centro; no celular, uma folha inferior.
 * Esc fecha e o foco volta para quem abriu. A observação aparece inteira, com as quebras de linha.
 */
export function DetalheTarefa({ tarefa, dataTexto, onEditar, onConcluir, onExcluir, onFechar }: DetalheTarefaProps) {
  const idBase = useId();

  const duracaoTexto = tarefa.duracao ? ` (${tarefa.duracao} min)` : '';

  return (
    <Dialogo rotulo={tarefa.titulo} onFechar={onFechar}>
      <div className="detalhe">
        <header className="detalhe__cabecalho">
          <span className="detalhe__cor" style={{ backgroundColor: tarefa.cor }} aria-hidden="true" />
          <h2 id={`${idBase}-titulo`} className="detalhe__titulo">
            {tarefa.titulo}
          </h2>
          <button type="button" className="detalhe__fechar" onClick={onFechar}>
            Fechar
          </button>
        </header>

        <dl className="detalhe__dados">
          <div>
            <dt>Data</dt>
            <dd>{dataTexto}</dd>
          </div>
          <div>
            <dt>Horário</dt>
            <dd>{tarefa.horario ? `${tarefa.horario}${duracaoTexto}` : 'Sem hora'}</dd>
          </div>
          <div>
            <dt>Categoria</dt>
            <dd>{tarefa.categoria ?? 'Sem categoria'}</dd>
          </div>
          <div>
            <dt>Cor</dt>
            <dd className="detalhe__cor-nome">
              <span className="detalhe__amostra-cor" style={{ backgroundColor: tarefa.cor }} aria-hidden="true" />
              {nomeDaCor(tarefa.cor)}
            </dd>
          </div>
          <div>
            <dt>Repetição</dt>
            <dd>{tarefa.repetir ?? 'Não repete'}</dd>
          </div>
          <div>
            <dt>Situação</dt>
            <dd>{tarefa.feita ? 'Concluída' : 'Pendente'}</dd>
          </div>
        </dl>

        <section className="detalhe__observacao" aria-labelledby={`${idBase}-obs`}>
          <h3 id={`${idBase}-obs`} className="detalhe__subtitulo">
            Observação
          </h3>
          {tarefa.nota ? (
            <p className="detalhe__nota">{tarefa.nota}</p>
          ) : (
            <p className="detalhe__nota detalhe__nota--vazia">Nenhuma observação escrita.</p>
          )}
        </section>

        <footer className="detalhe__acoes">
          <button type="button" className="detalhe__acao detalhe__acao--perigo" onClick={onExcluir}>
            Excluir
          </button>
          <button type="button" className="detalhe__acao" onClick={onEditar}>
            Editar
          </button>
          <button type="button" className="nova__principal" onClick={onConcluir}>
            {tarefa.feita ? 'Reabrir' : 'Concluir'}
          </button>
        </footer>
      </div>
    </Dialogo>
  );
}
