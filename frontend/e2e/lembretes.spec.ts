// Lembretes por push no navegador real (Chrome) contra o Flask de teste (E2E_PUSH=1, porta E2E_PORT).
// Nenhum serviço de push real é chamado: a inscrição é simulada no navegador (PushManager) e o aviso chega pelo
// CDP (ServiceWorker.deliverPushMessage), com o mesmo JSON que o servidor monta. O clique é disparado no service worker.
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import crypto from 'node:crypto';
import { PORTA } from './ambiente';
import { capturar, contaPorIndice, noServidor } from './caderno.fixtures';
import { CONTA } from './contas';
import { adquirirTravaDoProcessar, liberarTravaDoProcessar } from './trava';

const DIA = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
const CHAVE_PUBLICA = crypto.createECDH('prime256v1');
CHAVE_PUBLICA.generateKeys();
const P256DH = CHAVE_PUBLICA.getPublicKey().toString('base64url');
const AUTH = crypto.randomBytes(16).toString('base64url');
const ORIGEM = `http://127.0.0.1:${PORTA}`;

/** PushManager falso: inscrição com endereço de um serviço conhecido (o servidor só valida o formato). */
function simulaPushManager({ chave, auth }: { chave: string; auth: string }) {
  let atual: unknown = null;
  const proto = PushManager.prototype as unknown as Record<string, unknown>;
  proto.getSubscription = async () => atual;
  proto.subscribe = async () => {
    const endpoint = `https://fcm.googleapis.com/fcm/send/e2e-${Math.random().toString(36).slice(2)}`;
    atual = {
      endpoint,
      options: {},
      toJSON: () => ({ endpoint, keys: { p256dh: chave, auth } }),
      unsubscribe: async () => {
        atual = null;
        return true;
      },
    };
    return atual;
  };
}

// O `lembretes processar` é global no servidor: a trava (e2e/trava.ts) impede que um teste avance o relógio de outro.
// eslint-disable-next-line no-empty-pattern
test.beforeEach(async ({}, info) => {
  info.setTimeout(info.timeout + 600_000);
  await adquirirTravaDoProcessar();
});
test.afterEach(() => liberarTravaDoProcessar());

/** Cada projeto (1366 e 375) tem a sua conta: rodam em paralelo e não podem dividir a mesma. */
function contaDoProjeto(projeto: string) {
  return contaPorIndice(projeto.endsWith('celular') ? CONTA.LEMBRETES_CELULAR : CONTA.LEMBRETES);
}

async function contextoComPush(browser: import('@playwright/test').Browser, ip: string, projeto: string, permissao: 'granted' | 'denied' = 'granted') {
  const conta = contaDoProjeto(projeto);
  const contexto = await browser.newContext({
    storageState: conta.estado,
    serviceWorkers: 'allow',
    extraHTTPHeaders: { 'X-Forwarded-For': ip },
  });
  if (permissao === 'granted') await contexto.grantPermissions(['notifications'], { origin: ORIGEM });
  await contexto.addInitScript(simulaPushManager, { chave: P256DH, auth: AUTH });
  if (permissao === 'denied') {
    await contexto.addInitScript(() => {
      Object.defineProperty(Notification, 'permission', { get: () => 'denied' });
    });
  }
  return contexto;
}

async function pushDoServico(contexto: BrowserContext, pagina: Page, dados: Record<string, unknown>) {
  const cdp = await contexto.newCDPSession(pagina);
  await cdp.send('ServiceWorker.enable');
  let registro: string | null = null;
  cdp.on('ServiceWorker.workerRegistrationUpdated', (evento: { registrations: Array<{ registrationId: string }> }) => {
    if (evento.registrations.length > 0) registro = evento.registrations[0].registrationId;
  });
  await expect.poll(() => registro, { timeout: 15_000 }).not.toBeNull();
  await cdp.send('ServiceWorker.deliverPushMessage', { origin: ORIGEM, registrationId: registro as unknown as string, data: JSON.stringify(dados) });
}

/** Anota no service worker cada aviso depois que o showNotification original resolve (se rejeitar, o erro sobe). */
async function anotaAvisos(contexto: BrowserContext) {
  await expect.poll(() => contexto.serviceWorkers().length, { timeout: 15_000 }).toBeGreaterThan(0);
  await contexto.serviceWorkers()[0].evaluate(() => {
    const sw = self as unknown as { registration: ServiceWorkerRegistration; __avisos: Array<string | null> };
    const original = sw.registration.showNotification.bind(sw.registration);
    sw.__avisos = [];
    sw.registration.showNotification = async (titulo: string, opcoes?: NotificationOptions) => {
      await original(titulo, opcoes);
      sw.__avisos.push(opcoes?.tag ?? null);
    };
  });
}

/** Espera a lista anotada no service worker chegar à quantidade pedida, sem consultar getNotifications. */
async function esperaAvisos(contexto: BrowserContext, quantidade: number) {
  await expect
    .poll(() => contexto.serviceWorkers()[0].evaluate(() => (self as unknown as { __avisos: unknown[] }).__avisos.length), { timeout: 10_000 })
    .toBe(quantidade);
}

async function notificacoes(pagina: Page) {
  return pagina.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    const lista = await reg.getNotifications();
    return lista.map((n) => ({ titulo: n.title, tag: n.tag }));
  });
}

async function cliqueNoAviso(contexto: BrowserContext, url: string) {
  await expect.poll(() => contexto.serviceWorkers().length, { timeout: 15_000 }).toBeGreaterThan(0);
  await contexto.serviceWorkers()[0].evaluate((alvo: string) => {
    const evento = new Event('notificationclick') as Event & { notification: unknown; waitUntil: (p: unknown) => void };
    evento.notification = { close() {}, data: { url: alvo } };
    evento.waitUntil = () => undefined;
    self.dispatchEvent(evento);
    return true;
  }, url);
}

async function criarComLembrete(pagina: Page, titulo: string, avisos: string[]) {
  await pagina.goto(`/?visao=dia&data=${DIA}`);
  await pagina.getByRole('button', { name: 'Nova tarefa' }).click();
  const dialogo = pagina.getByRole('dialog', { name: 'Nova atividade' });
  await expect(dialogo).toBeVisible();
  await dialogo.getByLabel('Título').fill(titulo);
  await dialogo.getByLabel('Hora de início').fill('14:00');
  await dialogo.getByLabel('Primeiro aviso').selectOption({ label: avisos[0] });
  if (avisos[1]) await dialogo.getByLabel('Segundo aviso').selectOption({ label: avisos[1] });
  await dialogo.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(dialogo).toHaveCount(0);
}

async function idDaAtividade(pagina: Page, titulo: string): Promise<number> {
  const itens = await noServidor(pagina, DIA, DIA);
  const achado = itens.find((i) => i.title === titulo);
  expect(achado).toBeTruthy();
  return achado?.id as number;
}

test.describe.configure({ mode: 'serial' });

test('ativa o aparelho, cria atividade com dois avisos e o push chega com tags separadas', async ({ browser }, info) => {
  const contexto = await contextoComPush(browser, `203.0.113.${60 + info.parallelIndex}`, info.project.name);
  const pagina = await contexto.newPage();
  await pagina.goto('/perfil');
  await expect(pagina.getByRole('heading', { name: 'Lembretes neste aparelho' })).toBeVisible();
  await pagina.getByRole('button', { name: 'Ativar lembretes neste aparelho' }).click();
  await expect(pagina.getByText('Este aparelho recebe os lembretes.')).toBeVisible();
  await expect(pagina.getByText('este aparelho', { exact: true })).toBeVisible();

  await criarComLembrete(pagina, 'Dentista E2E', ['30 minutos antes', '1 dia antes']);
  const id = await idDaAtividade(pagina, 'Dentista E2E');
  const leads = await pagina.request.get(`/api/v1/push/activities/${id}/reminders`);
  expect((await leads.json()).leads).toEqual(['30m', '1d']);

  const base = { t: 'Dentista E2E', b: 'dia às 14:00', id, occ: '', dia: DIA };
  await anotaAvisos(contexto);
  await pushDoServico(contexto, pagina, { ...base, ant: '30m' });
  // Causa: consultar getNotifications enquanto o Chrome ainda exibe um aviso faz ele descartar o aviso recém-criado.
  // Por isso só o service worker é consultado durante a espera; a tela é lida uma vez, no fim.
  await esperaAvisos(contexto, 1);
  await pushDoServico(contexto, pagina, { ...base, ant: '1d' });
  await esperaAvisos(contexto, 2);
  await pagina.waitForTimeout(150);
  const lista = await notificacoes(pagina);
  expect(lista).toHaveLength(2);
  expect(new Set(lista.map((n) => n.tag)).size).toBe(2); // tags diferentes: nenhum aviso substitui o outro
  await contexto.close();
});

test('tocar na notificação abre o dia e centraliza a atividade, sem recarregar a página', async ({ browser }, info) => {
  const contexto = await contextoComPush(browser, `203.0.113.${70 + info.parallelIndex}`, info.project.name);
  const pagina = await contexto.newPage();
  await pagina.goto('/perfil');
  await pagina.getByRole('button', { name: 'Ativar lembretes neste aparelho' }).click();
  await expect(pagina.getByText('Este aparelho recebe os lembretes.')).toBeVisible();
  await criarComLembrete(pagina, 'Consulta E2E', ['Na hora']);
  const id = await idDaAtividade(pagina, 'Consulta E2E');

  await pagina.goto('/?visao=mes');
  await pagina.evaluate(() => {
    (window as unknown as { __sem_recarga: number }).__sem_recarga = 42;
  });
  await cliqueNoAviso(contexto, `/?visao=dia&data=${DIA}&lembrete=${id}%7C%7C${DIA}`);
  await expect(pagina).toHaveURL(new RegExp(`visao=dia&data=${DIA}`));
  await expect(pagina.getByRole('button', { name: /Consulta E2E/ }).first()).toBeVisible();
  expect(await pagina.evaluate(() => (window as unknown as { __sem_recarga: number }).__sem_recarga)).toBe(42);
  await contexto.close();
});

test('com um formulário aberto, o lembrete não fecha nada e o texto digitado continua', async ({ browser }, info) => {
  const contexto = await contextoComPush(browser, `203.0.113.${80 + info.parallelIndex}`, info.project.name);
  const pagina = await contexto.newPage();
  await pagina.goto(`/?visao=dia&data=${DIA}`);
  await pagina.getByRole('button', { name: 'Nova tarefa' }).click();
  const dialogo = pagina.getByRole('dialog', { name: 'Nova atividade' });
  await dialogo.getByLabel('Título').fill('Rascunho sem salvar');
  await cliqueNoAviso(contexto, `/?visao=dia&data=${DIA}&lembrete=1%7C%7C${DIA}`);
  await expect(pagina.getByText('Chegou um lembrete.')).toBeVisible();
  await expect(dialogo.getByLabel('Título')).toHaveValue('Rascunho sem salvar');
  await pagina.getByRole('button', { name: 'Abrir lembrete' }).click();
  await expect(pagina.getByRole('dialog', { name: 'Nova atividade' })).toHaveCount(0);
  await contexto.close();
});

test('permissão negada mostra como reverter e não oferece ativar', async ({ browser }, info) => {
  const contexto = await contextoComPush(browser, `203.0.113.${90 + info.parallelIndex}`, info.project.name, 'denied');
  const pagina = await contexto.newPage();
  await pagina.goto('/perfil');
  await expect(pagina.getByText('As notificações estão bloqueadas para este site.')).toBeVisible();
  await expect(pagina.getByRole('button', { name: 'Ativar lembretes neste aparelho' })).toHaveCount(0);
  await contexto.close();
});

test('recurso desligado pelo servidor: a seção e o campo Lembrar somem', async ({ browser }, info) => {
  const contexto = await contextoComPush(browser, `203.0.113.${100 + info.parallelIndex}`, info.project.name);
  const pagina = await contexto.newPage();
  await pagina.route('**/api/v1/push/config', (rota) =>
    rota.fulfill({ json: { enabled: false, public_key: null, hide_content: false, max_devices: 10, max_leads: 2 } }),
  );
  await pagina.goto('/perfil');
  await expect(pagina.getByRole('heading', { name: 'Trocar senha' })).toBeVisible();
  await expect(pagina.getByRole('heading', { name: 'Lembretes neste aparelho' })).toHaveCount(0);
  await pagina.goto(`/?visao=dia&data=${DIA}`);
  await pagina.getByRole('button', { name: 'Nova tarefa' }).click();
  const dialogo = pagina.getByRole('dialog', { name: 'Nova atividade' });
  await expect(dialogo).toBeVisible();
  await expect(dialogo.getByText('Primeiro aviso')).toHaveCount(0);
  await contexto.close();
});

test('sair da conta remove o aparelho deste navegador', async ({ browser }, info) => {
  const contexto = await contextoComPush(browser, `203.0.113.${110 + info.parallelIndex}`, info.project.name);
  const pagina = await contexto.newPage();
  await pagina.goto('/perfil');
  await pagina.getByRole('button', { name: 'Ativar lembretes neste aparelho' }).click();
  await expect(pagina.getByText('este aparelho', { exact: true })).toBeVisible();
  const antes = (await (await pagina.request.get('/api/v1/push/devices')).json()) as unknown[];
  await pagina.getByRole('button', { name: 'Sair do caderno' }).click();
  await expect(pagina).toHaveURL(/\/entrar/);
  const csrf = (await (await pagina.request.get('/api/v1/auth/csrf')).json()) as { csrf_token: string };
  const conta = contaDoProjeto(info.project.name);
  const entrada = await pagina.request.post('/api/v1/auth/login', {
    data: { email: conta.email, password: 'Caderno#Teste2027' },
    headers: { 'X-CSRFToken': csrf.csrf_token, 'X-Forwarded-For': `203.0.113.${110 + info.parallelIndex}` },
  });
  expect(entrada.ok()).toBeTruthy();
  // A conta pode ter aparelhos de outros testes; este navegador (um só) é que sai.
  const depois = (await (await pagina.request.get('/api/v1/push/devices')).json()) as unknown[];
  expect(depois.length).toBe(antes.length - 1);
  await contexto.close();
});



test('capturas do Perfil e do formulário com lembrete', async ({ browser }, info) => {
  const contexto = await contextoComPush(browser, `203.0.113.${120 + info.parallelIndex}`, info.project.name);
  const pagina = await contexto.newPage();
  await pagina.goto('/perfil');
  await pagina.getByRole('button', { name: 'Ativar lembretes neste aparelho' }).click();
  await expect(pagina.getByText('Este aparelho recebe os lembretes.')).toBeVisible();
  await pagina.getByRole('heading', { name: 'Lembretes neste aparelho' }).scrollIntoViewIfNeeded();
  await capturar(pagina, `perfil-lembretes-${info.project.name}.png`);
  await pagina.goto(`/?visao=dia&data=${DIA}`);
  await pagina.getByRole('button', { name: 'Nova tarefa' }).click();
  const dialogo = pagina.getByRole('dialog', { name: 'Nova atividade' });
  await dialogo.getByLabel('Título').fill('Exemplo de lembrete');
  await dialogo.getByLabel('Hora de início').fill('14:00');
  await dialogo.getByLabel('Primeiro aviso').selectOption({ label: '30 minutos antes' });
  await dialogo.getByLabel('Segundo aviso').selectOption({ label: '1 dia antes' });
  await dialogo.locator('legend', { hasText: 'Lembrar' }).scrollIntoViewIfNeeded();
  await capturar(pagina, `formulario-lembrar-${info.project.name}.png`);
  await contexto.close();
});
