// Armazém em memória com cache por chave. Sem React: a tela assina e recebe o estado por useSyncExternalStore.

export interface EntradaCache<T> {
  dados?: T;
  /** Último pedido enviado (usado pela regra de releitura ao voltar o foco). */
  pedidoEm: number;
  /** Momento da última resposta aceita. */
  buscadoEm?: number;
  carregando: boolean;
  /** Verdadeiro após invalidação: os dados antigos continuam visíveis até a nova resposta. */
  invalido: boolean;
  erro: unknown;
}

export interface Armazem<T> {
  ler(chave: string): EntradaCache<T> | undefined;
  assinar(ouvinte: () => void): () => void;
  /**
   * Busca a chave. Se já há uma busca em andamento para ela, devolve a mesma.
   * Respostas de buscas antigas (superadas ou invalidadas) são descartadas.
   * Nunca rejeita: o erro fica em `erro` da entrada.
   */
  carregar(chave: string, buscar: () => Promise<T>): Promise<void>;
  /** Marca como inválidas as chaves que passam no predicado; cancela buscas em andamento delas. */
  invalidar(predicado: (chave: string) => boolean): void;
  /** Aplica uma mudança otimista em todos os dados já guardados. */
  atualizarTodos(fn: (dados: T) => T): void;
  /** Mantém a chave no cache enquanto houver assinante (devolve a função que solta). */
  reter(chave: string): () => void;
  /** Descarta leituras em andamento (início de uma escrita): a resposta que chegar depois não entra. */
  descartarLeituras(): void;
}

export const LIMITE_CHAVES = 40;
/** Releitura ao voltar o foco: no máximo uma vez a cada 30 s. */
export const INTERVALO_RELEITURA_MS = 30_000;

export function deveRelerAoVoltarFoco(ultimoPedidoEm: number, agora: number, intervaloMs: number = INTERVALO_RELEITURA_MS): boolean {
  return agora - ultimoPedidoEm >= intervaloMs;
}

export function criarArmazem<T>(agora: () => number = Date.now): Armazem<T> {
  const entradas = new Map<string, EntradaCache<T>>();
  const sequencias = new Map<string, number>();
  const voos = new Map<string, Promise<void>>();
  const retencoes = new Map<string, number>();
  const ouvintes = new Set<() => void>();

  const notificar = () => {
    for (const ouvinte of ouvintes) ouvinte();
  };

  // Map guarda a ordem de inserção: remover e regravar move a chave para o fim (uso mais recente).
  // Ao passar do limite, sai a menos usada recentemente, nunca uma com assinante ou leitura em andamento.
  const gravar = (chave: string, entrada: EntradaCache<T>) => {
    entradas.delete(chave);
    entradas.set(chave, entrada);
    if (entradas.size <= LIMITE_CHAVES) return;
    for (const candidata of [...entradas.keys()]) {
      if (entradas.size <= LIMITE_CHAVES) break;
      if (voos.has(candidata) || (retencoes.get(candidata) ?? 0) > 0) continue;
      entradas.delete(candidata);
    }
  };

  const proxima = (chave: string): number => {
    const seq = (sequencias.get(chave) ?? 0) + 1;
    sequencias.set(chave, seq);
    return seq;
  };

  return {
    ler: (chave) => entradas.get(chave),

    assinar(ouvinte) {
      ouvintes.add(ouvinte);
      return () => {
        ouvintes.delete(ouvinte);
      };
    },

    carregar(chave, buscar) {
      const emAndamento = voos.get(chave);
      if (emAndamento) return emAndamento;

      const seq = proxima(chave);
      const anterior = entradas.get(chave);
      const pedidoEm = agora();
      gravar(chave, { ...anterior, pedidoEm, carregando: true, invalido: false, erro: null });
      notificar();

      const voo: Promise<void> = buscar().then(
        (dados) => {
          if (sequencias.get(chave) !== seq) return;
          gravar(chave, { dados, pedidoEm, buscadoEm: agora(), carregando: false, invalido: false, erro: null });
          notificar();
        },
        (erro: unknown) => {
          if (sequencias.get(chave) !== seq) return;
          gravar(chave, { ...entradas.get(chave), pedidoEm, carregando: false, invalido: false, erro });
          notificar();
        },
      );
      const limpar = () => {
        if (voos.get(chave) === voo) voos.delete(chave);
      };
      voos.set(chave, voo);
      void voo.then(limpar, limpar);
      return voo;
    },

    invalidar(predicado) {
      const chaves = new Set<string>([...entradas.keys(), ...voos.keys()]);
      let mudou = false;
      for (const chave of chaves) {
        if (!predicado(chave)) continue;
        proxima(chave);
        voos.delete(chave);
        const atual = entradas.get(chave);
        if (atual) gravar(chave, { ...atual, invalido: true, carregando: false });
        mudou = true;
      }
      if (mudou) notificar();
    },

    reter(chave) {
      retencoes.set(chave, (retencoes.get(chave) ?? 0) + 1);
      const atual = entradas.get(chave);
      if (atual) gravar(chave, atual);
      return () => {
        const n = (retencoes.get(chave) ?? 1) - 1;
        if (n <= 0) retencoes.delete(chave);
        else retencoes.set(chave, n);
      };
    },

    descartarLeituras() {
      let mudou = false;
      for (const chave of [...voos.keys()]) {
        proxima(chave);
        voos.delete(chave);
        const atual = entradas.get(chave);
        if (atual) gravar(chave, { ...atual, carregando: false });
        mudou = true;
      }
      if (mudou) notificar();
    },

    atualizarTodos(fn) {
      let mudou = false;
      // Cópia: gravar regrava a chave (move para o fim) e não pode mudar a iteração.
      for (const [chave, entrada] of [...entradas]) {
        if (entrada.dados === undefined) continue;
        gravar(chave, { ...entrada, dados: fn(entrada.dados) });
        mudou = true;
      }
      if (mudou) notificar();
    },
  };
}
