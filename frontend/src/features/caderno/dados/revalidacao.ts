// Releitura em segundo plano: invalida os armazéns do usuário (os hooks releem sozinhos, sem apagar a tela).
import { armazensDoUsuario } from './armazens';
import { zerarUsoOffline } from '../../../lib/leituraOffline';

export function invalidarDadosDoCaderno(userId: number | null): void {
  // Zera o aviso antes: cada caminho que continuar com problema o marca de novo ao ser relido.
  zerarUsoOffline();
  const armazens = armazensDoUsuario(userId);
  for (const armazem of [armazens.atividades, armazens.notas, armazens.categorias, armazens.cores, armazens.previsao, armazens.diario, armazens.diarioNota]) {
    armazem.invalidar(() => true);
  }
}
