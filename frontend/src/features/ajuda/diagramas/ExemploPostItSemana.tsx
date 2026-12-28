import { ExemploMoldura } from './ExemploMoldura';

/** Post-it da semana com três prioridades, uma por linha, como no limite da visão Semana. */
export function ExemploPostItSemana() {
  return (
    <ExemploMoldura>
      <div className="exemplo__postit exemplo__postit--manteiga">
        <ol>
          <li>Fechar o relatório do mês</li>
          <li>Academia três vezes</li>
          <li>Ligar para a dentista</li>
        </ol>
      </div>
    </ExemploMoldura>
  );
}
