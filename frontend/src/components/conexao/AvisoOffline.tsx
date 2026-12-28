import { useSyncExternalStore } from 'react';
import { useSemInternet } from '../../lib/conexao';
import { assinarUsoOffline, dataMaisAntigaLeitura, usoOffline } from '../../lib/leituraOffline';

/** Data curta para o aviso, ex.: 28/12, 18:38. */
function dataCurta(instante: number): string {
  return new Date(instante).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

/**
 * Aviso discreto no topo quando a tela mostra o que foi salvo neste aparelho: sem internet, ou com internet
 * mas sem resposta do servidor. A data é a MAIS ANTIGA em uso. Some quando as leituras voltam a dar certo.
 */
export function AvisoOffline() {
  const semInternet = useSemInternet();
  const emUso = useSyncExternalStore(assinarUsoOffline, usoOffline, () => null);
  if (!semInternet && emUso === null) return null;

  const data = emUso ?? dataMaisAntigaLeitura();
  const quando = data === null ? 'nada salvo neste aparelho' : `salvo em ${dataCurta(data)}`;
  const texto = semInternet ? `Sem internet · ${quando}` : `Sem resposta do servidor · ${quando}`;

  return (
    <p className="aviso-offline" role="status">
      {texto}
    </p>
  );
}
