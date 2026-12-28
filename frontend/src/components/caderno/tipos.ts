// Forma mínima de um item do caderno. Atividades reais e tarefas da amostra cabem aqui.

export interface ItemCaderno {
  id: string;
  titulo: string;
  /** Cor de fundo em hex (#rrggbb). */
  cor: string;
  /** Horário em HH:MM. Ausente quando o item não tem hora. */
  horario?: string;
  /** Duração em minutos, usada para o tamanho do bloco na linha do dia. */
  duracao?: number;
  feita: boolean;
  nota?: string;
  /** Adesivo (um emoji), se houver. Opcional: itens da amostra não têm. */
  adesivo?: string | null;
}

/** Itens indexados pela chave AAAA-MM-DD. */
export type ItensPorDia<T extends ItemCaderno = ItemCaderno> = Record<string, T[]>;

/** Com hora primeiro (por horário); sem hora depois, na ordem recebida. */
export function ordenarItens<T extends ItemCaderno>(itens: readonly T[]): T[] {
  return [...itens].sort((a, b) => {
    if (a.horario && b.horario) return a.horario.localeCompare(b.horario);
    if (a.horario) return -1;
    if (b.horario) return 1;
    return 0;
  });
}
