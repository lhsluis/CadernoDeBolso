import { useId, useState, type FormEvent } from 'react';
import { CORES_PRONTAS } from '../../../components/cor/paleta';
import { PopoverCor } from '../../../components/cor/PopoverCor';
import { Dialogo } from '../../../components/caderno/Dialogo';
import { mensagemParaUsuario } from '../../../lib/apiErrors';
import { useCategorias } from '../dados/useCategorias';
import './Dialogos.css';

export interface CategoriasDialogoProps {
  onFechar: () => void;
  /** Cores salvas pelo usuário (seletor livre, como nas atividades). */
  cores: string[];
  onSalvarCor: (cor: string) => Promise<void>;
  onRemoverCor: (cor: string) => Promise<void>;
}

/**
 * Painel de categorias: criar, renomear, trocar a cor e excluir. Excluir uma categoria não apaga
 * atividades: elas ficam sem categoria.
 */
export function CategoriasDialogo({ onFechar, cores, onSalvarCor, onRemoverCor }: CategoriasDialogoProps) {
  const idBase = useId();
  const { itens, carregando, erro, criar, editar, excluir, recarregar } = useCategorias();
  const [nome, setNome] = useState('');
  const [cor, setCor] = useState<string>(CORES_PRONTAS[0].hex);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function executar(acao: () => Promise<void>) {
    setMensagem(null);
    setOcupado(true);
    try {
      await acao();
    } catch (falha) {
      setMensagem(mensagemParaUsuario(falha));
    } finally {
      setOcupado(false);
    }
  }

  async function adicionar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const texto = nome.trim();
    if (!texto) {
      setMensagem('Dê um nome para a categoria.');
      return;
    }
    await executar(async () => {
      await criar({ name: texto, color: cor });
      setNome('');
    });
  }

  return (
    <Dialogo rotulo="Categorias" onFechar={onFechar}>
      <section className="nova categorias" aria-labelledby={`${idBase}-titulo`}>
        <header className="nova__cabecalho">
          <h2 id={`${idBase}-titulo`} className="nova__titulo">
            Categorias
          </h2>
          <button type="button" className="nova__fechar" onClick={onFechar}>
            Fechar
          </button>
        </header>

        {erro && (
          <p className="nova__erro" role="alert">
            {erro} <button type="button" className="botao-tentar" onClick={() => void recarregar()}>Tentar de novo</button>
          </p>
        )}
        {carregando && itens === undefined && <p className="texto-suave">Carregando categorias…</p>}

        <ul className="categorias__lista">
          {(itens ?? []).map((categoria) => (
            <li key={categoria.id} className="categorias__item">
              <div className="categorias__cores" role="group" aria-label={`Cor de ${categoria.name}`}>
                {CORES_PRONTAS.map((item) => (
                  <button
                    key={item.hex}
                    type="button"
                    className="cores-form__amostra"
                    style={{ backgroundColor: item.hex }}
                    aria-label={`${item.nome} para ${categoria.name}`}
                    aria-pressed={categoria.color.toLowerCase() === item.hex}
                    disabled={ocupado}
                    onClick={() => void executar(() => editar(categoria.id, { color: item.hex }))}
                  />
                ))}
                <PopoverCor
                  nomeTarefa={categoria.name}
                  value={categoria.color}
                  onChange={(hex) => void executar(() => editar(categoria.id, { color: hex }))}
                  minhasCores={cores}
                  onSalvarCor={(hex) => void executar(() => onSalvarCor(hex))}
                  onRemoverCor={(hex) => void executar(() => onRemoverCor(hex))}
                />
              </div>
              <RenomearCategoria
                nomeAtual={categoria.name}
                disabled={ocupado}
                onRenomear={(novo) => void executar(() => editar(categoria.id, { name: novo }))}
              />
              <button
                type="button"
                className="detalhe__acao detalhe__acao--perigo"
                disabled={ocupado}
                onClick={() => void executar(() => excluir(categoria.id))}
              >
                Excluir
              </button>
            </li>
          ))}
        </ul>

        {itens !== undefined && itens.length === 0 && <p className="texto-suave">Nenhuma categoria ainda.</p>}

        <form className="categorias__nova" onSubmit={(evento) => void adicionar(evento)}>
          <label className="nova__campo">
            <span>Nova categoria</span>
            <input className="nova__input" type="text" maxLength={40} value={nome} onChange={(e) => setNome(e.target.value)} />
          </label>
          <div className="cores-form__amostras" role="group" aria-label="Cor da nova categoria">
            {CORES_PRONTAS.map((item) => (
              <button
                key={item.hex}
                type="button"
                className="cores-form__amostra"
                style={{ backgroundColor: item.hex }}
                aria-label={item.nome}
                aria-pressed={cor === item.hex}
                onClick={() => setCor(item.hex)}
              />
            ))}
            <PopoverCor
              nomeTarefa="nova categoria"
              value={cor}
              onChange={setCor}
              minhasCores={cores}
              onSalvarCor={(hex) => void executar(() => onSalvarCor(hex))}
              onRemoverCor={(hex) => void executar(() => onRemoverCor(hex))}
            />
          </div>
          <button type="submit" className="nova__principal" disabled={ocupado}>
            Criar categoria
          </button>
        </form>

        {mensagem && (
          <p className="nova__erro" role="alert">
            {mensagem}
          </p>
        )}
      </section>
    </Dialogo>
  );
}

function RenomearCategoria({ nomeAtual, disabled, onRenomear }: { nomeAtual: string; disabled: boolean; onRenomear: (novo: string) => void }) {
  const [valor, setValor] = useState(nomeAtual);
  const texto = valor.trim();
  const mudou = texto !== '' && texto !== nomeAtual;
  return (
    <form
      className="categorias__nome"
      onSubmit={(evento) => {
        evento.preventDefault();
        if (mudou) onRenomear(texto);
        else setValor(nomeAtual);
      }}
    >
      <input
        className="nova__input"
        type="text"
        maxLength={40}
        aria-label={`Nome de ${nomeAtual}`}
        value={valor}
        onChange={(e) => setValor(e.target.value)}
      />
      <button type="submit" className="detalhe__acao" disabled={disabled || !mudou}>
        Renomear
      </button>
    </form>
  );
}
