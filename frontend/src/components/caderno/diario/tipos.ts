/** Nota vista na lista e nos links: sem o corpo, com um trecho. `chave` é o dia (AAAA-MM-DD). */
export interface ResumoNota {
  id: string;
  chave: string;
  titulo: string;
  trecho: string;
  /** Momento de criação (ms). Desempata notas do mesmo dia: a mais nova aparece depois na ordem de calendário. */
  criadaEm: number;
}

/** Nota completa, para ler e editar. */
export interface NotaDiario extends ResumoNota {
  corpo: string;
}

export const LIMITE_TITULO_NOTA = 120;
export const LIMITE_CORPO_NOTA = 20000;
/** Quando o contador de caracteres aparece: a partir desta fração do limite. */
export const FRACAO_CONTADOR = 0.9;
