import { useEffect, useState } from 'react';
import { weatherApi } from '../../api/weather';
import type { CidadeBusca } from '../../api/types';
import { mensagemErro } from '../../lib/apiErrors';
import { ATRASO_BUSCA_MS, deveBuscar } from './cidade';

export interface BuscaCidades {
  resultados: CidadeBusca[];
  buscando: boolean;
  erro: string | null;
}

/** Busca cidades com espera de 300 ms. Respostas de termos antigos são descartadas. */
export function useBuscaCidades(termo: string): BuscaCidades {
  const [resultados, setResultados] = useState<CidadeBusca[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!deveBuscar(termo)) {
      setResultados([]);
      setBuscando(false);
      setErro(null);
      return;
    }
    let ativo = true;
    setBuscando(true);
    const temporizador = window.setTimeout(() => {
      weatherApi.buscarCidades(termo.trim()).then(
        (lista) => {
          if (!ativo) return;
          setResultados(lista);
          setErro(null);
          setBuscando(false);
        },
        (falha: unknown) => {
          if (!ativo) return;
          setResultados([]);
          setErro(mensagemErro(falha));
          setBuscando(false);
        },
      );
    }, ATRASO_BUSCA_MS);
    return () => {
      ativo = false;
      window.clearTimeout(temporizador);
    };
  }, [termo]);

  return { resultados, buscando, erro };
}
