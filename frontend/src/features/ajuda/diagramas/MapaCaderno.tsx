import { ROTULOS } from './rotulos';

/** Chamada numerada sobre a miniatura: o número liga o desenho à legenda. */
function Chamada({ n }: { n: number }) {
  return <span className="mapa__chamada">{n}</span>;
}

/** Miniatura do caderno no computador: duas páginas, abas dos meses na lateral, cabeçalho com as ações. */
function TelaComputador() {
  return (
    <div className="mapa__tela mapa__tela--computador">
      <div className="mapa__barra">
        <span className="mapa__marca" />
        <div className="mapa__acoes">
          <span className="mapa__botao mapa__botao--lupa">
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <circle cx="6.5" cy="6.5" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
              <path d="M10 10l4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
            <Chamada n={1} />
          </span>
          <span className="mapa__botao">
            {ROTULOS.hoje}
            <Chamada n={2} />
          </span>
          <span className="mapa__visoes">
            <span className="mapa__opcao">{ROTULOS.ano}</span>
            <span className="mapa__opcao mapa__visoes-ativa">{ROTULOS.mes}</span>
            <span className="mapa__opcao">{ROTULOS.semana}</span>
            <span className="mapa__opcao">{ROTULOS.dia}</span>
            <Chamada n={3} />
          </span>
          <span className="mapa__mais">
            +<Chamada n={4} />
          </span>
          <span className="mapa__botao mapa__botao--sino" aria-hidden="true">
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <path d="M8 2.2a4 4 0 0 0-4 4V9L2.8 11h10.4L12 9V6.2a4 4 0 0 0-4-4z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
              <path d="M6.6 13a1.4 1.4 0 0 0 2.8 0" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            <Chamada n={5} />
          </span>
          <span className="mapa__botao">
            {ROTULOS.conta}
            <Chamada n={6} />
          </span>
        </div>
      </div>
      <div className="mapa__folha">
        <div className="mapa__pagina">
          <span className="mapa__linha mapa__linha--titulo" />
          <div className="mapa__grade">
            {Array.from({ length: 35 }, (_, i) => (
              <span key={i} className={`mapa__dia${i === 17 ? ' mapa__dia--hoje' : ''}${i % 6 === 2 ? ' mapa__dia--marca' : ''}`} />
            ))}
          </div>
        </div>
        <div className="mapa__lombada" />
        <div className="mapa__pagina">
          <span className="mapa__linha mapa__linha--titulo" />
          <div className="mapa__lista">
            <span className="mapa__item mapa__item--verde" />
            <span className="mapa__item mapa__item--lavanda" />
            <span className="mapa__item mapa__item--pessego" />
            <Chamada n={8} />
          </div>
          <div className="mapa__postits">
            <span className="mapa__postit mapa__postit--manteiga" />
            <span className="mapa__postit mapa__postit--rosa" />
            <Chamada n={9} />
          </div>
        </div>
        <div className="mapa__abas">
          <span className="mapa__aba mapa__aba--salvia" />
          <span className="mapa__aba mapa__aba--ceu" />
          <span className="mapa__aba mapa__aba--pessego" />
          <span className="mapa__aba mapa__aba--lavanda" />
          <Chamada n={7} />
        </div>
      </div>
    </div>
  );
}

/** Miniatura do celular, como no app: linha de cima (marca, Hoje, lupa, Conta), faixa dos meses, a página,
 *  e embaixo, ao alcance do polegar, as visões com o "+" ao lado. */
function TelaCelular() {
  return (
    <div className="mapa__tela mapa__tela--celular">
      <div className="mapa__barra mapa__barra--celular">
        <span className="mapa__marca" />
        <span className="mapa__acoes-celular">
          <span className="mapa__botao">
            {ROTULOS.hoje}
            <Chamada n={2} />
          </span>
          <span className="mapa__botao mapa__botao--lupa">
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <circle cx="6.5" cy="6.5" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
              <path d="M10 10l4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
            <Chamada n={1} />
          </span>
<span className="mapa__botao mapa__botao--sino" aria-hidden="true">
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <path d="M8 2.2a4 4 0 0 0-4 4V9L2.8 11h10.4L12 9V6.2a4 4 0 0 0-4-4z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
              <path d="M6.6 13a1.4 1.4 0 0 0 2.8 0" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            <Chamada n={5} />
          </span>
          <span className="mapa__botao">
            {ROTULOS.conta}
            <Chamada n={6} />
          </span>
        </span>
      </div>
      <div className="mapa__faixa-meses">
        <span className="mapa__aba mapa__aba--salvia" />
        <span className="mapa__aba mapa__aba--ceu mapa__aba--ativa" />
        <span className="mapa__aba mapa__aba--pessego" />
        <span className="mapa__aba mapa__aba--lavanda" />
        <Chamada n={7} />
      </div>
      <div className="mapa__pagina mapa__pagina--celular">
        <span className="mapa__linha mapa__linha--titulo" />
        <div className="mapa__grade mapa__grade--curta">
          {Array.from({ length: 21 }, (_, i) => (
            <span key={i} className={`mapa__dia${i === 10 ? ' mapa__dia--hoje' : ''}${i % 5 === 1 ? ' mapa__dia--marca' : ''}`} />
          ))}
        </div>
        <div className="mapa__lista">
          <span className="mapa__item mapa__item--lavanda" />
          <span className="mapa__item mapa__item--verde" />
          <Chamada n={8} />
        </div>
        <div className="mapa__postits">
          <span className="mapa__postit mapa__postit--manteiga" />
          <Chamada n={9} />
        </div>
      </div>
      <div className="mapa__rodape-celular">
        <div className="mapa__visoes-celular">
          <span className="mapa__opcao">{ROTULOS.ano}</span>
          <span className="mapa__opcao mapa__visoes-ativa">{ROTULOS.mes}</span>
          <span className="mapa__opcao">{ROTULOS.semana}</span>
          <span className="mapa__opcao">{ROTULOS.dia}</span>
          <Chamada n={3} />
        </div>
        <span className="mapa__mais mapa__mais--celular">
          +<Chamada n={4} />
        </span>
      </div>
    </div>
  );
}

const LEGENDA = [
  { n: 1, nome: ROTULOS.buscar, texto: 'procura atividades pelo título e pela observação.' },
  { n: 2, nome: ROTULOS.hoje, texto: 'volta ao dia de hoje.' },
  { n: 3, nome: `${ROTULOS.ano}, ${ROTULOS.mes}, ${ROTULOS.semana}, ${ROTULOS.dia}`, texto: 'as visões do planner.' },
  { n: 4, nome: '+ rosa', texto: `cria uma atividade (${ROTULOS.novaTarefa}).` },
  { n: 5, nome: 'Sino', texto: 'reúne os avisos dos lembretes; o número mostra quantos ainda não foram lidos.' },
  { n: 6, nome: ROTULOS.conta, texto: `menu com ${ROTULOS.perfil}, ${ROTULOS.categorias} e ${ROTULOS.sair}.` },
  { n: 7, nome: 'Abas dos meses', texto: 'pulam de mês com um toque.' },
  { n: 8, nome: 'Linha do dia', texto: 'as atividades; a caixinha marca como feita.' },
  { n: 9, nome: ROTULOS.postIts, texto: 'notas do dia e da semana.' },
];

/**
 * Mapa do caderno: miniatura com chamadas numeradas e legenda. A miniatura é do tamanho em uso (CSS escolhe
 * computador ou celular). A legenda é o conteúdo lido; a miniatura é só desenho.
 */
export function MapaCaderno() {
  return (
    <figure className="mapa">
      <div className="mapa__miniatura" aria-hidden="true">
        <TelaComputador />
        <TelaCelular />
      </div>
      <ol className="mapa__legenda">
        {LEGENDA.map((item) => (
          <li key={item.n}>
            <span className="mapa__num" aria-hidden="true">
              {item.n}
            </span>
            <span>
              <strong>{item.nome}</strong>: {item.texto}
            </span>
          </li>
        ))}
      </ol>
    </figure>
  );
}
