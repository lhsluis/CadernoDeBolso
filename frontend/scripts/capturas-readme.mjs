// Gera as imagens do README (docs/imagens/*.webp) a partir do app real.
// Sobe o Flask com banco TEMPORÁRIO, porta livre e dados 100% fictícios (nomes genéricos, e-mail example.com,
// cidade inventada e previsão simulada: nada sai para a internet). Conversão para WebP pelo próprio Chromium
// (canvas), sem dependência nova. Uso: npm run capturas:readme (faz o build antes).
import { chromium, request } from '@playwright/test';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ_FRONT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RAIZ = path.resolve(RAIZ_FRONT, '..');
const BACKEND = path.join(RAIZ, 'backend');
const DIST = path.join(RAIZ_FRONT, 'dist');
const SAIDA = path.join(RAIZ, 'docs', 'imagens');
const ALTURA_DESKTOP = 1040;
const LIMITE_BYTES = 200 * 1024;

const DATA = '2027-04-15';
const EMAIL = 'ana.exemplo@example.com';
const NOME = 'Ana';
const SENHA = 'Caderno#Exemplo2027';
const IP = '203.0.113.90';
const CIDADE = { name: 'Cidade Exemplo', region: 'Estado Exemplo', country: 'Brasil' };
const ADESIVOS = [
  ['mes', 'cabecalho', '🌻', 0.86, 0.12, 'grande', -10],
  ['mes', 'mes-grade', '🌙', 0.2, 0.3, 'medio', 8],
  ['mes', 'mes-grade', '⭐', 0.6, 0.62, 'grande', -6],
  ['mes', 'postits', '🍀', 0.78, 0.5, 'medio', 12],
  ['mes', 'mes-grade', '🎈', 0.12, 0.82, 'pequeno', -4],
  ['semana', 'semana-dia-1', '🌳', 0.5, 0.3, 'grande', 6],
  ['semana', 'semana-dia-3', '📚', 0.45, 0.4, 'medio', -8],
  ['semana', 'semana-dia-5', '☕', 0.5, 0.35, 'medio', 10],
];
const CORES = ['#b5d3e0', '#f2de9b', '#e9b8c4', '#c9b8e6', '#b8d8c2', '#f5c9a6'];
const PYTHON = process.env.CAPTURAS_PYTHON
  ?? [path.join(BACKEND, '.venv', 'Scripts', 'python.exe'), path.join(BACKEND, '.venv', 'bin', 'python')].find((p) => fs.existsSync(p))
  ?? 'python';

function portaLivre() {
  return new Promise((resolve, reject) => {
    const servidor = net.createServer();
    servidor.unref();
    servidor.on('error', reject);
    servidor.listen(0, '127.0.0.1', () => {
      const { port } = servidor.address();
      servidor.close(() => (port === 5060 || port === 5061 ? portaLivre().then(resolve, reject) : resolve(port)));
    });
  });
}

function cli(ambiente, args) {
  return new Promise((resolve, reject) => {
    const processo = spawn(PYTHON, ['-m', 'flask', '--app', 'app', ...args], { cwd: BACKEND, env: ambiente, stdio: ['ignore', 'pipe', 'pipe'] });
    let saida = '';
    let erro = '';
    processo.stdout.on('data', (d) => (saida += d));
    processo.stderr.on('data', (d) => (erro += d));
    processo.on('exit', (codigo) => (codigo === 0 ? resolve(saida) : reject(new Error(`flask ${args.join(' ')} falhou: ${erro || saida}`))));
  });
}

async function esperarServidor(url, servidor) {
  for (let i = 0; i < 160; i += 1) {
    if (servidor.exitCode !== null) throw new Error(`Flask saiu antes de subir (código ${servidor.exitCode}).`);
    try {
      if ((await fetch(`${url}/api/v1/auth/csrf`)).ok) return;
    } catch {
      // ainda não está escutando
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Flask não respondeu em ${url}.`);
}

/** Atividades fictícias espalhadas pelo mês, em cores variadas, com adesivos e horários. */
function atividades() {
  const titulos = [
    'Consulta de rotina', 'Aula de violão', 'Pagar a conta de luz', 'Caminhada no parque', 'Reunião de equipe',
    'Regar as plantas', 'Ler dez páginas', 'Comprar pão', 'Dentista', 'Aula de yoga', 'Revisar o orçamento', 'Café com a turma',
  ];
  // Cada título leva o adesivo do seu assunto (não um emoji qualquer).
  const adesivoDoTitulo = {
    'Consulta de rotina': '🩺', 'Aula de violão': '🎵', 'Pagar a conta de luz': '💡', 'Caminhada no parque': '🌳',
    'Reunião de equipe': '👥', 'Regar as plantas': '🌱', 'Ler dez páginas': '📚', 'Comprar pão': '🥖',
    'Dentista': '🦷', 'Aula de yoga': '🧘', 'Revisar o orçamento': '🧾', 'Café com a turma': '☕',
  };
  const lista = [];
  for (let dia = 1; dia <= 30; dia += 1) {
    const quantidade = dia % 5 === 0 ? 3 : dia % 3 === 0 ? 2 : dia % 4 === 0 ? 0 : 1;
    for (let i = 0; i < quantidade; i += 1) {
      const indice = (dia * 3 + i) % titulos.length;
      const comHora = (dia + i) % 2 === 0;
      lista.push({
        title: titulos[indice],
        note: i === 0 && dia % 2 === 1 ? 'Levar os documentos' : '',
        date: `2027-04-${String(dia).padStart(2, '0')}`,
        end_date: null,
        start_time: comHora ? `${String(8 + i * 3).padStart(2, '0')}:30` : null,
        end_time: comHora ? `${String(9 + i * 3).padStart(2, '0')}:30` : null,
        category_id: null,
        color: CORES[(dia + i * 2) % CORES.length],
        sticker: (dia + i) % 3 === 0 ? adesivoDoTitulo[titulos[indice]] : null,
        recurrence: null,
      });
    }
  }
  return lista;
}

function previsao() {
  const codigos = [0, 2, 3, 61, 1, 95, 45];
  const dias = [];
  for (let dia = 1; dia <= 30; dia += 1) {
    dias.push({
      date: `2027-04-${String(dia).padStart(2, '0')}`,
      min: 14 + (dia % 5),
      max: 24 + (dia % 7),
      rain_probability: (dia * 17) % 90,
      code: codigos[dia % codigos.length],
      summary: 'Previsão de exemplo',
    });
  }
  return { city: CIDADE, updated_at: '2027-04-01T06:00:00Z', stale: false, days: dias };
}

/** Converte o PNG em WebP pelo canvas do Chromium, reduzindo qualidade e tamanho até caber no limite. */
async function paraWebp(pagina, png) {
  const src = `data:image/png;base64,${png.toString('base64')}`;
  for (const escala of [1, 0.9, 0.8]) {
    for (const qualidade of [0.86, 0.8, 0.74, 0.68]) {
      const url = await pagina.evaluate(async ({ src, qualidade, escala }) => {
        const img = new Image();
        img.src = src;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * escala);
        c.height = Math.round(img.height * escala);
        const ctx = c.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, c.width, c.height);
        return c.toDataURL('image/webp', qualidade);
      }, { src, qualidade, escala });
      const bytes = Buffer.from(url.split(',')[1], 'base64');
      if (bytes.length <= LIMITE_BYTES && url.startsWith('data:image/webp')) return bytes;
    }
  }
  throw new Error('Não coube em 200 KB mesmo com redução.');
}

async function main() {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) throw new Error('frontend/dist não existe: rode npm run build antes.');
  const porta = await portaLivre();
  const url = `http://127.0.0.1:${porta}`;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'caderno-capturas-'));
  const ambiente = {
    ...process.env,
    APP_ENV: 'development',
    DATABASE_URL: `sqlite:///${path.join(tmp, 'app.db').replace(/\\/g, '/')}`,
    FRONTEND_DIST: DIST,
    SECRET_KEY: crypto.randomBytes(32).toString('hex'),
    TRUST_PROXY: 'true',
    TRUST_PROXY_HOPS: '1',
    WEATHER_ENABLED: 'false',
    WEBAUTHN_RP_ID: '127.0.0.1',
    WEBAUTHN_ORIGINS: url,
    PYTHONIOENCODING: 'utf-8',
  };
  let servidor;
  let navegador;
  try {
    await cli(ambiente, ['db', 'upgrade']);
    const convite = (await cli(ambiente, ['invite', 'create', '--count', '1', '--minutes', '30'])).split(/\r?\n/).find((l) => /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(l.trim()));
    if (!convite) throw new Error('A CLI não devolveu o convite.');

    servidor = spawn(PYTHON, ['-m', 'flask', '--app', 'app', 'run', '--host', '127.0.0.1', '--port', String(porta), '--no-reload', '--no-debugger'], {
      cwd: BACKEND, env: ambiente, stdio: 'ignore',
    });
    await esperarServidor(url, servidor);

    // Cadastro pela API (mesmo caminho do formulário), e o estado de sessão para as capturas logadas.
    const api = await request.newContext({ baseURL: url, extraHTTPHeaders: { 'X-Forwarded-For': IP } });
    const csrf = await (await api.get('/api/v1/auth/csrf')).json();
    const cadastro = await api.post('/api/v1/auth/register', {
      data: { first_name: NOME, email: EMAIL, password: SENHA, invite_code: convite.trim() },
      headers: { 'X-CSRFToken': csrf.csrf_token },
    });
    if (!cadastro.ok()) throw new Error(`cadastro falhou: ${cadastro.status()} ${await cadastro.text()}`);
    const estado = path.join(tmp, 'estado.json');
    await api.storageState({ path: estado });
    const csrf2 = await (await api.get('/api/v1/auth/csrf')).json();
    for (const corpo of atividades()) {
      const r = await api.post('/api/v1/activities', { data: corpo, headers: { 'X-CSRFToken': csrf2.csrf_token } });
      if (!r.ok()) throw new Error(`atividade: ${r.status()} ${await r.text()}`);
    }
    for (const [dia, texto, cor] of [
      ['2027-04-15', 'Levar o guarda-chuva e a agenda', '#f2de9b'],
      ['2027-04-15', 'Ligar para a dentista', '#e9b8c4'],
      ['2027-04-17', 'Comprar sementes para a horta', '#b8d8c2'],
    ]) {
      const r = await api.post('/api/v1/notes', { data: { scope: 'day', date: dia, text: texto, color: cor }, headers: { 'X-CSRFToken': csrf2.csrf_token } });
      if (!r.ok()) throw new Error(`post-it: ${r.status()} ${await r.text()}`);
    }
    // Consulta com lembrete de 10 minutos: o sino mostra o aviso quando o agendador roda depois do horário.
    const consulta = await api.post('/api/v1/activities', {
      data: { title: 'Reunião com a equipe', note: '', date: DATA, end_date: null, start_time: '08:30', end_time: '09:30', category_id: null, color: '#a9c5a0', recurrence: null },
      headers: { 'X-CSRFToken': csrf2.csrf_token },
    });
    if (!consulta.ok()) throw new Error(`atividade com lembrete: ${consulta.status()} ${await consulta.text()}`);
    const { id: idConsulta } = await consulta.json();
    const lembrete = await api.put(`/api/v1/push/activities/${idConsulta}/reminders`, {
      data: { leads: ['10m'], timezone: 'America/Sao_Paulo' },
      headers: { 'X-CSRFToken': csrf2.csrf_token },
    });
    if (!lembrete.ok()) throw new Error(`lembrete: ${lembrete.status()} ${await lembrete.text()}`);

    // Adesivos soltos (dados fictícios): alguns no mês e alguns na semana, em blocos diferentes da página.
    for (const [tipo, regiao, emoji, x, y, tamanho, giro] of ADESIVOS) {
      const r = await api.post('/api/v1/page-stickers', {
        data: { tipo, data: DATA, emoji, regiao, x, y, tamanho, giro },
        headers: { 'X-CSRFToken': csrf2.csrf_token },
      });
      if (!r.ok()) throw new Error(`adesivo: ${r.status()} ${await r.text()}`);
    }
    await api.dispose();
    // Uma volta do agendador, com o horário depois do aviso (08:25 no horário de Brasília).
    await cli(ambiente, ['lembretes', 'processar', '--agora', '2027-04-15T11:25:00+00:00']);

    navegador = await chromium.launch({ channel: 'chrome' });
    const cabecalhos = { 'X-Forwarded-For': IP };
    const contexto = (opcoes) => navegador.newContext({ baseURL: url, serviceWorkers: 'block', locale: 'pt-BR', extraHTTPHeaders: cabecalhos, ...opcoes });

    // Previsão e cidade simuladas no navegador (nada chega da internet).
    async function preparar(pagina) {
      await pagina.route('**/api/v1/weather/forecast', (rota) => rota.fulfill({ json: previsao() }));
      await pagina.route('**/api/v1/auth/me', async (rota) => {
        const resposta = await rota.fetch();
        const usuario = await resposta.json();
        await rota.fulfill({ response: resposta, json: { ...usuario, city: CIDADE } });
      });
    }

    async function capturar(pagina, nome, caminho, opcoesTela) {
      await pagina.waitForLoadState('networkidle');
      await pagina.getByText('Carregando…').waitFor({ state: 'detached', timeout: 10_000 }).catch(() => {});
      if ((await pagina.getByText('Carregando…').count()) !== 0) throw new Error(`${nome}: ainda aparece "Carregando"`);
      await pagina.waitForTimeout(300);
      const png = await pagina.screenshot({ animations: 'disabled', ...opcoesTela });
      const webp = await paraWebp(folhaConversao, png);
      fs.writeFileSync(path.join(SAIDA, caminho), webp);
      console.log(`${caminho}  ${(webp.length / 1024).toFixed(0)} KB`);
    }

    fs.mkdirSync(SAIDA, { recursive: true });
    const folhaConversao = await (await navegador.newContext()).newPage();
    await folhaConversao.goto('about:blank');

    // Login: sem sessão.
    const sem = await contexto({ viewport: { width: 1280, height: ALTURA_DESKTOP } });
    const paginaLogin = await sem.newPage();
    await preparar(paginaLogin);
    await paginaLogin.goto('/entrar');
    await paginaLogin.getByRole('button', { name: 'Entrar', exact: true }).waitFor();
    await capturar(paginaLogin, 'login', 'login.webp');
    await sem.close();

    // Computador: sessão logada.
    const computador = await contexto({ viewport: { width: 1280, height: ALTURA_DESKTOP }, storageState: estado });
    const pagina = await computador.newPage();
    await preparar(pagina);
    const visoes = [
      ['mes', 'mes.webp'],
      ['semana', 'semana.webp'],
      ['dia', 'dia.webp'],
    ];
    for (const [visao, arquivo] of visoes) {
      await pagina.goto(`/?visao=${visao}&data=${DATA}`);
      await pagina.getByRole('heading', { name: 'Caderno de Bolso', exact: true }).waitFor();
      await capturar(pagina, visao, arquivo);
    }
    // Adesivos soltos com o modo ligado (barra de ferramentas e adesivos selecionáveis).
    await pagina.goto(`/?visao=semana&data=${DATA}`);
    await pagina.getByRole('heading', { name: 'Caderno de Bolso', exact: true }).waitFor();
    await pagina.getByRole('button', { name: 'Adesivos', exact: true }).click();
    await pagina.waitForTimeout(400);
    await capturar(pagina, 'adesivos', 'adesivos.webp');

    // Sino com o aviso do lembrete aberto.
    await pagina.goto(`/?visao=mes&data=${DATA}`);
    await pagina.getByRole('heading', { name: 'Caderno de Bolso', exact: true }).waitFor();
    await pagina.locator('.sino__botao').click();
    await pagina.locator('.sino__painel').waitFor();
    await capturar(pagina, 'sino', 'sino.webp');

    // Folha de impressão (prévia; a impressão real sai pelo navegador).
    await pagina.goto(`/imprimir?visao=mes&data=${DATA}`);
    await pagina.getByRole('heading', { name: 'Imprimir', level: 1 }).waitFor();
    await capturar(pagina, 'impressao', 'impressao.webp');

    await pagina.goto('/ajuda');
    await pagina.getByRole('heading', { name: 'Ajuda', level: 1 }).waitFor();
    await capturar(pagina, 'ajuda', 'ajuda.webp', { fullPage: true });
    await computador.close();

    // Celular: duas telas.
    const celular = await contexto({ viewport: { width: 375, height: 812 }, storageState: estado, isMobile: true, hasTouch: true });
    const telefone = await celular.newPage();
    await preparar(telefone);
    await telefone.goto(`/?visao=mes&data=${DATA}`);
    await telefone.getByRole('heading', { name: 'Caderno de Bolso', exact: true }).waitFor();
    await capturar(telefone, 'celular-mes', 'celular-mes.webp');
    await telefone.goto(`/?visao=dia&data=${DATA}`);
    await telefone.getByRole('heading', { name: 'Caderno de Bolso', exact: true }).waitFor();
    await capturar(telefone, 'celular-dia', 'celular-dia.webp');
    await celular.close();
    await folhaConversao.context().close();
  } finally {
    if (navegador) await navegador.close();
    if (servidor && servidor.exitCode === null) {
      const saiu = new Promise((r) => servidor.once('exit', r));
      servidor.kill();
      await Promise.race([saiu, new Promise((r) => setTimeout(r, 5000))]);
    }
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  }
}

main().catch((erro) => {
  console.error(erro.message ?? erro);
  process.exitCode = 1;
});
