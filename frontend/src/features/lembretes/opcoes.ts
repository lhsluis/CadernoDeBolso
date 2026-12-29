// Opções do campo "Lembrar" e regras do que cabe em cada tipo de atividade. Funções puras (testadas).

export interface OpcaoLembrete {
  valor: string;
  rotulo: string;
}

/** Atividade com horário: na hora, antecedências e um dia antes. */
export const OPCOES_COM_HORARIO: readonly OpcaoLembrete[] = [
  { valor: '', rotulo: 'Nenhum' },
  { valor: 'at', rotulo: 'Na hora' },
  { valor: '10m', rotulo: '10 minutos antes' },
  { valor: '30m', rotulo: '30 minutos antes' },
  { valor: '1h', rotulo: '1 hora antes' },
  { valor: '1d', rotulo: '1 dia antes' },
];

/** Atividade sem horário: no dia às 8h ou na véspera às 20h. */
export const OPCOES_DIA_INTEIRO: readonly OpcaoLembrete[] = [
  { valor: '', rotulo: 'Nenhum' },
  { valor: 'day8', rotulo: 'No dia, às 8h' },
  { valor: 'eve20', rotulo: 'Na véspera, às 20h' },
];

/** Máximo de lembretes por atividade (igual ao servidor). */
export const MAXIMO_LEMBRETES = 2;

export function opcoesParaAtividade(temHorario: boolean): readonly OpcaoLembrete[] {
  return temHorario ? OPCOES_COM_HORARIO : OPCOES_DIA_INTEIRO;
}

/** Valor escolhido que não cabe no tipo atual vira "Nenhum" (troca de horário com lembrete escolhido). */
export function valorCompativel(valor: string, temHorario: boolean): string {
  return opcoesParaAtividade(temHorario).some((opcao) => opcao.valor === valor) ? valor : '';
}

/** Lista limpa para enviar: sem vazios, sem repetidos, no máximo dois. */
export function lembretesEscolhidos(valores: readonly string[]): string[] {
  const unicos: string[] = [];
  for (const valor of valores) {
    if (valor && !unicos.includes(valor) && unicos.length < MAXIMO_LEMBRETES) unicos.push(valor);
  }
  return unicos;
}
