# Caderno de Bolso no Synology (passo a passo)

Este guia coloca o Caderno de Bolso para rodar no seu NAS Synology, usando o **Container Manager** (o Docker do DSM). O site e a API sobem num container só. Quem acessa é o **proxy reverso HTTPS do próprio DSM**, que cuida do certificado.

> **Onde entra o domínio.** Tudo que depende do endereço do site está marcado com **[DOMÍNIO]**. Ele **ainda não foi definido**. Não invente um: escolha o endereço quando tiver um, troque **[DOMÍNIO]** pelo seu (sem `https://`) e siga. Os lugares são: o `.env` (duas linhas `WEBAUTHN_...`), o proxy reverso do DSM e o certificado.

---

## 0. O que você vai precisar

- Um Synology com DSM 7 e o pacote **Container Manager** instalado.
- Acesso de administrador ao DSM e ao terminal por SSH (Painel de controle → Terminal e SNMP → Ativar SSH).
- O **git** no NAS (pacote **Git Server** do DSM ou equivalente), para baixar o projeto pelo terminal.
- O **domínio** do site: **[DOMÍNIO]**. Sem ele dá para testar pelo IP da rede, mas o login por passkey e o certificado HTTPS só funcionam de verdade com o domínio.

Tempo: a primeira construção da imagem demora alguns minutos (o NAS compila o site).

---

## 1. Baixar o projeto e preparar as pastas

1. Pelo SSH, entre na pasta `/volume1/docker` e clone o repositório público:

   ```
   cd /volume1/docker
   git clone https://github.com/lhsluis/CadernoDeBolso.git caderno-de-bolso
   ```

   A pasta `/volume1/docker/caderno-de-bolso` passa a ter o `Dockerfile`, os arquivos `docker-compose.yml` e `docker-compose.synology.yml`, o `.env.example` e o código. O repositório não tem nada privado: o `.env` e os dados são criados no NAS nos próximos passos. Para atualizar depois, use `git pull` (seção 7), não copie arquivos de novo.
2. Descubra o usuário dono das pastas do Docker. Pelo SSH, rode:

   ```
   id admin
   ```

   A saída mostra `uid=1026` e `gid=100`. Esses são os valores padrão do DSM e já estão no `.env.example` (`PUID=1026`, `PGID=100`). Se o seu for outro, anote os números: eles vão no `.env`.
3. Crie as pastas dos dados e dê a elas o dono certo:

   ```
   cd /volume1/docker/caderno-de-bolso
   mkdir -p dados/banco dados/backups
   sudo chown -R 1026:100 dados
   ```

   Se o `id admin` mostrou outros números, troque `1026:100` por eles (e use os mesmos no `.env`). Sem isso, o Docker cria as pastas como root, o app não consegue gravar o banco e não sobe (ver "Sem permissão de escrita" na seção 8).

---

## 2. Criar o arquivo `.env`

1. Na pasta do projeto, copie o modelo e deixe o arquivo com o seu usuário (assim o Editor de texto do DSM consegue salvar):

   ```
   cd /volume1/docker/caderno-de-bolso
   sudo cp .env.example .env
   sudo chown admin:users .env
   ```

2. Abra o `.env` (Editor de texto do DSM ou o editor que preferir) e preencha:

   - **`SECRET_KEY`**: a chave que protege sessões e o 2FA. Gere uma uma única vez, pelo SSH:

     ```
     sudo docker run --rm python:3.12.16-slim-bookworm python -c "import secrets; print(secrets.token_hex(32))"
     ```

     Copie a linha que aparecer e cole depois do `=`. **Guarde uma cópia desse valor em lugar seguro.** Trocar a chave depois desloga todo mundo e invalida o 2FA.
   - **`PUID` e `PGID`**: os números do passo 1.2 (padrão 1026 e 100).
   - **`COMPOSE_FILE`**: tire o `#` da linha `# COMPOSE_FILE=docker-compose.synology.yml`. Assim todo `docker compose` da pasta usa a versão sem limite de CPU, inclusive o script de restauração de backup (seção 6).
   - **`WEBAUTHN_RP_ID` e `WEBAUTHN_ORIGINS`**: deixe **vazios** enquanto não tiver o domínio. Quando tiver, preencha:

     ```
     WEBAUTHN_RP_ID=[DOMÍNIO]
     WEBAUTHN_ORIGINS=https://[DOMÍNIO]
     ```

     Atenção: a passkey fica presa a este domínio. Se trocar o domínio depois, as passkeys cadastradas deixam de funcionar.
   - As demais linhas podem ficar como estão.

3. Não compartilhe o `.env`. Ele é o único lugar com o segredo.

---

## 3. Subir o Caderno de Bolso

**Opção A: pelo Container Manager (interface)**

1. Container Manager → **Projeto** → **Criar**.
2. Nome: `caderno-de-bolso`. Caminho: `/volume1/docker/caderno-de-bolso`. Fonte: **criar a partir da pasta existente**. O DSM procura o `docker-compose.yml`, que tem limite de CPU. Se o log mostrar o erro `CPU CFS scheduler`, use a Opção B.
3. Avance e clique em **Concluído**. O DSM constrói a imagem e inicia o container. Acompanhe em **Projeto → caderno-de-bolso → Log**.

**Opção B: pelo terminal (SSH) — recomendada no Synology**

Com `COMPOSE_FILE` descomentado no `.env` (passo 2), o comando usa o `docker-compose.synology.yml` sozinho:

```
cd /volume1/docker/caderno-de-bolso
sudo docker compose up -d --build
```

Para ver se o container está saudável:

```
sudo docker ps --filter name=caderno-de-bolso
```

O status deve ser `Up ... (healthy)`. Se aparecer `Restarting`, veja a seção de problemas comuns.

**Conferir sem o proxy.** A porta 8090 só aceita conexão do próprio NAS (por segurança). Pelo SSH:

```
curl -s http://127.0.0.1:8090/api/v1/health
```

Resposta esperada: `{"status":"ok"}`.

---

## 4. Proxy reverso HTTPS do DSM [DOMÍNIO]

O proxy é o componente do DSM que recebe `https://[DOMÍNIO]` e repassa para o container. Ele também é quem envia os cabeçalhos que o app precisa.

**4.1 Certificado.** Painel de controle → **Segurança** → **Certificado** → **Adicionar** → Let's Encrypt → domínio **[DOMÍNIO]**. Depois, em **Configurar**, associe o certificado a esse domínio. (Precisa que o domínio aponte para o seu IP público e que a porta 443 esteja liberada no roteador.)

**4.2 Regra do proxy.** Painel de controle → **Portal de login** → **Avançado** → **Proxy reverso** → **Criar**:

| Campo | Valor |
|---|---|
| Descrição | Caderno de Bolso |
| Origem: protocolo | HTTPS |
| Origem: nome de host | **[DOMÍNIO]** |
| Origem: porta | 443 |
| Destino: protocolo | HTTP |
| Destino: nome de host | localhost |
| Destino: porta | 8090 |

**4.3 Cabeçalhos personalizados.** Na mesma regra, aba **Cabeçalhos personalizados** (se o seu DSM mostrar a opção), adicione:

- `X-Forwarded-Proto` = `https`
- `X-Forwarded-Host` = **[DOMÍNIO]**

O `X-Forwarded-For` (IP real de quem acessa) costuma já vir do próprio DSM. Ele é importante: sem ele, todos os acessos aparecem com o IP do NAS e o limite de tentativas de login fica compartilhado. Confira no passo 4.4.

**4.4 Conferir os cabeçalhos.** No PC, abra `https://[DOMÍNIO]/` e confira:

- O cadeado aparece e o site abre.
- Pelo SSH, o cabeçalho HSTS deve aparecer no acesso HTTPS e **não** aparecer no acesso por IP:

  ```
  curl -sI -H "X-Forwarded-Proto: https" http://127.0.0.1:8090/ | grep -i strict
  ```

  Saída esperada: `Strict-Transport-Security: max-age=31536000; includeSubDomains`.

---

## 5. Primeiro acesso: convite e administrador

O cadastro só acontece com um **convite**. Os convites são criados pela linha de comando dentro do container (nunca por uma página pública).

1. Gere um convite (válido por 30 minutos):

   ```
   sudo docker exec -it caderno-de-bolso flask invite create --count 1 --minutes 30
   ```

   A primeira linha da saída é o código, no formato `XXXX-XXXX-XXXX`.
2. Abra o site **[DOMÍNIO]**, clique em criar conta e use o código.
3. Transforme essa conta em administrador:

   ```
   sudo docker exec -it caderno-de-bolso flask user promote seu@email.com
   ```

Outros comandos úteis: `flask user count` (quantos cadastrados), `flask user disable-2fa <email>` (desativa o 2FA de alguém que perdeu o acesso, por exemplo depois de trocar a `SECRET_KEY`), `flask user promote <email> --revoke` (tira o admin).

Esqueceu a senha de alguém: o administrador entra no caderno, abre **Convites** e usa "Redefinir senha de um usuário" com o e-mail da pessoa. O link gerado vale 24 horas e serve uma vez; a senha atual continua valendo até a pessoa usá-lo. Se o próprio administrador esqueceu a senha e não consegue entrar, use o terminal: `sudo docker exec -it caderno-de-bolso flask user reset-password seu@email.com`. A senha temporária aparece uma vez; ela vale 24 horas, encerra as sessões da conta e obriga a troca no próximo acesso. 2FA e passkeys não mudam. Use `--yes` só em automação.

---

## 6. Backup diário

Os backups ficam em `/volume1/docker/caderno-de-bolso/dados/backups`:

- `diarios/`: as últimas **7** cópias diárias.
- `semanais/`: as últimas **4** cópias semanais.
- `antes-de-subir/`: uma cópia feita sempre que o container inicia, antes de migrar o banco (as últimas 5).
- `antes-da-restauracao/`: o banco que estava no ar antes de cada restauração (as últimas 10).

Cada cópia passa por uma verificação de integridade. Uma cópia com problema é apagada e o erro aparece no log.

**Agendar (uma vez):** Painel de controle → **Agendador de tarefas** → Criar → **Tarefa definida pelo usuário** → **Script definido pelo usuário**.

- Usuário: **root**
- Programação: **diariamente**, por exemplo 03:00
- Comando: `sh /volume1/docker/caderno-de-bolso/deploy/backup-diario.sh`

Para testar agora, em **Ações** → **Executar** e depois confira se surgiu um arquivo em `dados/backups/diarios/`.

**Recomendação:** o backup fica no mesmo NAS. Para se proteger de um defeito no disco, use o **Hyper Backup** para copiar a pasta `dados/backups` para outro disco, outro NAS ou a nuvem.

### Restaurar um backup

1. Escolha o arquivo em `dados/backups` (por exemplo `diarios/app-20261228-030000-123456.db`). O caminho que você digita é relativo a `dados/backups`.
2. Pelo SSH:

   ```
   cd /volume1/docker/caderno-de-bolso
   sudo sh deploy/restaurar-backup.sh diarios/app-20261228-030000-123456.db
   ```

3. O script pede para digitar `RESTAURAR`. Ele para o app, confere o backup, guarda o banco atual em `antes-da-restauracao/` e volta a subir o app.

Se o backup estiver danificado, o script não mexe em nada e sobe o app com o banco que já estava.

**Banco danificado e app reiniciando em loop.** Se o banco atual estiver corrompido, o app não sobe: a cópia de segurança da subida falha, o container para e o Docker tenta de novo sem parar (`Restarting`). Nesse caso, a restauração continua valendo. O próprio script para o container que estiver reiniciando e restaura o backup escolhido. O banco danificado não se perde: o arquivo principal é guardado em `antes-da-restauracao/` com o nome `app-danificado-...db`, para análise. Os arquivos `-wal` e `-shm` ao lado também são guardados, **se ainda existirem**: durante o loop de reinício, o próprio SQLite pode apagá-los ao tentar abrir o banco danificado. Depois da restauração, o app sobe normalmente.

---

## 7. Atualizar e voltar à versão anterior

**Atualizar**

1. Guarde a versão atual como "anterior" (assim dá para voltar):

   ```
   sudo docker tag caderno-de-bolso:local caderno-de-bolso:anterior
   ```

2. Baixe as mudanças pelo git (o `.env` e a pasta `dados/` não estão no git, então não são tocados). Rode como `admin`, sem `sudo`, para os arquivos continuarem com o seu dono:

   ```
   cd /volume1/docker/caderno-de-bolso
   git pull
   ```

   Se o `git pull` reclamar de alterações locais, não force nada: rode `git status`, veja o que mudou e pergunte antes de descartar.
3. Construa e suba:

   ```
   sudo docker compose up -d --build
   ```

Antes de migrar o banco, o container faz a cópia `antes-de-subir/`. Se a migração falhar, o app não sobe e o erro aparece no log.

**Quem usa um script de deploy próprio** (um que faz git pull, build e subida sozinho): aponte o script para `docker-compose.synology.yml`, mantenha o nome do projeto `caderno-de-bolso` e pule o backup de Postgres, porque o app usa SQLite. A cópia do banco já sai sozinha em `antes-de-subir/` a cada subida.

**Voltar à versão anterior**

1. No `.env`, troque `VERSAO_IMAGEM=local` por `VERSAO_IMAGEM=anterior`. Isso volta só a imagem (o código que roda). A pasta continua com o código novo do git, e o rollback não precisa do git.
2. Suba sem construir de novo:

   ```
   sudo docker compose up -d
   ```

3. Se a versão nova já tinha alterado o banco (migrou), a versão antiga pode não entender o banco. Nesse caso, restaure a cópia de antes da atualização:

   ```
   sudo sh deploy/restaurar-backup.sh antes-de-subir/<nome do arquivo>.db
   ```

Depois de confirmar que tudo voltou, você pode trocar `VERSAO_IMAGEM` de novo para `local` quando for atualizar outra vez.

---

## 8. Problemas comuns

| O que aparece | O que fazer |
|---|---|
| Container reinicia sem parar (`Restarting`) | Veja o log: `sudo docker logs caderno-de-bolso`. Causas comuns: `SECRET_KEY` vazia ou curta (mínimo 32 caracteres) ou faltando. |
| Log diz "Sem permissão de escrita em /data/banco" | `PUID` e `PGID` do `.env` não batem com o dono das pastas. Refaça o passo 1.3 (`chown` das pastas `dados`) e confira o `.env`. |
| Erro `NanoCPUs can not be set, as your kernel does not support CPU CFS scheduler` | O kernel do NAS recusa limite de CPU. Use o `docker-compose.synology.yml`: descomente `COMPOSE_FILE` no `.env` (passo 2) e suba pela Opção B (seção 3). |
| Log diz "A migração falhou" | Não force a subida. Veja a mensagem acima dela no log. A cópia de antes está em `dados/backups/antes-de-subir/`. |
| Log diz "A cópia de segurança falhou (o banco pode estar danificado)" e o container reinicia em loop | Restaure um backup íntegro com `sudo sh deploy/restaurar-backup.sh diarios/<arquivo>.db` (seção 6). O script para o container que está reiniciando e guarda o banco danificado em `antes-da-restauracao/`. |
| O site abre, mas sem cadeado (HTTP) | Confirme que a regra do proxy usa HTTPS na origem e que o certificado está associado ao domínio (passo 4.1). |
| Sem a linha HSTS no domínio | Falta o cabeçalho `X-Forwarded-Proto: https` no proxy (passo 4.3). |
| Passkey responde erro de configuração | `WEBAUTHN_RP_ID` e `WEBAUTHN_ORIGINS` estão vazios. Preencha com o domínio (passo 2) e reinicie. |
| Login pede código do 2FA e você não tem mais acesso | Um administrador roda `flask user disable-2fa <email>` (passo 5). |
| Muitas tentativas de login bloqueadas de uma vez só | O DSM não está enviando o `X-Forwarded-For`. Confira o passo 4.3. |
| O build demora ou o NAS fica lento | Normal na primeira vez. O container usa até 384 MB de memória. Construa com o NAS menos ocupado. |
| Trocou a `SECRET_KEY` e todo mundo caiu | Esperado: a chave mudou. Os usuários entram de novo. Quem tinha 2FA usa `disable-2fa` e reativa no Perfil. |

Para ver o estado geral a qualquer momento:

```
sudo docker ps --filter name=caderno-de-bolso
sudo docker logs --tail 50 caderno-de-bolso
```

---

## 9. Lembretes e sino de notificações (opcional)

O campo "Lembrar" e o sino funcionam sem nenhuma configuração extra. O envio para o celular ou o computador (lembretes por push) precisa de três coisas:

1. **HTTPS no proxy do DSM** (seção 4). O navegador só aceita notificações em conexão segura.
2. **Um contato do servidor** no `.env`: `VAPID_SUBJECT=mailto:operacao@seudominio.exemplo`. É um contato da operação, nunca o e-mail de uma pessoa usuária. Com ele preenchido, o envio liga sozinho. `PUSH_NOTIFICATIONS=false` desliga o envio de propósito.
3. **A chave do servidor no volume do banco.** Na primeira subida, o app cria `dados/banco/vapid_private.pem` (permissão restrita). Ela identifica o servidor junto aos serviços de push. Se for perdida, os aparelhos param de receber e cada pessoa precisa ativar de novo em Perfil. Guarde uma cópia com os backups (seção 6).

Cada pessoa ativa em **Perfil > Lembretes neste aparelho**. A permissão do navegador só é pedida quando a pessoa toca no botão.

No iPhone, os lembretes só funcionam com o caderno instalado na **Tela de Início** (Compartilhar, Adicionar à Tela de Início), no iOS 16.4 ou mais novo.

Para desligar tudo (campo "Lembrar", sino e agendador), use `LEMBRETES=false` e reinicie. Para ver se o agendador subiu, procure no log a linha "agendador de lembretes iniciado" (uma vez só).

## Resumo de segurança desta instalação

- A porta 8090 fica presa ao `127.0.0.1` do NAS: só o proxy do DSM chega até ela.
- O container roda com um usuário comum (não root), sem capacidades extras, com sistema de arquivos somente leitura. Escreve apenas no banco, nos backups e numa pasta temporária.
- A memória tem limite (384 MB). O processador não tem limite no `docker-compose.synology.yml`, porque alguns kernels do Synology recusam esse limite.
- O `.env` e a pasta `dados/` nunca vão para o git nem para a imagem.
