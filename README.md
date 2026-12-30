# Caderno de Bolso

Um planner pessoal com cara de caderno: ano, mês, semana e dia, com atividades coloridas, post-its e adesivos. Roda no navegador do computador e pode ser instalado no celular como aplicativo (PWA). Só entra quem recebe um convite de quem hospeda.

Você hospeda o seu próprio caderno, num servidor seu (um PC, um NAS, um Raspberry Pi). Os dados ficam lá.

Resumo em inglês no fim deste arquivo.

![Visão do mês com atividades coloridas, post-its, adesivos e previsão do tempo](docs/imagens/mes.webp)

<p align="center">
  <img src="docs/imagens/semana.webp" alt="Visão da semana com atividades em cada dia" width="49%">
  <img src="docs/imagens/dia.webp" alt="Visão do dia com a linha do tempo, post-its e previsão do tempo" width="49%">
</p>

<p align="center">
  <img src="docs/imagens/login.webp" alt="Tela de entrada com a capa do caderno" width="32%">
  <img src="docs/imagens/ajuda.webp" alt="Página de Ajuda com perguntas e passos" width="32%">
</p>

<p align="center">
  <img src="docs/imagens/celular-mes.webp" alt="Visão do mês no celular" width="30%">
  <img src="docs/imagens/celular-dia.webp" alt="Visão do dia no celular" width="30%">
</p>

<p align="center">
  <img src="docs/imagens/adesivos.webp" alt="Semana com adesivos colados nas colunas, no modo de adesivos" width="49%">
  <img src="docs/imagens/sino.webp" alt="Painel de notificações aberto, com um lembrete" width="49%">
</p>

<p align="center">
  <img src="docs/imagens/impressao.webp" alt="Prévia da folha de impressão do mês, com o botão de salvar em PDF" width="60%">
</p>

## Recursos

- **Ano, mês, semana e dia** em um só caderno.
- **Atividades** com cor, horário, observação e repetição (diária, semanal ou mensal). Você pode alterar ou cancelar só uma ocorrência.
- **Categorias e cores** próprias de cada pessoa.
- **Post-its e adesivos** nos dias, para anotar o que não cabe numa atividade.
- **Notas do diário**: um título e um texto por dia, escritos pelo botão "Nota" (ao lado de "+ post-it"). A nota fica no dia selecionado, também na Semana, e aparece como link entre as atividades e os post-its. Todas as notas ficam numa lista em páginas, no menu Conta e no Perfil. Sem internet, as notas já lidas continuam visíveis.
- **Adesivos soltos**: cole emojis em qualquer lugar da página (dia, semana, mês ou ano), como num caderno de papel. Até 20 por página. Toque em "Adesivos" no cabeçalho dos post-its para mexer: arraste (também de uma página para a outra), gire, troque o tamanho e desfaça. Fora do modo, eles não atrapalham nada.
- **Previsão do tempo** pela cidade escolhida (opcional, veja [Privacidade](#privacidade)).
- **Lembretes**: no campo "Lembrar" da atividade, escolha até dois avisos: na hora, 10 minutos, 30 minutos, 1 hora ou 1 dia antes. Atividade sem horário também pode lembrar no dia, às 8h ou na véspera, às 20h.
- **Sino de avisos**: no topo do caderno, o sino reúne os lembretes que já chegaram. O número mostra quantos você ainda não leu. Funciona sem push, com o caderno aberto.
- **Lembretes por push** (opcional): o aviso chega no celular ou no computador, mesmo com o caderno fechado. Precisa de HTTPS. No iPhone, só com o caderno instalado na Tela de Início (iOS 16.4 ou mais novo).
- **Feriados e pontos facultativos**: nacionais, Carnaval, Quarta-feira de Cinzas, Corpus Christi e feriados estaduais de data fixa, só dos estados com lei confirmada. São calculados no próprio app. Ligue ou desligue no menu Conta.
- **Impressão em PDF**: no menu Conta, escolha Imprimir. Dá para imprimir o Mês, a Semana, o Dia ou o Ano, com ou sem observações e post-its, ou em branco para preencher à mão. O PDF é feito pelo próprio navegador (Salvar como PDF); os adesivos soltos não entram na folha.
- **Contas por convite**: um administrador gera o convite; ninguém se cadastra sozinho.
- **Administradores** para gerenciar convites, redefinir a senha de um usuário por link e promover outras contas.
- **Segurança da conta**: verificação em duas etapas (2FA) opcional, passkeys (login sem senha), troca de senha obrigatória quando alguém redefine a sua.
- **Aplicativo instalável** (PWA) no celular, com uso básico sem internet.
- **Feriados e pontos facultativos** calculados no próprio app (nacionais, Carnaval, Quarta-feira de Cinzas, Corpus Christi e estaduais de data fixa pela cidade, só dos estados com lei confirmada); ligar ou desligar no menu Conta.
- **Impressão em PDF** pelo navegador (menu Conta, Imprimir): Mês, Semana, Dia ou Ano, com ou sem observações e post-its, ou em branco.

## Instalar com Docker

Esta é a forma recomendada para uso no dia a dia. Funciona em qualquer servidor com Docker e Docker Compose: Linux (x86_64 ou arm64), Synology (com o Container Manager) ou Mac com Docker Desktop. As imagens base são multiarquitetura e incluem arm64 (Raspberry Pi), mas a build em arm64 ainda não foi testada em hardware real.

Pré-requisitos: Docker com o plugin `docker compose` (versão 2).

### 1. Baixar o projeto

```
git clone https://github.com/lhsluis/CadernoDeBolso.git
cd CadernoDeBolso
```

Sem Git: baixe o ZIP pelo botão "Code" do repositório e descompacte.

### 2. Criar o arquivo `.env`

```
cp .env.example .env
```

Abra o `.env` num editor de texto e preencha:

- **`SECRET_KEY`** (obrigatória). Gere uma chave com:

  ```
  python3 -c "import secrets; print(secrets.token_hex(32))"
  ```

  Cole o resultado depois de `SECRET_KEY=`. Sem ela, o app não sobe. Guarde uma cópia: trocar a chave depois desloga todo mundo.

- **`PUID` e `PGID`** (dono das pastas de dados). No Synology, o padrão `1026` e `100` já serve. Em outro Linux, rode `id -u` e `id -g` no servidor e use esses números.

Os demais valores podem ficar como estão. A tabela completa está em [Variáveis de ambiente](#variáveis-de-ambiente).

### 3. Subir o app

```
docker compose up -d --build
```

A primeira vez demora alguns minutos (baixa as imagens base e instala as dependências). Confira se está de pé:

```
docker compose ps
docker compose exec app python -c "import urllib.request as u; print(u.urlopen('http://127.0.0.1:8000/api/v1/health').status)"
```

A segunda linha deve imprimir `200`.

### 4. Primeiro acesso: convite e administrador

O cadastro só acontece com convite. Gere um convite de 30 minutos:

```
docker compose exec app flask invite create --count 1 --minutes 30
```

A primeira linha da saída é o código, no formato `XXXX-XXXX-XXXX`.

Abra o endereço do site (veja [HTTPS](#https-e-proxy-reverso) para o endereço certo) e clique em "Use seu convite", embaixo do formulário de entrada. Use o código, o e-mail e uma senha.

Depois do cadastro, transforme essa conta em administrador:

```
docker compose exec app flask user promote seu@exemplo.com
```

Entre de novo com essa conta. A partir daí, os próximos convites podem ser gerados pela página de convites do próprio site.

Por padrão, a porta fica presa a `127.0.0.1`: só o próprio servidor alcança o site. Para acessar de outro computador da rede, use um proxy com HTTPS (próxima seção) ou troque `PORTA_BIND` pelo IP do servidor (veja a tabela).

### HTTPS e proxy reverso

O login usa cookies `Secure`. Por isso o navegador só mantém a sessão em HTTPS (ou em `localhost`). Sem HTTPS, o login não fica ativo, e também não funcionam passkeys e a instalação do aplicativo no celular.

Coloque um proxy com HTTPS na frente. Exemplo com **Caddy** (gera e renova o certificado sozinho, se o domínio apontar para o servidor):

```
caderno.seudominio.exemplo {
    reverse_proxy 127.0.0.1:8090
}
```

Exemplo com **Nginx** (o certificado você configura com o seu método, como o Certbot):

```
server {
    listen 443 ssl;
    server_name caderno.seudominio.exemplo;
    # ssl_certificate e ssl_certificate_key: seu certificado

    location / {
        proxy_pass http://127.0.0.1:8090;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

O app confia em um salto de proxy (`TRUST_PROXY_HOPS=1`). Não exponha a porta 8090 direto na internet.

Se você usar passkeys, defina no `.env` o domínio e a origem completa, e não troque depois (a passkey fica presa a este domínio):

```
WEBAUTHN_RP_ID=caderno.seudominio.exemplo
WEBAUTHN_ORIGINS=https://caderno.seudominio.exemplo
```

Depois de mudar o `.env`, rode `docker compose up -d`.

**Synology:** o proxy é o próprio DSM (Painel de Controle, Portal de Login, Proxy reverso). No NAS, use o `docker-compose.synology.yml` (sem limite de CPU, que alguns kernels do Synology recusam): descomente `COMPOSE_FILE` no `.env`, e todos os comandos `docker compose` da pasta usam esse arquivo. O guia completo, com o NAS, está em [docs/deploy-synology.md](docs/deploy-synology.md).

### Variáveis de ambiente

Valores vêm do arquivo `.env` (copiado de `.env.example`). Todos têm padrão, exceto `SECRET_KEY`.

| Variável | Padrão | Para que serve |
|---|---|---|
| `SECRET_KEY` | (obrigatória) | Chave de sessão e CSRF, base da cifra do 2FA. Mínimo de 32 caracteres. |
| `PUID` | `1026` | Usuário dono das pastas de dados dentro do container. Linux comum: resultado de `id -u`. |
| `PGID` | `100` | Grupo dono das pastas de dados. Linux comum: resultado de `id -g`. |
| `PORTA_HTTP` | `8090` | Porta do servidor usada pelo proxy. |
| `PORTA_BIND` | `127.0.0.1` | Endereço em que a porta fica exposta. `127.0.0.1` = só o próprio servidor. Use o IP do servidor só se o proxy estiver em outra máquina, e libere a porta só para ele. |
| `WEBAUTHN_RP_ID` | vazio | Domínio do site, sem `https://` (ex.: `caderno.seudominio.exemplo`). Vazio: passkeys ficam indisponíveis. |
| `WEBAUTHN_ORIGINS` | vazio | Origem completa, com `https://`. Mesmo domínio do acima. |
| `WEATHER_ENABLED` | `true` | `false` desliga a previsão do tempo (consulta ao Open-Meteo). |
| `LEMBRETES` | `true` | `false` desliga o campo "Lembrar", o sino e o agendador dos lembretes. |
| `PUSH_NOTIFICATIONS` | vazio | Vazio liga sozinho quando `VAPID_SUBJECT` é válido. `false` desliga de propósito. `true` sem `VAPID_SUBJECT` válido sobe desligado, com aviso no log. |
| `VAPID_SUBJECT` | vazio | Contato do servidor para os serviços de push: `mailto:` ou `https://` da operação. Nunca o e-mail de uma pessoa usuária. |
| `VAPID_PRIVATE_KEY` | vazio | Chave VAPID em PEM. Vazio: usa `VAPID_KEY_FILE`. |
| `PUSH_MAX_DEVICES` | `10` | Aparelhos com lembretes por conta. |
| `BANCO_DIR` | `./dados/banco` | Pasta do banco SQLite no servidor. Aceita caminho absoluto. |
| `BACKUP_DIR` | `./dados/backups` | Pasta dos backups. Aceita caminho absoluto. |
| `VERSAO_IMAGEM` | `local` | Tag da imagem a rodar. Use para voltar a uma versão anterior. |

### Lembretes por push

Opcional, desligado por padrão. Para ligar:

1. Tenha HTTPS (o navegador não aceita lembretes em `http://`, exceto no próprio computador).
2. No `.env`, defina `VAPID_SUBJECT=mailto:operacao@seudominio.exemplo` (um contato da operação, nunca o e-mail de uma pessoa usuária). Só isso: `PUSH_NOTIFICATIONS` pode ficar vazia.
3. Suba de novo (`docker compose up -d`). Na primeira vez, o app cria `dados/banco/vapid_private.pem` (permissão restrita). Guarde uma cópia com os backups.
4. Cada pessoa ativa em **Perfil > Lembretes neste aparelho**. A permissão do navegador só é pedida quando a pessoa toca no botão.

Limites conhecidos: no iPhone só funciona com o caderno instalado na Tela de Início (iOS 16.4 ou mais novo). Se o serviço de push do navegador falhar por alguns segundos, o aviso é repetido a cada volta do agendador (30 s), só dentro dos 15 min; depois disso não é mais enviado. Um aparelho que já recebeu não recebe o mesmo aviso de novo. Se o servidor cair no meio de um envio, aquele aviso pode se perder (a garantia é no máximo uma vez). Os avisos chegam pelos serviços de push do navegador, que podem atrasar alguns minutos. O servidor avisa atrasos de até 15 minutos; um aviso mais antigo que isso é descartado. Se o servidor ficar parado, ele não manda avisos atrasados de dias.

## Atualizar, backup e restauração

### Quem já instalou a primeira versão

As novidades trazem duas migrações do banco (adesivos soltos e lembretes por push). O app as aplica sozinho na subida, mas faça um backup antes, por precaução:

```
docker compose exec app python /app/backend/backup_db.py /data/banco/app.db /data/backups/antes-da-atualizacao --keep 7
git pull
docker compose up -d --build
docker compose logs app
```

Na subida, o app também guarda uma cópia do banco em `dados/backups/antes-de-subir`. Se o log mostrar erro de migração, o container não sobe: a cópia de antes está lá, e o passo de restauração abaixo a traz de volta.

Para ativar os lembretes por push, falta só o contato do servidor no `.env` (veja [Lembretes por push](#lembretes-por-push)). Sem isso, o campo "Lembrar" e o sino continuam funcionando, só sem aviso no celular ou computador.

### Atualizar

Antes de cada subida, o app faz uma cópia de segurança do banco e só depois aplica as migrações (pasta `antes-de-subir` dentro dos backups). Para atualizar:

```
git pull
docker compose up -d --build
```

Se a migração falhar, o container não sobe e mostra o motivo no log (`docker compose logs app`). A cópia de antes fica em `dados/backups/antes-de-subir`.

Para voltar à versão anterior, guarde antes a tag atual, ajuste `VERSAO_IMAGEM` no `.env` e suba de novo sem `--build`.

### Backup

Faça um backup diário com o agendador do seu sistema (no Synology, o Agendador de Tarefas do DSM; no Linux, o `cron`). O script de backup do projeto é `deploy/backup-diario.sh`. Ele roda dentro do container, usa a API de backup do SQLite (seguro com o modo WAL) e confere cada cópia. Mantém 7 diárias e 4 semanais.

Um backup manual:

```
docker compose exec app python /app/backend/backup_db.py /data/banco/app.db /data/backups/manual --keep 7
```

### Restauração

```
sh deploy/restaurar-backup.sh diarios/NOME-DO-ARQUIVO.db
```

O script pede que você digite `RESTAURAR` para confirmar. Ele para o app, guarda o banco atual antes de trocar, confere a cópia e sobe o app de novo. Se a cópia estiver ruim, nada muda. O detalhe está em [docs/deploy-synology.md](docs/deploy-synology.md), seção de backup.

## Redefinir senha

Quando alguém esquece a senha, um administrador gera um **link de redefinição** na página Convites: em "Redefinir senha de um usuário", informa o e-mail da pessoa e a própria senha. O link vale 24 horas e serve uma vez. A senha atual continua valendo até a pessoa usar o link; ao usar, as sessões antigas saem e ela escolhe uma senha nova. O 2FA e as passkeys não mudam.

Se o próprio administrador esqueceu a senha e não consegue entrar, use o terminal do servidor. Este comando gera uma senha temporária:

```
docker compose exec app flask user reset-password email@exemplo.com
```

A senha temporária aparece uma vez na tela e vale 24 horas. Ela encerra as sessões da conta e obriga a troca no próximo acesso. O 2FA e as passkeys não mudam.

Para tirar a verificação em duas etapas de quem perdeu o aparelho: `flask user disable-2fa email@exemplo.com`. Outros comandos: `flask user count`, `flask user promote email --revoke`, `flask invite create --count N --minutes M`.

## Desenvolvimento local

O projeto tem um backend Flask (Python 3.12, SQLite) e um frontend React com Vite (Node 22).

### Windows (script pronto)

Na raiz do projeto, no PowerShell:

```
.\start.ps1
```

O script cria o ambiente Python (`backend\.venv`), instala as dependências, roda as migrações, sobe a API e o Vite e abre o navegador. Parâmetros úteis: `-Convite` (gera um convite de 7 dias), `-Admin seu@exemplo.com` (promove a administrador), `-RedefinirSenha email` (senha temporária), `-SemNavegador`. A ajuda completa é `Get-Help .\start.ps1 -Full`.

### Linux e macOS (manual)

O `start.ps1` é só para Windows. Em Linux e macOS, use os mesmos passos à mão:

```
cd backend
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt
flask db upgrade
flask run --port 5010
```

Em outro terminal, a partir da pasta `frontend/`:

```
npm ci
npm run dev
```

Abra `http://localhost:5183`. O Vite encaminha `/api` para a API em `http://127.0.0.1:5010`. Para trocar a porta da API, defina `API_PORT` antes do `npm run dev`. Em desenvolvimento, o `.env` do backend é opcional (copie de `backend/.env.example` se quiser fixar a `SECRET_KEY`).

Para ter um convite e um administrador no desenvolvimento, use a CLI com o ambiente ativado, dentro de `backend/`: `flask invite create --count 1 --minutes 30` e depois, com a conta criada, `flask user promote seu@exemplo.com`.

## Testes

- Backend: `pytest` dentro de `backend/` (com o ambiente ativado).
- Frontend (unitários): `npm test` dentro de `frontend/`.
- Lint e tipos: `npm run lint` e `npm run typecheck:e2e`.
- Build: `npm run build`.
- Imagens do README (`docs/imagens/`): `npm run capturas:readme` dentro de `frontend/`. Sobe o app com banco temporário e dados fictícios, e precisa do Google Chrome instalado.
- Ponta a ponta (navegador): o projeto usa o Google Chrome instalado no seu computador (canal `chrome` do Playwright). Instale-o, depois rode `npm run e2e` dentro de `frontend/`.

## Privacidade

Só dois tipos de envio saem do servidor: a cidade para a previsão do tempo (Open-Meteo) e os avisos de push para os serviços de push do navegador. Nenhum outro serviço recebe dados do caderno.

- **Os dados ficam no servidor de quem hospeda.** Quem hospeda é responsável pelo servidor, pelos backups e pelo acesso.
- **Só a cidade vai para fora.** Se você usar a previsão do tempo, o app envia a cidade escolhida ao serviço [Open-Meteo](https://open-meteo.com). Para não enviar nada, use `WEATHER_ENABLED=false`.
- **Lembretes por push saem do servidor de forma cifrada.** Cada aviso passa pelo serviço de push do navegador de quem recebe: Google (Chrome, Android), Apple (Safari, iPhone), Mozilla (Firefox) ou Microsoft (Edge). Esses serviços veem quando um aviso foi enviado a um aparelho, mas não o conteúdo, que vai cifrado. Se quiser que o título nem apareça na tela bloqueada, ligue "Ocultar o conteúdo na tela bloqueada" no Perfil. Precisa de HTTPS.
- **Chave VAPID.** Identifica o servidor para os serviços de push. Se a chave for perdida, os aparelhos inscritos param de receber, e cada pessoa precisa ativar de novo em Perfil. Guarde uma cópia de `dados/banco/vapid_private.pem` junto com os backups.
- **O plano gratuito do Open-Meteo é para uso não comercial.** Se você for usar isso num serviço pago, leia as condições do Open-Meteo antes.
- **Os fontes são carregados do próprio servidor**, sem serviços de fontes de terceiros.

## Licença

Código aberto para usar e modificar; venda não permitida.

Em três linhas: você pode usar, copiar, modificar e redistribuir o código (MIT), inclusive para uso pessoal ou da sua família. Não pode vender o software nem cobrar por um serviço cujo valor vem principalmente dele (Commons Clause). O texto completo está em [LICENSE](LICENSE), e os avisos das fontes e bibliotecas de terceiros em [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Documentação

- [docs/deploy-synology.md](docs/deploy-synology.md): guia passo a passo no Synology, com backup diário e atualização.
- [docs/api-contract.md](docs/api-contract.md): contrato da API.
- [ROADMAP.md](ROADMAP.md): o que já existe e o que vem depois.

---

## English summary

**Caderno de Bolso** is a personal planner that looks like a paper notebook: year, month, week and day views, coloured activities, sticky notes and stickers. It runs in the browser on a computer and can be installed on a phone as a PWA. Access is by invitation only.

You host it yourself (a PC, a NAS or a Raspberry Pi) with Docker: copy `.env.example` to `.env`, set `SECRET_KEY`, run `docker compose up -d --build`, create an invitation with `docker compose exec app flask invite create`, sign up with it, and promote the account to administrator with `flask user promote`. HTTPS is needed through a reverse proxy (Caddy or Nginx examples above). Your data stays on your server. Only the city is sent to Open-Meteo, if weather is enabled.

**License:** source-available under the Commons Clause on top of the MIT license. You may use and modify it, but you may not sell it. This is not an open-source license under the OSI definition.
