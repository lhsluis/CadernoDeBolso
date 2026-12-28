// Feriados estaduais de data fixa, só os que têm lei citada em fonte oficial (Assembleia Legislativa,
// tribunal de justiça, decreto estadual publicado) e conferida nas buscas feitas em dezembro de 2026.
// Conferir de novo no Diário Oficial do estado antes de mudar esta tabela.
//
// Mantidos:
// - Amazonas, 05/09: Lei Promulgada 25/1977, citada no Decreto 37.590/2017 (normasbrasil reproduz o DOE).
// - Acre, 15/06: Lei 14/1964, citada em portarias do TJAC (tjac.jus.br). A data de sanção varia entre fontes;
//   o número da lei é o que vale aqui.
// - São Paulo, 09/07: Lei 9.497/1997, texto no site da Assembleia Legislativa de SP (al.sp.gov.br).
// - Piauí, 19/10: Lei 176/1937, citada no Decreto 21.814/2023 (reproduzido pelo Legisweb a partir do DOE).
// - Rio Grande do Norte, 03/10: Lei 8.913/2006, citada em ato do TJRN (atos.tjrn.jus.br).
// - Rondônia, 04/01: Lei 2.291/2010, citada em atos do TJRO (atos.tjro.jus.br). O estado já transferiu a data
//   por ato administrativo em anos anteriores; esta tabela não afirma transferência.
// - Pernambuco, 06/03: Lei 16.059/2017 (Data Magna), texto anotado no site da Alepe (legis.alepe.pe.gov.br, id=28224).
//   A Lei 13.835/2009 que aparece em outras fontes foi revogada por ela.
//
// Retirados por falta de lei confirmada em fonte oficial (ficam registrados aqui para a próxima revisão):
// - Bahia, 02/07 (Independência da Bahia): só achamos o artigo da Constituição estadual, sem lei.
// - Maranhão, 28/07: Lei 2.457/1964 aparece em notícias; sem texto oficial confirmado. Medida Provisória 313/2020 é
//   exceção de 2020, não vale para o ano.
// - Mato Grosso do Sul, 11/10: "Lei 10/1979" não encontrada; a origem citada é a LC 31/1977 e a Lei 9.093/1995.
// - Pará, 15/08: Lei 5.999/1996 citada só em notícias; o banco de leis da Alepa não foi consultado.
// - Paraíba, 05/08: Lei 3.489/1967 não confirmada; a lei de 2015 (Lei 10.601/2015, segundo notícias) precisa ser conferida.
// - Santa Catarina, 11/08: Lei 12.906/2004 não confirmada; decretos citam a data sem o número da lei.
// - Tocantins, 05/10: Lei 98/1989 citada só em notícias e páginas municipais; a data de 17/11/1989 não foi conferida.
// - Rio Grande do Sul, 20/09: a lei não é consistente entre fontes (4.453/1978, 4.473, 9.405/1991, Decreto 36.180/1995).
// - Rio de Janeiro, 23/04 (Lei 5.198/2008): tem ADI pendente no STF.
// - Alagoas, 16/09: só decreto (68.782/2019), sem lei.
// - Distrito Federal, Goiás, Ceará, Amapá, Roraima, Sergipe, Espírito Santo, Minas Gerais, Mato Grosso, Paraná:
//   sem data fixa com lei confirmada nas buscas (Ceará, Amapá e Roraima citam artigos da Constituição estadual).

export interface FeriadoEstadual {
  /** Mês, 0 a 11. */
  mes: number;
  dia: number;
  nome: string;
  /** Lei ou ato que institui o feriado (para a conferência). */
  lei: string;
  /** Onde a lei foi conferida. */
  fonte: string;
}

const ESTADUAIS: Record<string, FeriadoEstadual[]> = {
  acre: [
    {
      mes: 5,
      dia: 15,
      nome: 'Aniversário do Acre',
      lei: 'Lei 14/1964',
      fonte: 'https://tjac.jus.br/wp-content/uploads/2025/01/Portaria_PRESI_TJAC_26_2025.pdf',
    },
  ],
  amazonas: [
    {
      mes: 8,
      dia: 5,
      nome: 'Elevação do Amazonas a província',
      lei: 'Lei Promulgada 25/1977',
      fonte: 'https://www.normasbrasil.com.br/norma/decreto-37590-2017-am_336411.html',
    },
  ],
  'sao paulo': [
    {
      mes: 6,
      dia: 9,
      nome: 'Revolução Constitucionalista de 1932',
      lei: 'Lei 9.497/1997',
      fonte: 'https://www.al.sp.gov.br/repositorio/legislacao/lei/1997/lei-9497-05.03.1997.html',
    },
  ],
  pernambuco: [
    {
      mes: 2,
      dia: 6,
      nome: 'Revolução Pernambucana de 1817 (Data Magna)',
      lei: 'Lei 16.059/2017',
      fonte: 'https://legis.alepe.pe.gov.br/texto.aspx?id=28224',
    },
  ],
  piaui: [
    {
      mes: 9,
      dia: 19,
      nome: 'Dia do Piauí',
      lei: 'Lei 176/1937',
      fonte: 'https://www.legisweb.com.br/legislacao/?id=442337',
    },
  ],
  'rio grande do norte': [
    {
      mes: 9,
      dia: 3,
      nome: 'Mártires de Cunhaú e Uruaçu',
      lei: 'Lei 8.913/2006',
      fonte: 'https://atos.tjrn.jus.br/files/original14120020240111659ff730308e7.pdf',
    },
  ],
  rondonia: [
    {
      mes: 0,
      dia: 4,
      nome: 'Criação do estado de Rondônia',
      lei: 'Lei 2.291/2010',
      fonte: 'https://atos.tjro.jus.br/files/original09215220251222694945f04899d.pdf',
    },
  ],
};

/** Minúsculas, sem acento: "São Paulo" e "sao paulo" caem na mesma chave. */
export function chaveEstado(nome: string): string {
  return nome
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

/** Feriados estaduais do estado (nome como vem da API). Lista vazia se o estado não tem nenhum confirmado. */
export function feriadosEstaduais(regiao: string): FeriadoEstadual[] {
  return ESTADUAIS[chaveEstado(regiao)] ?? [];
}
