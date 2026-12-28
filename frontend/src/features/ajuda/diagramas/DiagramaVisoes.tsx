import { ROTULOS } from './rotulos';

/** Ano: doze meses de uma vez, com as cores das atividades. */
function MiniAno() {
  return (
    <span className="visao__tela visao__tela--ano">
      {Array.from({ length: 12 }, (_, i) => (
        <span key={i} className="visao__mes">
          <span className={`visao__ponto visao__ponto--${['salvia', 'ceu', 'pessego', 'lavanda'][i % 4]}`} />
        </span>
      ))}
    </span>
  );
}

/** Mês: grade de dias, com atividades como barrinhas. */
function MiniMes() {
  return (
    <span className="visao__tela visao__tela--mes">
      {Array.from({ length: 28 }, (_, i) => (
        <span key={i} className={`visao__casa${i % 5 === 2 ? ' visao__casa--barra' : ''}`} />
      ))}
    </span>
  );
}

/** Semana: sete colunas, uma por dia, com as atividades empilhadas. */
function MiniSemana() {
  return (
    <span className="visao__tela visao__tela--semana">
      {[2, 0, 1, 3, 0, 2, 1].map((n, i) => (
        <span key={i} className="visao__coluna">
          {Array.from({ length: n }, (_, j) => (
            <span key={j} className={`visao__bloco visao__bloco--${['salvia', 'lavanda', 'pessego'][(i + j) % 3]}`} />
          ))}
        </span>
      ))}
    </span>
  );
}

/** Dia: a linha das horas, com os blocos no horário. */
function MiniDia() {
  return (
    <span className="visao__tela visao__tela--dia">
      <span className="visao__bloco visao__bloco--ceu visao__bloco--dia-1" />
      <span className="visao__bloco visao__bloco--manteiga visao__bloco--dia-2" />
      <span className="visao__bloco visao__bloco--rosa visao__bloco--dia-3" />
    </span>
  );
}

const VISOES = [
  { nome: ROTULOS.ano, frase: 'O ano inteiro: as cores mostram onde o tempo foi.', Miniatura: MiniAno },
  { nome: ROTULOS.mes, frase: 'Um mês em grade: cada dia com as suas atividades.', Miniatura: MiniMes },
  { nome: ROTULOS.semana, frase: 'Sete colunas, uma por dia: para planejar a semana.', Miniatura: MiniSemana },
  { nome: ROTULOS.dia, frase: 'Um dia por inteiro: horários, blocos e post-its.', Miniatura: MiniDia },
];

/** As quatro visões, do mais amplo ao mais detalhado, cada uma com o uso numa frase. */
export function DiagramaVisoes() {
  return (
    <figure className="figura visoes-guia">
      <p className="figura__legenda figura__legenda--topo">Do mais amplo ao mais detalhado:</p>
      <ul className="visoes-guia__lista">
        {VISOES.map(({ nome, frase, Miniatura }) => (
          <li key={nome} className="visoes-guia__item">
            <span aria-hidden="true">
              <Miniatura />
            </span>
            <span className="visoes-guia__nome">{nome}</span>
            <span className="visoes-guia__frase">{frase}</span>
          </li>
        ))}
      </ul>
    </figure>
  );
}
