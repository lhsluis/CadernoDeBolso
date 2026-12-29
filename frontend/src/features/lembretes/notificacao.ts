// Lógica do lembrete que roda no service worker e no app (funções puras, testadas em notificacao.test.ts).
// O servidor manda um JSON cifrado: {t, b, id, occ, ant, dia}. Com "ocultar o conteúdo", t já vem genérico.

export interface DadosLembrete {
  t?: string;
  b?: string;
  id?: number;
  occ?: string;
  /** Antecedência do aviso ("at", "10m", "1d", "day8", "eve20"): entra na tag para não substituir o outro aviso. */
  ant?: string;
  dia?: string;
}

export const TITULO_OCULTO = 'Você tem um lembrete';
export const ICONE_LEMBRETE = '/icons/icon-192.png';

/** Tag por aviso: dois lembretes da mesma ocorrência (ex.: 1 dia antes e 10 min antes) ficam separados. */
export function tagDoLembrete(dados: DadosLembrete): string {
  return `lembrete-${dados.id ?? 0}-${dados.occ ?? ''}-${dados.dia ?? ''}-${dados.ant ?? ''}`;
}

/** Caminho do app que abre o dia e centraliza a atividade (CadernoPage lê o parâmetro lembrete). */
export function caminhoDoLembrete(dados: DadosLembrete): string {
  if (!dados.dia || dados.id === undefined) return '/';
  const chave = `${dados.id}|${dados.occ ?? ''}|${dados.dia}`;
  return `/?visao=dia&data=${encodeURIComponent(dados.dia)}&lembrete=${encodeURIComponent(chave)}`;
}

export function montarNotificacao(dados: DadosLembrete): {
  titulo: string;
  opcoes: { body: string; icon: string; tag: string; renotify: boolean; data: { url: string } };
} {
  return {
    titulo: dados.t || TITULO_OCULTO,
    opcoes: {
      body: dados.b || '',
      icon: ICONE_LEMBRETE,
      tag: tagDoLembrete(dados),
      renotify: true, // a mesma tag ainda toca e alerta de novo
      data: { url: caminhoDoLembrete(dados) },
    },
  };
}

/**
 * Toque na notificação. Com uma aba aberta, ela é focada e recebe a rota por mensagem (o app navega por dentro,
 * sem recarregar: quem estava escrevendo não perde o texto). Sem aba, abre uma janela nova.
 */
export function planoDeClique(abasAbertas: number): 'focar-e-avisar' | 'abrir-janela' {
  return abasAbertas > 0 ? 'focar-e-avisar' : 'abrir-janela';
}
