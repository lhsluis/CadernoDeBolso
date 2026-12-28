import { useId, useState, type FormEvent } from 'react';
import { PopoverCor } from '../cor/PopoverCor';
import { Dialogo } from './Dialogo';
import { CATEGORIAS, REPETICOES, type Tarefa } from '../../features/amostra/dados';
import type { DataCivil } from '../../lib/calendario';
import { chaveData } from '../../lib/calendario';
import './caderno.css';

export interface FormularioTarefaProps {
  /** Dia sugerido para a nova tarefa. */
  dataInicial: DataCivil;
  /** Cor inicial, em hex. */
  corInicial: string;
  minhasCores: string[];
  onSalvarCor: (cor: string) => void;
  onRemoverCor: (cor: string) => void;
  onGuardar: (tarefa: Omit<Tarefa, 'id' | 'feita'>, data: DataCivil) => void;
  onFechar: () => void;
  /** Tarefa existente, para editar. Sem ela, o formulário cria uma nova. */
  tarefaEditada?: Tarefa;
}

/** Converte AAAA-MM-DD em data civil; devolve null se o texto não for uma data. */
function dataDeTexto(texto: string): DataCivil | null {
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto);
  if (!partes) return null;
  return { ano: Number(partes[1]), mes: Number(partes[2]) - 1, dia: Number(partes[3]) };
}

/**
 * Prévia do formulário de nova tarefa. No computador, um papel sobreposto ao caderno;
 * no celular, uma folha que sobe de baixo. "Guardar" só acrescenta na amostra, em memória.
 */
export function FormularioTarefa({
  dataInicial,
  corInicial,
  minhasCores,
  onSalvarCor,
  onRemoverCor,
  onGuardar,
  onFechar,
  tarefaEditada,
}: FormularioTarefaProps) {
  const idBase = useId();
  const [titulo, setTitulo] = useState(tarefaEditada?.titulo ?? '');
  const [data, setData] = useState(chaveData(dataInicial));
  const [hora, setHora] = useState(tarefaEditada?.horario ?? '');
  const [categoria, setCategoria] = useState<string>(tarefaEditada?.categoria ?? CATEGORIAS[0]);
  const [cor, setCor] = useState(tarefaEditada?.cor ?? corInicial);
  const [repetir, setRepetir] = useState<string>(tarefaEditada?.repetir ?? REPETICOES[0]);
  const [nota, setNota] = useState(tarefaEditada?.nota ?? '');
  const [erro, setErro] = useState<string | null>(null);

  function guardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const dataEscolhida = dataDeTexto(data);
    if (titulo.trim() === '') {
      setErro('Dê um título para a tarefa.');
      return;
    }
    if (!dataEscolhida) {
      setErro('Escolha uma data válida.');
      return;
    }
    onGuardar(
      {
        titulo: titulo.trim(),
        cor,
        horario: hora || undefined,
        duracao: hora ? 60 : undefined,
        categoria,
        repetir,
        nota: nota.trim() || undefined,
      },
      dataEscolhida,
    );
  }

  return (
    <Dialogo rotulo={tarefaEditada ? 'Editar tarefa' : 'Nova tarefa'} onFechar={onFechar}>
      <form className="nova" aria-labelledby={`${idBase}-titulo`} onSubmit={guardar}>
        <header className="nova__cabecalho">
          <h2 id={`${idBase}-titulo`} className="nova__titulo">
            {tarefaEditada ? 'Editar tarefa' : 'Nova tarefa'}
          </h2>
          <button type="button" className="nova__fechar" onClick={onFechar}>
            Fechar
          </button>
        </header>

        <div className="nova__campos">
          <label className="nova__campo nova__campo--largo">
            <span>Título</span>
            <input
              className="nova__input"
              type="text"
              value={titulo}
              autoFocus
              onChange={(evento) => setTitulo(evento.target.value)}
            />
          </label>

          <label className="nova__campo">
            <span>Data</span>
            <input className="nova__input" type="date" value={data} onChange={(evento) => setData(evento.target.value)} />
          </label>

          <label className="nova__campo">
            <span>Hora (opcional)</span>
            <input className="nova__input" type="time" value={hora} onChange={(evento) => setHora(evento.target.value)} />
          </label>

          <label className="nova__campo">
            <span>Categoria</span>
            <select className="nova__input" value={categoria} onChange={(evento) => setCategoria(evento.target.value)}>
              {CATEGORIAS.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>

          <div className="nova__campo">
            <span>Cor</span>
            <PopoverCor
              nomeTarefa={titulo.trim() || 'nova tarefa'}
              value={cor}
              onChange={setCor}
              minhasCores={minhasCores}
              onSalvarCor={onSalvarCor}
              onRemoverCor={onRemoverCor}
            />
          </div>

          <label className="nova__campo">
            <span>Repetir</span>
            <select className="nova__input" value={repetir} onChange={(evento) => setRepetir(evento.target.value)}>
              {REPETICOES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>

          <label className="nova__campo nova__campo--largo">
            <span>Nota</span>
            <textarea className="nova__input nova__texto" rows={3} value={nota} onChange={(evento) => setNota(evento.target.value)} />
          </label>
        </div>

        {erro && (
          <p className="nova__erro" role="alert">
            {erro}
          </p>
        )}

        <footer className="nova__acoes">
          <button type="button" className="nova__secundario" onClick={onFechar}>
            Cancelar
          </button>
          <button type="submit" className="nova__principal">
            Guardar
          </button>
        </footer>
      </form>
    </Dialogo>
  );
}
