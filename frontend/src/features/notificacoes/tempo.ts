// Funções puras do sino: grupo do dia (Hoje, Ontem, Anteriores) e rótulo de "há quanto tempo".
import type { ItemNotificacao } from '../../api/notificacoes';

export type GrupoSino = 'hoje' | 'ontem' | 'anteriores';

export const ROTULO_GRUPO: Record<GrupoSino, string> = { hoje: 'Hoje', ontem: 'Ontem', anteriores: 'Anteriores' };

/** Diferença em dias entre dois AAAA-MM-DD (b - a). */
function diasEntre(a: string, b: string): number {
  const [ya, ma, da] = a.split('-').map(Number);
  const [yb, mb, db] = b.split('-').map(Number);
  return Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / 86_400_000);
}

/** Grupo de um item pelo dia da atividade (o aviso é do dia da atividade, não de quando chegou). */
export function grupoDoDia(dia: string, hoje: string): GrupoSino {
  const diferenca = diasEntre(dia, hoje);
  if (diferenca <= 0) return 'hoje';
  if (diferenca === 1) return 'ontem';
  return 'anteriores';
}

/** Dia local (AAAA-MM-DD) de um instante ISO: o dia em que o aviso chegou. */
export function diaLocalDoInstante(iso: string): string {
  const data = new Date(iso);
  const mes = String(data.getMonth() + 1).padStart(2, '0');
  const dia = String(data.getDate()).padStart(2, '0');
  return `${data.getFullYear()}-${mes}-${dia}`;
}

/** Agrupa pelo dia em que o aviso chegou (não pelo dia da atividade). Mantém a ordem da lista. */
export function agruparPorDia(itens: readonly ItemNotificacao[], hoje: string): Record<GrupoSino, ItemNotificacao[]> {
  const grupos: Record<GrupoSino, ItemNotificacao[]> = { hoje: [], ontem: [], anteriores: [] };
  for (const item of itens) grupos[grupoDoDia(diaLocalDoInstante(item.fire_at), hoje)].push(item);
  return grupos;
}

/** "agora", "há 5 min", "há 2 h", "há 3 dias" (sem depender do idioma do navegador). */
export function rotuloHaQuanto(minutos: number): string {
  if (minutos < 1) return 'agora';
  if (minutos < 60) return `há ${minutos} min`;
  const horas = Math.floor(minutos / 60);
  if (horas < 24) return `há ${horas} h`;
  const dias = Math.floor(horas / 24);
  return dias === 1 ? 'há 1 dia' : `há ${dias} dias`;
}

/** Texto do contador: "3 não lidas", "9+" acima de 9 no ícone. */
export function textoContador(naoLidas: number): string | null {
  if (naoLidas <= 0) return null;
  return naoLidas > 9 ? '9+' : String(naoLidas);
}

export function nomeAcessivel(naoLidas: number): string {
  if (naoLidas === 0) return 'Notificações';
  return `Notificações, ${naoLidas} ${naoLidas === 1 ? 'não lida' : 'não lidas'}`;
}

/** Dia e horário da atividade para o item: "Qua, 10/03 · 14:00". */
export function rotuloDiaHora(dia: string, inicio: string | null): string {
  const [, mes, diaNum] = dia.split('-');
  const data = `${diaNum}/${mes}`;
  return inicio ? `${data} · ${inicio}` : `${data} · dia inteiro`;
}
