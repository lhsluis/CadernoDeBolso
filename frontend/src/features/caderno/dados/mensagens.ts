import { mensagemErro } from '../../../lib/apiErrors';

export type AcaoOtimista = 'concluir' | 'cor' | 'mover';

const PREFIXOS: Readonly<Record<AcaoOtimista, string>> = {
  concluir: 'Não consegui marcar a atividade. ',
  cor: 'Não consegui trocar a cor. ',
  mover: 'Não consegui mover a atividade. ',
};

/** Mensagem em português para a reversão de uma ação otimista. */
export function mensagemFalhaAcao(acao: AcaoOtimista, erro: unknown): string {
  return `${PREFIXOS[acao]}${mensagemErro(erro)}`;
}
