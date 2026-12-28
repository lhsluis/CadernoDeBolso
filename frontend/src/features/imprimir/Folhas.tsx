import { gradeDoMes, letrasDaSemana, NOMES_DIAS, NOMES_MESES, semanaDe, type DiaCalendario, type InicioSemana } from '../../lib/calendario';
import { dataDeChave, type ItemDia } from '../caderno/periodos';
import type { ItensPorDia } from '../../components/caderno/tipos';
import { nomeCurtoFeriado, rotuloFeriados, type Feriado } from '../feriados/feriados';
import type { Nota } from '../../api/types';
import type { TipoImpressao } from './imprimir';

export interface OpcoesImpressao {
  observacoes: boolean;
  postits: boolean;
  /** Em branco para preencher à mão: sem atividades, observações e post-its (feriados ficam). */
  branco: boolean;
}

export interface FolhaProps {
  tipo: TipoImpressao;
  data: string;
  inicio: InicioSemana;
  titulo: string;
  itens: ItensPorDia<ItemDia>;
  notas: Nota[];
  feriados: Record<string, Feriado[]>;
  opcoes: OpcoesImpressao;
}

/* Medidas em mm, de acordo com a folha A4 (ver Impressao.css). Altura útil paisagem: 190 mm; retrato: 273 mm. */
const ALTURA_GRADE_MAX_MM = 156; // grade do mês ou colunas da semana, sem lista
const ALTURA_GRADE_MIN_MM = 120;
const LINHA_MM = 4.2; // uma linha de atividade em 8 pt
const RESERVA_DIA_MM = 5.5; // número do dia
const RESERVA_FERIADO_MM = 4; // nome do feriado na célula
const LINHA_LISTA_MM = 4.6; // uma linha de atividade em 9 pt
const CARACTERES_POR_LINHA = 44; // aproximação de texto em 9 pt numa coluna da lista
const CABECALHO_BLOCO_MM = 6;
const COLUNAS_LISTA = 3;
/** Quantas atividades um bloco de dia leva antes de ser dividido (com "(continuação)"). */
const BLOCO_MAX = 12;

interface EntradaLista {
  chave: string;
  dia: number;
  item: ItemDia;
}

interface Bloco {
  chave: string;
  rotulo: string;
  itens: ItemDia[];
}

/** Divide as entradas por dia em blocos de até BLOCO_MAX; o dia longo continua com "(continuação)". */
function blocos(entradas: EntradaLista[]): Bloco[] {
  const porDia = new Map<string, EntradaLista[]>();
  for (const entrada of entradas) porDia.set(entrada.chave, [...(porDia.get(entrada.chave) ?? []), entrada]);
  const saida: Bloco[] = [];
  for (const [chave, lista] of porDia) {
    const dia = lista[0].dia;
    for (let i = 0; i < lista.length; i += BLOCO_MAX) {
      const parte = lista.slice(i, i + BLOCO_MAX).map((e) => e.item);
      saida.push({ chave: `${chave}-${i}`, rotulo: i === 0 ? String(dia) : `${dia} (continuação)`, itens: parte });
    }
  }
  return saida;
}

/** Linhas de lista ocupadas, para reservar espaço na folha. */
function alturaLista(lista: Bloco[], opcoes: OpcoesImpressao): number {
  if (lista.length === 0) return 0;
  // Linhas de texto de cada atividade (título mais observação, quando pedida), para não subestimar a lista.
  const linhas = lista.reduce(
    (soma, bloco) =>
      soma +
      bloco.itens.reduce((total, item) => {
        const texto = item.titulo.length + 8 + (opcoes.observacoes && item.nota ? item.nota.length + 3 : 0);
        return total + Math.max(1, Math.ceil(texto / CARACTERES_POR_LINHA));
      }, 0),
    0,
  );
  return 8 + (linhas * LINHA_LISTA_MM + lista.length * CABECALHO_BLOCO_MM) / COLUNAS_LISTA;
}

function marcaFeriado(lista: Feriado[] | undefined) {
  if (!lista?.length) return null;
  return <span className="imp__feriado">{nomeCurtoFeriado(lista[0])}</span>;
}

/** Atividade completa (lista): horário, adesivo, título e observação quando pedida. */
function Etiqueta({ item, opcoes }: { item: ItemDia; opcoes: OpcoesImpressao }) {
  return (
    <span className="imp__etiqueta" style={{ borderLeftColor: item.cor }}>
      {item.horario && <span className="imp__hora">{item.horario} </span>}
      {item.adesivo && <span aria-hidden="true">{item.adesivo} </span>}
      <span className={item.feita ? 'imp__feita' : undefined}>{item.titulo}</span>
      {opcoes.observacoes && item.nota && <span className="imp__obs"> — {item.nota}</span>}
    </span>
  );
}

/** Atividade curta para a grade ou a coluna (uma linha; o texto completo vai para a lista quando precisa). */
function EtiquetaCurta({ item }: { item: ItemDia }) {
  return (
    <span className="imp__etiqueta-curta" style={{ borderLeftColor: item.cor }} title={item.titulo}>
      {item.horario && <span className="imp__hora">{item.horario} </span>}
      <span className={item.feita ? 'imp__feita' : undefined}>{item.titulo}</span>
    </span>
  );
}

function Lista({ titulo, lista, opcoes, rotuloAria }: { titulo: string; lista: Bloco[]; opcoes: OpcoesImpressao; rotuloAria: string }) {
  if (lista.length === 0) return null;
  return (
    <section className="imp__lista" aria-label={rotuloAria}>
      <h3>{titulo}</h3>
      <div className="imp__colunas">
        {lista.map((bloco) => (
          <div key={bloco.chave} className="imp__bloco">
            <strong className="imp__bloco-dia">{bloco.rotulo}</strong>
            {bloco.itens.map((item) => (
              <Etiqueta key={item.id + item.dia} item={item} opcoes={opcoes} />
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}

function Postits({ notas }: { notas: Nota[] }) {
  if (!notas.length) return null;
  return (
    <ul className="imp__postits" aria-label="Post-its">
      {notas.map((nota) => (
        <li key={nota.id}>
          <span className="imp__postit-data">{dataBrasileira(nota.date)}</span>
          <span>{nota.text}</span>
        </li>
      ))}
    </ul>
  );
}

/** Data no formato brasileiro, dd/mm/aaaa. */
export function dataBrasileira(chave: string): string {
  const { ano, mes, dia } = dataDeChave(chave);
  return `${String(dia).padStart(2, '0')}/${String(mes + 1).padStart(2, '0')}/${ano}`;
}

function Cabecalho({ titulo, mes, tipo }: { titulo: string; mes: number; tipo: TipoImpressao }) {
  return (
    <header className="imp__topo">
      <h2>{titulo}</h2>
      {tipo !== 'ano' && (
        <span className={`imp__aba imp__aba--${mes}`} aria-hidden="true">
          {NOMES_MESES[mes].slice(0, 3)}
        </span>
      )}
      <span className="imp__tipo">{tipo === 'ano' ? 'Ano' : tipo === 'mes' ? 'Mês' : tipo === 'semana' ? 'Semana' : 'Dia'}</span>
    </header>
  );
}

function MesFolha({ ano, mes, inicio, itens, feriados, opcoes, titulo }: { ano: number; mes: number; inicio: InicioSemana; titulo: string } & Pick<FolhaProps, 'itens' | 'feriados' | 'opcoes'>) {
  const celulas = gradeDoMes(ano, mes, inicio);
  const semanas = celulas.length / 7;
  const naGrade = (chave: string) => (opcoes.branco ? [] : (itens[chave] ?? []));

  // A grade e a lista dividem a folha: a lista só leva o que não coube na grade ou tem observação.
  let alturaGrade = ALTURA_GRADE_MAX_MM;
  let mostrados: Record<string, number> = {};
  let lista: Bloco[] = [];
  for (let passo = 0; passo < 3; passo++) {
    const linhaMm = alturaGrade / semanas;
    const entradas: EntradaLista[] = [];
    mostrados = {};
    for (const celula of celulas) {
      if (!celula.doMes) continue;
      const todos = naGrade(celula.chave);
      const reserva = RESERVA_DIA_MM + (feriados[celula.chave] ? RESERVA_FERIADO_MM : 0);
      const cap = Math.max(1, Math.floor((linhaMm - reserva) / LINHA_MM));
      const cabe = todos.length <= cap ? todos.length : cap - 1;
      mostrados[celula.chave] = cabe;
      todos.forEach((item, indice) => {
        if (indice >= cabe || (opcoes.observacoes && item.nota)) entradas.push({ chave: celula.chave, dia: celula.dia, item });
      });
    }
    lista = blocos(entradas);
    alturaGrade = Math.max(ALTURA_GRADE_MIN_MM, Math.min(ALTURA_GRADE_MAX_MM, ALTURA_GRADE_MAX_MM - alturaLista(lista, opcoes)));
  }
  const linhaMm = alturaGrade / semanas;
  const letras = letrasDaSemana(inicio);

  return (
    <>
      <div className="imp__letras" aria-hidden="true">
        {letras.map((letra, i) => (
          <span key={i} className="imp__letra">
            {letra}
          </span>
        ))}
      </div>
      <div className="imp__grade-mes" role="grid" aria-label={titulo} style={{ gridTemplateRows: `repeat(${semanas}, ${linhaMm}mm)` }}>
        {celulas.map((celula) => {
          const feriadosDia = celula.doMes ? feriados[celula.chave] : undefined;
          const todos = naGrade(celula.chave);
          const cabe = mostrados[celula.chave] ?? 0;
          const mais = todos.length - cabe;
          return (
            <div key={celula.chave} className={`imp__celula${celula.doMes ? '' : ' imp__celula--fora'}${feriadosDia ? ' imp__celula--feriado' : ''}`}>
              {celula.doMes && (
                <>
                  <span className="imp__numero">{celula.dia}</span>
                  {marcaFeriado(feriadosDia)}
                  {todos.slice(0, cabe).map((item) => (
                    <EtiquetaCurta key={item.id + item.dia} item={item} />
                  ))}
                  {mais > 0 && <span className="imp__mais">+{mais}</span>}
                </>
              )}
            </div>
          );
        })}
      </div>
      <Lista titulo="Detalhes e o que não coube" lista={lista} opcoes={opcoes} rotuloAria="Atividades que não couberam na grade ou têm observação" />
    </>
  );
}

function SemanaFolha({ civil, inicio, itens, feriados, opcoes, titulo }: { civil: { ano: number; mes: number; dia: number }; inicio: InicioSemana; titulo: string } & Pick<FolhaProps, 'itens' | 'feriados' | 'opcoes'>) {
  const dias = semanaDe(civil, inicio);
  const naDia = (chave: string) => (opcoes.branco ? [] : (itens[chave] ?? []));
  let alturaColuna = ALTURA_GRADE_MAX_MM;
  let mostrados: Record<string, number> = {};
  let lista: Bloco[] = [];
  for (let passo = 0; passo < 3; passo++) {
    mostrados = {};
    const entradas: EntradaLista[] = [];
    for (const dia of dias) {
      const todos = naDia(dia.chave);
      const reserva = 8 + (feriados[dia.chave] ? RESERVA_FERIADO_MM : 0);
      const cap = Math.max(1, Math.floor((alturaColuna - reserva) / LINHA_MM));
      const cabe = todos.length <= cap ? todos.length : cap - 1;
      mostrados[dia.chave] = cabe;
      todos.forEach((item, indice) => {
        if (indice >= cabe || (opcoes.observacoes && item.nota)) entradas.push({ chave: dia.chave, dia: dia.dia, item });
      });
    }
    lista = blocos(entradas);
    alturaColuna = Math.max(ALTURA_GRADE_MIN_MM, Math.min(ALTURA_GRADE_MAX_MM, ALTURA_GRADE_MAX_MM - alturaLista(lista, opcoes)));
  }
  return (
    <>
      <div className="imp__semana" style={{ height: `${alturaColuna}mm` }}>
        {dias.map((dia: DiaCalendario) => {
          const todos = naDia(dia.chave);
          const cabe = mostrados[dia.chave] ?? 0;
          const mais = todos.length - cabe;
          return (
            <section key={dia.chave} className="imp__coluna">
              <h3>
                {NOMES_DIAS[dia.diaSemana].slice(0, 3)} <span className="imp__numero">{dia.dia}</span>
              </h3>
              {marcaFeriado(feriados[dia.chave])}
              {todos.slice(0, cabe).map((item) => (
                <EtiquetaCurta key={item.id + item.dia} item={item} />
              ))}
              {mais > 0 && <span className="imp__mais">+{mais}</span>}
            </section>
          );
        })}
      </div>
      <Lista titulo="Detalhes e o que não coube" lista={lista} opcoes={opcoes} rotuloAria={titulo} />
    </>
  );
}

function DiaFolha({ data, itens, feriados, opcoes }: { data: string } & Pick<FolhaProps, 'itens' | 'feriados' | 'opcoes'>) {
  const lista = opcoes.branco ? [] : (itens[data] ?? []);
  const feriadosDia = feriados[data];
  return (
    <>
      {feriadosDia && (
        <p className="imp__feriado-dia">
          {feriadosDia.some((f) => f.tipo === 'feriado') ? 'Feriado' : 'Ponto facultativo'}: {rotuloFeriados(feriadosDia)}
        </p>
      )}
      <ul className="imp__horas">
        {lista.map((item) => (
          <li key={item.id + item.dia}>
            <Etiqueta item={item} opcoes={opcoes} />
          </li>
        ))}
      </ul>
      {!opcoes.branco && lista.length === 0 && <p className="imp__vazio">Nenhuma atividade neste dia.</p>}
      <ul className="imp__linhas-dia" aria-hidden="true">
        {Array.from({ length: 24 }, (_, i) => (
          <li key={i} />
        ))}
      </ul>
    </>
  );
}

function AnoFolha({ ano, inicio, itens, feriados, opcoes }: { ano: number; inicio: InicioSemana } & Pick<FolhaProps, 'itens' | 'feriados' | 'opcoes'>) {
  return (
    <>
      <div className="imp__ano">
        {NOMES_MESES.map((nome, mes) => (
          <section key={mes} className="imp__mes-mini">
            <h3 className={`imp__faixa imp__aba-${mes}`}>{nome}</h3>
            <div className="imp__mini">
              {['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((letra, i) => (
                <span key={`l${i}`} className="imp__mini-letra">
                  {letra}
                </span>
              ))}
              {gradeDoMes(ano, mes, inicio).map((celula) => {
                const temItem = !opcoes.branco && celula.doMes && (itens[celula.chave]?.length ?? 0) > 0;
                const feriadoDia = celula.doMes && feriados[celula.chave];
                return (
                  <span
                    key={celula.chave}
                    className={`imp__mini-dia${celula.doMes ? '' : ' imp__mini-dia--fora'}${feriadoDia ? ' imp__mini-dia--feriado' : ''}${temItem ? ' imp__mini-dia--item' : ''}`}
                  >
                    {celula.doMes ? celula.dia : ''}
                  </span>
                );
              })}
            </div>
          </section>
        ))}
      </div>
      <p className="imp__legenda">Sublinhado: feriado ou ponto facultativo. Ponto embaixo do dia: tem atividade.</p>
    </>
  );
}

export function Folha(props: FolhaProps) {
  const { tipo, data, inicio, titulo, itens, notas, feriados, opcoes } = props;
  const civil = dataDeChave(data);
  const classe = `imp__folha imp__folha--${tipo}`;
  const notasDoPeriodo = opcoes.postits && !opcoes.branco ? notas : [];
  const corpo = (() => {
    switch (tipo) {
      case 'mes':
        return <MesFolha ano={civil.ano} mes={civil.mes} inicio={inicio} itens={itens} feriados={feriados} opcoes={opcoes} titulo={titulo} />;
      case 'semana':
        return <SemanaFolha civil={civil} inicio={inicio} itens={itens} feriados={feriados} opcoes={opcoes} titulo={titulo} />;
      case 'dia':
        return <DiaFolha data={data} itens={itens} feriados={feriados} opcoes={opcoes} />;
      case 'ano':
        return <AnoFolha ano={civil.ano} inicio={inicio} itens={itens} feriados={feriados} opcoes={opcoes} />;
    }
  })();
  return (
    <article className={classe} aria-label={titulo} data-mes={civil.mes}>
      <Cabecalho titulo={titulo} mes={civil.mes} tipo={tipo} />
      {corpo}
      <Postits notas={notasDoPeriodo} />
      <footer className="imp__rodape">Caderno de Bolso</footer>
    </article>
  );
}

