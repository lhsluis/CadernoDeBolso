import { useId, useState, type KeyboardEvent } from 'react';
import { weatherApi } from '../../api/weather';
import type { CidadeBusca } from '../../api/types';
import { Aviso } from '../../components/ui/Aviso';
import { Botao } from '../../components/ui/Botao';
import { mensagemErro } from '../../lib/apiErrors';
import { invalidarPrevisao } from '../caderno/dados/usePrevisao';
import { useAuth } from '../auth/AuthContext';
import { MINIMO_LETRAS_BUSCA, proximoIndice, rotuloCidade } from './cidade';
import { useBuscaCidades } from './useBuscaCidades';
import './MinhaCidade.css';

type AvisoEstado = { tom: 'sucesso' | 'erro'; texto: string } | null;

/** Cidade da previsão do tempo (post-it do caderno). Combobox com lista acessível por teclado. */
export function MinhaCidade() {
  const { user, refreshUser } = useAuth();
  const [termo, setTermo] = useState('');
  const [aberta, setAberta] = useState(false);
  const [ativo, setAtivo] = useState(-1);
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState<AvisoEstado>(null);
  const { resultados, buscando, erro } = useBuscaCidades(termo);
  const idBase = useId();
  const idLista = `${idBase}-lista`;
  const cidadeAtual = user?.city ?? null;
  const mostrarLista = aberta && termo.trim().length >= MINIMO_LETRAS_BUSCA;

  const escolher = async (cidade: CidadeBusca) => {
    setSalvando(true);
    setAviso(null);
    try {
      await weatherApi.definirCidade(cidade.id);
      await refreshUser();
      invalidarPrevisao(user?.id ?? null);
      setTermo('');
      setAberta(false);
      setAviso({ tom: 'sucesso', texto: `Cidade salva: ${rotuloCidade(cidade)}.` });
    } catch (falha) {
      setAviso({ tom: 'erro', texto: mensagemErro(falha) });
    } finally {
      setSalvando(false);
    }
  };

  const remover = async () => {
    setSalvando(true);
    setAviso(null);
    try {
      await weatherApi.removerCidade();
      await refreshUser();
      invalidarPrevisao(user?.id ?? null);
      setAviso({ tom: 'sucesso', texto: 'Cidade removida.' });
    } catch (falha) {
      setAviso({ tom: 'erro', texto: mensagemErro(falha) });
    } finally {
      setSalvando(false);
    }
  };

  const aoTeclar = (evento: KeyboardEvent<HTMLInputElement>) => {
    if (evento.key === 'Escape') {
      setAberta(false);
      setAtivo(-1);
      return;
    }
    if (evento.key === 'Enter') {
      if (mostrarLista && ativo >= 0 && resultados[ativo]) {
        evento.preventDefault();
        void escolher(resultados[ativo]);
      }
      return;
    }
    const proximo = proximoIndice(ativo, resultados.length, evento.key);
    if (proximo >= 0 && mostrarLista) {
      evento.preventDefault();
      setAtivo(proximo);
    } else if (['ArrowDown', 'ArrowUp'].includes(evento.key)) {
      setAberta(true);
    }
  };

  const idOpcao = (indice: number) => `${idBase}-opcao-${indice}`;

  return (
    <section className="papel folha cidade" aria-labelledby={`${idBase}-titulo`}>
      <h2 id={`${idBase}-titulo`} className="titulo-secao titulo-secao--menor">
        Minha cidade
      </h2>
      <p className="texto-suave">Usada só para mostrar a previsão do tempo no caderno.</p>

      {aviso ? <Aviso tom={aviso.tom === 'erro' ? 'erro' : 'sucesso'}>{aviso.texto}</Aviso> : null}

      {cidadeAtual ? (
        <div className="cidade__atual">
          <p>
            <span className="campo__rotulo">Cidade atual</span>
            <span className="cidade__nome">{rotuloCidade(cidadeAtual)}</span>
          </p>
          <div className="cidade__acoes">
            <Botao tom="papel" onClick={() => document.getElementById(`${idBase}-busca`)?.focus()} disabled={salvando}>
              Trocar cidade
            </Botao>
            <Botao tom="papel" onClick={() => void remover()} carregando={salvando}>
              Remover
            </Botao>
          </div>
        </div>
      ) : (
        <p className="texto-suave">Nenhuma cidade escolhida ainda.</p>
      )}

      <div className="campo cidade__busca">
        <label htmlFor={`${idBase}-busca`} className="campo__rotulo">
          {cidadeAtual ? 'Trocar por outra cidade' : 'Buscar cidade'}
        </label>
        <input
          id={`${idBase}-busca`}
          className="campo__input"
          type="text"
          role="combobox"
          autoComplete="off"
          aria-autocomplete="list"
          aria-expanded={mostrarLista}
          aria-controls={idLista}
          aria-activedescendant={mostrarLista && ativo >= 0 ? idOpcao(ativo) : undefined}
          aria-describedby={`${idBase}-dica`}
          value={termo}
          onChange={(e) => {
            setTermo(e.target.value);
            setAberta(true);
            setAtivo(-1);
          }}
          onFocus={() => setAberta(true)}
          onBlur={() => setAberta(false)}
          onKeyDown={aoTeclar}
        />
        <p id={`${idBase}-dica`} className="campo__dica">
          Digite pelo menos {MINIMO_LETRAS_BUSCA} letras.
        </p>

        {mostrarLista ? (
          <div className="cidade__resultados">
            {buscando ? (
              <p className="texto-suave" role="status">
                Buscando cidades…
              </p>
            ) : null}
            {!buscando && erro ? <Aviso tom="erro">{erro}</Aviso> : null}
            {!buscando && !erro && resultados.length === 0 ? (
              <p className="texto-suave" role="status">
                Nenhuma cidade encontrada.
              </p>
            ) : null}
            {resultados.length > 0 ? (
              <ul id={idLista} role="listbox" aria-label="Cidades encontradas" className="cidade__lista">
                {resultados.map((cidade, indice) => (
                  <li
                    key={cidade.id}
                    id={idOpcao(indice)}
                    role="option"
                    aria-selected={indice === ativo}
                    className={indice === ativo ? 'cidade__opcao cidade__opcao--ativa' : 'cidade__opcao'}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      void escolher(cidade);
                    }}
                    onMouseEnter={() => setAtivo(indice)}
                  >
                    {rotuloCidade(cidade)}
                  </li>
                ))}
              </ul>
            ) : (
              <ul id={idLista} role="listbox" aria-label="Cidades encontradas" hidden />
            )}
          </div>
        ) : null}
      </div>
    </section>
  );
}
