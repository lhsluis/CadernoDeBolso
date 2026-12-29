// Atividades do intervalo. Escritas de item (concluir, cor, mover) são otimistas, em fila por item, com reversão
// e invalidação só quando a fila esvazia. Edições de série e de ocorrência enviam só os campos que mudaram.
import { useCallback, useState } from 'react';
import { activitiesApi } from '../../../api/activities';
import type { Atividade, AtividadeCorpo } from '../../../api/types';
import { mensagemErro } from '../../../lib/apiErrors';
import { useAuth } from '../../auth/AuthContext';
import { armazensDoUsuario } from './armazens';
import { CHAVE_UNICA, chaveIntervalo, faixaDoItem, predicadoAfetado, type Faixa } from './chaves';
import { corpoDeAtividade, corpoDeOcorrencia, diferencasDeSerie } from './corpo';
import { escreverOtimista } from './escritas';
import { mensagemFalhaAcao, type AcaoOtimista } from './mensagens';
import { alvoDe, aplicarCampos, aplicarCorDaSerie, camposDeCor, type CamposOtimistas } from './otimismo';
import { diferencaEmDias, somarDias } from './rascunhoAtividade';
import { useRecurso } from './useRecurso';

export interface ResultadoAtividades {
  /** undefined até a primeira resposta. */
  itens: Atividade[] | undefined;
  carregando: boolean;
  /** Carregando com dados já na tela (período trocado ou releitura). */
  atualizando: boolean;
  /** Mensagem em português quando a leitura falha. */
  erro: string | null;
  /** Mensagem quando uma ação otimista falhou (a tela já voltou ao estado confirmado). */
  aviso: string | null;
  limparAviso: () => void;
  recarregar: () => Promise<void>;
  /** Lê a série inteira (data = início da série). Use antes de editar a série. */
  carregarSerie: (item: Atividade) => Promise<Atividade>;
  /** Cria a atividade e devolve o id (os lembretes são guardados depois, com esse id). */
  criar: (corpo: AtividadeCorpo) => Promise<number>;
  /** Envia só os campos que mudaram em relação à série como ela está no servidor. */
  editarSerie: (serie: Atividade, corpo: AtividadeCorpo) => Promise<void>;
  /** Envia só title, note, date, start_time, end_time e color que mudaram nesta ocorrência. */
  editarOcorrencia: (item: Atividade, corpo: AtividadeCorpo) => Promise<void>;
  excluirSerie: (item: Atividade) => Promise<void>;
  cancelarOcorrencia: (item: Atividade) => Promise<void>;
  /** false se o servidor recusou. */
  concluir: (item: Atividade, feito: boolean) => Promise<boolean>;
  /** Cor null = herda da categoria. serie=true pinta a série e todas as ocorrências que herdam. */
  mudarCor: (item: Atividade, cor: string | null, serie?: boolean) => Promise<boolean>;
  /** Move a ocorrência (ou a atividade). Período acompanha o deslocamento. */
  mover: (item: Atividade, novaData: string) => Promise<boolean>;
}

const chaveItem = (item: Atividade): string => `${item.id}|${item.occurrence_date ?? ''}`;
const chaveSerie = (id: number): string => `${id}|serie`;

function faixasDo(...itens: Array<Pick<Atividade, 'date' | 'end_date' | 'recurrence'>>): Faixa[] | 'todas' {
  if (itens.some((i) => i.recurrence !== null)) return 'todas';
  return itens.map((i) => faixaDoItem(i.date, i.end_date));
}

export function useAtividades(from: string, to: string): ResultadoAtividades {
  const { user } = useAuth();
  const armazens = armazensDoUsuario(user?.id ?? null);
  const armazem = armazens.atividades;
  const chave = chaveIntervalo(from, to);
  const entrada = useRecurso(armazem, chave, () => activitiesApi.listar(from, to));
  const [aviso, setAviso] = useState<string | null>(null);

  const invalidar = useCallback((faixas: Faixa[] | 'todas') => armazem.invalidar(predicadoAfetado(faixas)), [armazem]);

  const recarregar = useCallback(() => armazem.carregar(chave, () => activitiesApi.listar(from, to)), [armazem, chave, from, to]);

  const carregarSerie = useCallback((item: Atividade) => activitiesApi.obter(item.id), []);

  const criar = useCallback(
    async (corpo: AtividadeCorpo) => {
      armazem.descartarLeituras();
      const criada = await activitiesApi.criar(corpo);
      invalidar(corpo.recurrence ? 'todas' : [faixaDoItem(corpo.date, corpo.end_date)]);
      return criada.id;
    },
    [armazem, invalidar],
  );

  const editarSerie = useCallback(
    async (serie: Atividade, corpo: AtividadeCorpo) => {
      const patch = diferencasDeSerie(corpoDeAtividade(serie), corpo);
      if (Object.keys(patch).length === 0) return;
      armazem.descartarLeituras();
      await activitiesApi.editarSerie(serie.id, patch);
      invalidar(faixasDo(serie, { date: corpo.date, end_date: corpo.end_date, recurrence: corpo.recurrence }));
    },
    [armazem, invalidar],
  );

  const editarOcorrencia = useCallback(
    async (item: Atividade, corpo: AtividadeCorpo) => {
      if (!item.occurrence_date) throw new Error('editarOcorrencia exige uma ocorrência repetida');
      const patch = corpoDeOcorrencia(item, corpo);
      if (Object.keys(patch).length === 0) return;
      armazem.descartarLeituras();
      await activitiesApi.editarOcorrencia(item.id, item.occurrence_date, patch);
      invalidar('todas');
    },
    [armazem, invalidar],
  );

  const excluirSerie = useCallback(
    async (item: Atividade) => {
      armazem.descartarLeituras();
      await activitiesApi.excluirSerie(item.id);
      invalidar(faixasDo(item));
    },
    [armazem, invalidar],
  );

  const cancelarOcorrencia = useCallback(
    async (item: Atividade) => {
      if (!item.occurrence_date) throw new Error('cancelarOcorrencia exige uma ocorrência repetida');
      armazem.descartarLeituras();
      await activitiesApi.cancelarOcorrencia(item.id, item.occurrence_date);
      invalidar(faixasDo(item));
    },
    [armazem, invalidar],
  );

  /** Escrita otimista em fila: reverte se falhar, invalida quando a fila esvazia. */
  const escrever = useCallback(
    (op: {
      chave: string;
      campos: CamposOtimistas;
      base: CamposOtimistas;
      aplicar: (c: CamposOtimistas) => void;
      reverter?: () => void;
      enviar: () => Promise<void>;
      faixas: Faixa[] | 'todas';
      acao: AcaoOtimista;
    }): Promise<boolean> => {
      armazem.descartarLeituras();
      return escreverOtimista<CamposOtimistas>({
        chave: op.chave,
        campos: op.campos,
        base: op.base,
        aplicar: op.aplicar,
        reverter: op.reverter,
        enviar: async () => {
          try {
            await op.enviar();
          } catch (erro) {
            setAviso(mensagemFalhaAcao(op.acao, erro));
            throw erro;
          }
        },
        finalizar: () => invalidar(op.faixas),
      });
    },
    [armazem, invalidar],
  );

  const concluir = useCallback(
    (item: Atividade, feito: boolean) => {
      const alvo = alvoDe(item);
      return escrever({
        chave: chaveItem(item),
        campos: { done: feito },
        base: { done: item.done },
        aplicar: (c) => armazem.atualizarTodos((itens) => aplicarCampos(itens, alvo, c)),
        enviar: () => activitiesApi.concluir(item.id, feito, item.occurrence_date ?? undefined),
        faixas: faixasDo(item),
        acao: 'concluir',
      });
    },
    [armazem, escrever],
  );

  const mudarCor = useCallback(
    (item: Atividade, cor: string | null, serie = false) => {
      const categorias = armazens.categorias.ler(CHAVE_UNICA)?.dados;
      if (serie || item.occurrence_date === null) {
        // Pinta a série: ocorrências que herdam e, se não repete, a própria atividade. Sem reversão local:
        // a invalidação ao final relê o servidor.
        return escrever({
          chave: chaveSerie(item.id),
          campos: {},
          base: {},
          aplicar: () => armazem.atualizarTodos((itens) => aplicarCorDaSerie(itens, item.id, cor, categorias)),
          reverter: () => undefined,
          enviar: () => activitiesApi.editarSerie(item.id, { color: cor }),
          faixas: 'todas',
          acao: 'cor',
        });
      }
      const alvo = alvoDe(item);
      return escrever({
        chave: chaveItem(item),
        campos: camposDeCor(cor, item.category_id, categorias),
        base: { own_color: item.own_color, color: item.color },
        aplicar: (c) => armazem.atualizarTodos((itens) => aplicarCampos(itens, alvo, c)),
        enviar: () => activitiesApi.editarOcorrencia(item.id, item.occurrence_date as string, { color: cor }),
        faixas: faixasDo(item),
        acao: 'cor',
      });
    },
    [armazem, armazens, escrever],
  );

  const mover = useCallback(
    (item: Atividade, novaData: string) => {
      const alvo = alvoDe(item);
      const deslocamento = diferencaEmDias(item.date, novaData);
      const novoFim = item.end_date === null ? null : somarDias(item.end_date, deslocamento);
      const campos: CamposOtimistas = novoFim === null ? { date: novaData } : { date: novaData, end_date: novoFim };
      const faixas: Faixa[] | 'todas' = item.recurrence
        ? 'todas'
        : [faixaDoItem(item.date, item.end_date), faixaDoItem(novaData, novoFim)];
      return escrever({
        chave: chaveItem(item),
        campos,
        base: { date: item.date, end_date: item.end_date },
        aplicar: (c) => armazem.atualizarTodos((itens) => aplicarCampos(itens, alvo, c)),
        enviar: () =>
          item.occurrence_date
            ? activitiesApi.editarOcorrencia(item.id, item.occurrence_date, { date: novaData })
            : activitiesApi.editarSerie(item.id, novoFim === null ? { date: novaData } : { date: novaData, end_date: novoFim }),
        faixas,
        acao: 'mover',
      });
    },
    [armazem, escrever],
  );

  return {
    itens: entrada?.dados,
    carregando: entrada?.carregando ?? true,
    atualizando: (entrada?.carregando ?? false) && entrada?.dados !== undefined,
    erro: entrada?.erro ? mensagemErro(entrada.erro) : null,
    aviso,
    limparAviso: () => setAviso(null),
    recarregar,
    carregarSerie,
    criar,
    editarSerie,
    editarOcorrencia,
    excluirSerie,
    cancelarOcorrencia,
    concluir,
    mudarCor,
    mover,
  };
}
