import { useId, useState, type FormEvent } from 'react';
import { activitiesApi } from '../../../api/activities';
import type { Atividade } from '../../../api/types';
import { mensagemParaUsuario } from '../../../lib/apiErrors';
import { dataPorExtenso } from '../../../lib/calendario';
import { dataDeChave } from '../periodos';
import { Adesivo } from '../../../components/caderno/adesivos/Adesivo';
import type { AlvoBusca } from '../useCentralizarItem';

export interface BuscaAtividadesProps {
  /** Abre o dia da atividade encontrada e centraliza o item. */
  onAbrirDia: (alvo: AlvoBusca) => void;
}

const MINIMO = 2;
const MAXIMO = 60;

/**
 * Dia e id do item que a busca mostra: a ocorrência, quando há; senão o primeiro dia da atividade.
 * O id segue o formato de ItemDia.id (atividade|ocorrência|dia), para achar o item na tela.
 */
export function alvoDaBusca(atividade: Atividade): AlvoBusca {
  const dia = atividade.occurrence_date ?? atividade.date;
  return { id: `${atividade.id}|${atividade.occurrence_date ?? ''}|${dia}`, dia, titulo: atividade.title };
}

/** Busca por texto em título e observação. Cada resultado abre o dia da atividade. */
export function BuscaAtividades({ onAbrirDia }: BuscaAtividadesProps) {
  const idBase = useId();
  const [texto, setTexto] = useState('');
  const [resultados, setResultados] = useState<Atividade[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [buscando, setBuscando] = useState(false);
  // A lista fecha ao escolher um resultado (o texto fica no campo); focar o campo ou buscar de novo a reabre.
  const [listaAberta, setListaAberta] = useState(true);

  async function buscar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setListaAberta(true);
    const q = texto.trim();
    if (q.length < MINIMO) {
      setErro(`Digite pelo menos ${MINIMO} letras.`);
      setResultados(null);
      return;
    }
    setBuscando(true);
    setErro(null);
    try {
      setResultados(await activitiesApi.buscar(q.slice(0, MAXIMO)));
    } catch (falha) {
      setResultados(null);
      setErro(mensagemParaUsuario(falha));
    } finally {
      setBuscando(false);
    }
  }

  return (
    <div className="busca">
      <form className="busca__form" role="search" onSubmit={(evento) => void buscar(evento)}>
        <label htmlFor={`${idBase}-campo`} className="busca__rotulo">
          Buscar
        </label>
        <input
          id={`${idBase}-campo`}
          className="busca__campo"
          type="search"
          maxLength={MAXIMO}
          value={texto}
          placeholder="Buscar atividades"
          onChange={(e) => setTexto(e.target.value)}
          onFocus={() => setListaAberta(true)}
        />
        <button type="submit" className="busca__ir" disabled={buscando}>
          {buscando ? 'Buscando…' : 'Buscar'}
        </button>
      </form>

      {erro && (
        <p className="busca__aviso" role="alert">
          {erro}
        </p>
      )}

      {resultados && listaAberta && (
        <ul className="busca__lista" aria-label="Resultados da busca">
          {resultados.length === 0 && <li className="busca__vazio">Nada encontrado.</li>}
          {resultados.map((atividade) => (
            <li key={atividade.id}>
              <button
                type="button"
                className="busca__item"
                onClick={() => {
                  setListaAberta(false);
                  onAbrirDia(alvoDaBusca(atividade));
                }}
              >
                {atividade.sticker && <Adesivo emoji={atividade.sticker} chave={atividade.id} tamanho="pequeno" />}
                <span className="busca__titulo">{atividade.title}</span>
                <span className="busca__data">{dataPorExtenso(dataDeChave(atividade.date))}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
