import { useEffect, useState } from 'react';
import { gravarPreferenciaFeriados, lerPreferenciaFeriados } from './preferencia';

/** Liga e desliga os feriados da conta (guardado no aparelho). */
export function usePreferenciaFeriados(idConta: number | null) {
  const [ligado, setLigado] = useState(() => lerPreferenciaFeriados(idConta));

  useEffect(() => {
    setLigado(lerPreferenciaFeriados(idConta));
  }, [idConta]);

  const alternar = () => {
    const proximo = !ligado;
    gravarPreferenciaFeriados(idConta, proximo);
    setLigado(proximo);
  };

  return { ligado, alternar };
}
