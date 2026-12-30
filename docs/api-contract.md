# Contrato da API (Caderno de Bolso)

Base: `/api/v1`. JSON em snake_case. Datas `AAAA-MM-DD`, horas `HH:MM` sem fuso (horário local do caderno), cores `#rrggbb` (sempre minúsculas na resposta).

## Erros

Todo erro sai no mesmo formato:

```json
{"error": {"code": "VALIDATION_ERROR", "message": "Dados inválidos.", "fields": {"campo": "motivo"}}}
```

`fields` só aparece em erro de validação. Códigos principais:

| Código | Status | Quando |
|---|---|---|
| `UNAUTHENTICATED` | 401 | Sem sessão ou sessão invalidada (ex.: troca de senha em outro aparelho) |
| `INVALID_CREDENTIALS` | 401 | E-mail ou senha errados (mensagem igual nos dois casos) |
| `FORBIDDEN` | 403 | Usuário sem permissão de administrador |
| `NOT_FOUND` | 404 | Recurso inexistente ou de outro usuário (nunca diferencia) |
| `CSRF_INVALID` | 400 | Escrita sem cabeçalho `X-CSRFToken` válido |
| `VALIDATION_ERROR` | 400 | Dados fora das regras (`fields` diz o campo) |
| `WRONG_PASSWORD` | 400 | Senha atual errada na troca de senha |
| `INVITE_INVALID` | 400 | Convite inexistente, usado, expirado ou revogado |
| `EMAIL_TAKEN` | 409 | E-mail já cadastrado (o convite não é consumido) |
| `INVITE_NOT_PENDING` | 409 | Revogar convite que já não está pendente |
| `CATEGORY_EXISTS` | 409 | Nome de categoria repetido (sem diferenciar caixa nem acento) |
| `CATEGORY_LIMIT_REACHED` | 409 | Mais de 40 categorias |
| `ACTIVITY_LIMIT_REACHED` | 409 | Mais de 20000 atividades |
| `COLOR_LIMIT_REACHED` | 409 | Mais de 24 cores salvas |
| `NOTE_LIMIT_REACHED` | 409 | Mais de 12 post-its no mesmo dia ou semana |
| `DIARY_LIMIT_REACHED` | 409 | Mais de 20 notas de diário no dia, ou 5000 na conta |
| `PAGE_STICKER_LIMIT_REACHED` | 409 | Mais de 20 adesivos soltos na mesma página |
| `TOTP_INVALID` | 400 | Código do app errado |
| `TOTP_REUSED` | 400 | Código do app já usado neste passo de 30 s |
| `RECOVERY_CODE_INVALID` | 400 | Código de recuperação errado ou já usado |
| `TWO_FACTOR_ALREADY_ENABLED` / `TWO_FACTOR_NOT_ENABLED` / `TWO_FACTOR_SETUP_REQUIRED` | 409 | Estado do 2FA não permite a ação |
| `TWO_FACTOR_PENDING_EXPIRED` | 401 | Confirmação em duas etapas expirou |
| `TWO_FACTOR_SECRET_UNREADABLE` | 409 | SECRET_KEY mudou: desative o 2FA (CLI) e ative de novo |
| `PASSKEY_NOT_CONFIGURED` | 503 | RP ID ou origens não configurados |
| `PASSKEY_CHALLENGE_EXPIRED` | 400 | Desafio expirou ou já foi usado |
| `PASSKEY_INVALID` | 400 | Credencial não verificada |
| `PASSKEY_ALREADY_REGISTERED` | 409 | Passkey já cadastrada |
| `PASSWORD_CHANGE_REQUIRED` | 403 | Senha temporária: a API só aceita ver a sessão, trocar a senha e sair |
| `RESET_LINK_INVALID` | 400 | Link de redefinição inexistente, usado, vencido ou substituído (mesma mensagem para todos) |
| `WEATHER_UNAVAILABLE` | 503 | Previsão indisponível (fonte fora do ar sem valor recente, ou desligada no servidor) |
| `RATE_LIMITED` | 429 | Limite de tentativas ou de escritas |
| `UNSUPPORTED_MEDIA_TYPE` | 415 | Corpo sem `Content-Type: application/json` |

## Segurança e sessão

- Cookie de sessão: `HttpOnly`, `SameSite=Lax`, `Secure` em produção, validade de 30 dias. Sem cookie "lembrar de mim".
- Escritas (`POST`, `PUT`, `PATCH`, `DELETE`) exigem `X-CSRFToken`, obtido em `GET /auth/csrf`.
- Troca de senha incrementa a versão da sessão: as outras sessões caem; a atual continua.
- Todo dado do caderno é filtrado pelo dono. Item de outro usuário responde `404`.
- Respostas da API: `Cache-Control: no-store`.

## Auth e convites

### `GET /auth/csrf`
→ `200 {"csrf_token": "..."}`

### `POST /auth/register` (3 por minuto)
Body: `{first_name, last_name?, email, password, invite_code}`. Senha com 10 a 128 caracteres, com minúscula, maiúscula, número e símbolo. O convite é consumido na mesma transação do cadastro: se algo falhar, nada é gravado.
→ `201` usuário, já logado.

### `POST /auth/login` (5 por minuto)
Body: `{email, password}` → `200` usuário. Erro genérico `INVALID_CREDENTIALS`.

### `POST /auth/logout` → `204`
Corpo opcional `{endpoint}`: o endereço de push deste navegador. O aparelho sai da conta (os lembretes não vão para a próxima pessoa).

### `GET /auth/me` → usuário
### `PATCH /auth/me` (`first_name`, `last_name`, `week_start`) → usuário
`week_start`: `0` domingo, `1` segunda.

### `POST /auth/change-password` (5 por minuto)
Body: `{current_password, new_password}` → `204`.
Com senha temporária (redefinida pelo administrador), a senha nova não pode ser igual à temporária (`400 VALIDATION_ERROR`, `fields.new_password`). Ao trocar, a marca de troca obrigatória é desligada.

Usuário: `{id, email, first_name, last_name (null se vazio), is_admin, week_start, city (null ou {name, region, country}), must_change_password}`.

### Link de redefinição (uso único, 24 h)
- `POST /users/password-reset-link` (admin; 5 por minuto por admin) `{email, admin_password}` → `201` `{email, first_name, token, expires_at}`. A senha do admin confere antes de tudo (`400 WRONG_PASSWORD`, conta também no limite). Próprio e-mail: `400 VALIDATION_ERROR` com `fields.email`. E-mail sem conta: `404 NOT_FOUND`.
- O token é `secrets.token_urlsafe(32)`. O banco guarda só o SHA-256 (`password_reset_tokens.token_hash`). O token não vai para o log; o log registra quem gerou (id do admin) e para qual conta (id do usuário).
- Gerar o link **não altera a conta**: a senha e as sessões atuais continuam valendo até o link ser usado. Um link novo para a conta invalida os pendentes anteriores. Os vencidos saem da tabela.
- `POST /auth/password-reset` (público; 5 por minuto por IP) `{token, new_password}` → `204`. A senha nova segue a regra do cadastro (senha fraca dá `400 VALIDATION_ERROR` e não gasta o link). O uso é atômico: um link vale uma vez. Inexistente, usado, vencido ou substituído: `400 RESET_LINK_INVALID`.
- Ao usar: troca a senha, encerra as sessões, tira a marca de troca obrigatória e apaga os outros links da conta. **Não abre sessão**: a pessoa entra depois. 2FA e passkeys continuam como estavam.
- Trocar a senha pelo Perfil ou pelo CLI invalida os links pendentes da conta. O `flask user promote <email> --revoke` apaga os links pendentes criados por esse admin.

### Senha temporária (redefinição pelo CLI)
Pela tela Convites o administrador gera um **link de redefinição** (ver acima), e não uma senha. Pelo terminal do servidor continua valendo `flask user reset-password <email> [--yes]`: gera uma senha temporária forte, mostrada uma vez, e nunca a aceita como argumento nem a grava em log. Encerra as sessões da conta, registra o evento no log de segurança (`caderno.seguranca`, sem a senha) e não altera 2FA nem passkeys.
- A conta fica com `must_change_password = true` e `temp_password_until` = 24 h. Login por senha, 2FA e passkey abrem a sessão, e a resposta traz `must_change_password: true`.
- Com a marca ligada, qualquer rota fora de `GET /auth/me`, `GET /auth/csrf`, `POST /auth/change-password` e `POST /auth/logout` responde `403 PASSWORD_CHANGE_REQUIRED`. A trava é no servidor.
- Passado o prazo, o login (qualquer um dos três) responde `401 INVALID_CREDENTIALS`, e uma sessão aberta deixa de valer (`401 UNAUTHENTICATED`).

### Login com verificação em duas etapas (2FA, TOTP)
Opcional por usuário. Login com senha correta e 2FA ativo **não abre sessão**: responde `200 {"two_factor_required": true}` e guarda um estado pendente (5 min) na sessão.

- `POST /auth/login/2fa` (5 por minuto por IP) `{code}` ou `{recovery_code}` (exatamente um) → `200` usuário, já logado.
  - Código do app (TOTP, 6 dígitos, janela de ±30 s): cada passo de 30 s vale uma vez (`TOTP_REUSED`, 400), com consumo atômico.
  - Código de recuperação: 10 por usuário, uso único, guardado só como hash (`RECOVERY_CODE_INVALID`, 400).
  - Limite por usuário, além do limite por IP: 5 erros seguidos bloqueiam as provas do 2FA da conta por 15 min (`RATE_LIMITED`, 429). Login certo zera o contador. A sessão anterior não escapa do limite.
  - Estado pendente expirado ou trocado a senha: `TWO_FACTOR_PENDING_EXPIRED` (401).
- Uso único do estado pendente: o cookie é do cliente e pode ser reenviado. Um estado já consumido por um código certo é recusado no servidor (`used_tokens`), mesmo com um código novo. Erro de código não gasta o estado: o usuário pode digitar de novo.
- `POST /auth/2fa/setup` (5 por minuto) `{password}` → `{secret, otpauth_uri}`. Gera o segredo (ainda inativo). Exige a senha atual.
- `POST /auth/2fa/enable` (10 por minuto) `{code}` → `{recovery_codes: [...10], user}`. Ativa com um código do app (prova de posse). Ativar incrementa `session_version`: só a sessão atual continua.
- `POST /auth/2fa/disable` (5 por minuto) `{password, code | recovery_code}` → usuário. Exige senha e prova. Desativar incrementa `session_version`.
- `POST /auth/2fa/recovery-codes/regenerate` (5 por minuto) `{password, code | recovery_code}` → `{recovery_codes}`. Os códigos antigos deixam de valer.

**Segredo cifrado.** O segredo TOTP é cifrado em repouso com uma chave derivada da `SECRET_KEY` (HKDF-SHA256). **Trocar a `SECRET_KEY` invalida o 2FA**: quem tem 2FA ativo recebe `TWO_FACTOR_SECRET_UNREADABLE` (409). Solução: `flask user disable-2fa <email>` (CLI, sem senha nem código) e ativar de novo pelo Perfil.

Trocar a senha (`POST /auth/change-password`) também incrementa `session_version`.

### Passkeys (WebAuthn, login sem senha)
Só com `WEBAUTHN_RP_ID` e `WEBAUTHN_ORIGINS` configurados; sem eles, respondem `503 PASSKEY_NOT_CONFIGURED`. Em desenvolvimento, o padrão é `localhost` e `http://localhost:5183`. Trocar o domínio invalida as passkeys. Nome exibido pelo navegador: "Caderno de Bolso".

- `POST /auth/passkeys/register/options` (10 por minuto) `{password}` → opções WebAuthn (desafio guardado na sessão, 5 min). Exige login e senha.
- `POST /auth/passkeys/register/verify` (10 por minuto) `{credential, name?}` → `201 {passkey}`. Desafio de uso único. Máximo 10 por conta.
- `GET /auth/passkeys` → `{passkeys: [{id, name, created_at, last_used_at}]}`. Chave pública nunca sai da API.
- `DELETE /auth/passkeys/<id>` (5 por minuto) `{password}` → `204`. Exige senha. Passkey de outro usuário: `404`.
- `POST /auth/login/passkey/options` (10 por minuto) → opções de login (sem `allowCredentials`).
- Desafios de passkey (login e cadastro) são de uso único **no servidor** (tabela `used_tokens`, guarda só o hash): cookie reenviado não reaproveita o desafio, nem após falha de verificação. Login repetido responde o mesmo `401 INVALID_CREDENTIALS`; cadastro repetido, `PASSKEY_CHALLENGE_EXPIRED`.
- `POST /auth/login/passkey/verify` (10 por minuto) `{credential}` → `200 {user}`, já logado. Passkey não pede TOTP. Falha de verificação, credencial desconhecida ou contador que não sobe: `401 INVALID_CREDENTIALS` (mesma resposta do login por senha).

### Capacidades (público)
- `GET /auth/capabilities` → `{passkeys: bool, weather: bool}`. O front esconde o que estiver indisponível.

### Usuário (`/auth/me` e demais respostas de usuário)
Campos adicionais: `two_factor_enabled` (bool), `passkey_count` (int), `city` (ver previsão). Nunca aparecem segredo TOTP, código de recuperação nem chave de passkey.

### Convites (somente administrador; cada admin vê e revoga só os seus)
- `POST /invites` `{count?=1 (1-20), minutes?=10080 (5-10080)}` → `201` lista. Limite de 10 por dia por usuário.
- `GET /invites` → lista com `status`: `pending`, `used`, `revoked` ou `expired`, e `used_by` quando usado.
- `DELETE /invites/<id>` → `204` (só convite pendente; senão `INVITE_NOT_PENDING`).

CLI (produção: `docker compose exec app flask ...`):
- `flask invite create [--count 1..20] [--minutes 5..10080, padrão 30]`
- `flask user promote <email> [--revoke]`. Revogar admin expira os convites pendentes dele e apaga os links de redefinição pendentes criados por ele.
- `flask user reset-password <email> [--yes]`. Senha temporária de 24 h e troca obrigatória; encerra as sessões. Sem `--yes`, pede confirmação.

## Caderno

Escritas: 120 por minuto por usuário (`429` depois disso). Leituras: sem limite.

### Categorias
- `GET /categories` → `[{id, name, color, position}]`
- `POST /categories` `{name (1-40), color, position?}` → `201`
- `PATCH /categories/<id>` `{name?, color?, position?}`
- `DELETE /categories/<id>` → `204` (atividades ligadas ficam sem categoria)

### Atividades

Campos de uma atividade (POST/PATCH da série):
- `title` (1-120), `note` (até 2000, padrão `""`), `date`, `end_date` (nulo ou `>= date`, até 366 dias depois), `start_time`, `end_time` (só com `start_time`; em item de um dia, `end_time` > `start_time`), `category_id` (da própria conta), `color` (nulo = herda da categoria, ou `#a9c5a0`), `sticker` (adesivo: nulo ou exatamente um emoji, ver abaixo), `position` (opcional), `recurrence` (nulo ou objeto).
- `sticker`: exatamente um emoji (um grafema: aceita sequência ZWJ, tom de pele, bandeira, keycap e variação FE0F), até 64 bytes UTF-8. Texto comum, HTML, letras, números soltos e mais de um emoji são recusados com `VALIDATION_ERROR` (`400`, campo `sticker`). Clientes antigos que não enviam o campo ficam com nulo.
- `recurrence`: `{freq: daily|weekly|monthly|yearly, interval?: 1-52, weekdays?: [0-6] (só weekly; 0 domingo; vazio = dia de date), until?: data (inclusiva, >= date)}`.
- Atividade com repetição não tem `end_date`.
- Regra: dia 31 mensal cai no último dia dos meses curtos e volta ao 31 depois; 29/02 anual cai em 28/02 nos anos comuns. Ocorrências são calculadas na leitura.

Item devolvido:
```json
{"id": 1, "occurrence_date": "2026-03-05", "title": "...", "note": "", "date": "2026-04-20",
 "end_date": null, "start_time": "09:00", "end_time": "10:00", "category_id": 2,
 "color": "#f4c2c2", "own_color": null, "sticker": "🦷", "done": false, "position": 0,
 "recurrence": {"freq": "monthly", "interval": 1, "weekdays": [], "until": null}}
```
`occurrence_date` é a data original da ocorrência (nulo se não repete). `date` é a data efetiva (pode ter sido movida). `own_color` é nulo quando herda. `sticker` é o efetivo (da ocorrência ou, se nulo, da série). `done` em série vale para a ocorrência.

- `GET /activities?from=&to=` (obrigatórios, até 372 dias). Lista as ocorrências que tocam o intervalo, inclusive períodos que começaram antes e exceções movidas para dentro ou para fora. Uma ocorrência movida para antes do início ou depois do `until` da série também aparece na consulta do novo dia.
- Se a mudança de horário da série deixar uma ocorrência com fim antes ou igual ao início, a leitura devolve `end_time: null` (não cria par inválido). Ordem: `date`, sem hora primeiro, `start_time`, `position`, `id`.
- `POST /activities` → `201` item da série.
- `GET /activities/<id>`, `PATCH /activities/<id>`, `DELETE /activities/<id>` (série inteira). PATCH que muda `date` ou `recurrence` apaga as exceções que deixaram de ser ocorrência.
- `PATCH /activities/<id>/occurrences/<AAAA-MM-DD>` `{title?, note?, date?, start_time?, end_time?, color?, sticker?}`. Só esta ocorrência. Nulo em `start_time`, `end_time`, `color` ou `sticker` volta a herdar da série. `404` se a data não é ocorrência da série (também `404` para atividade sem repetição).
- `DELETE /activities/<id>/occurrences/<AAAA-MM-DD>` → `204` cancela só esta.
- `PUT /activities/<id>/done` `{done: bool, occurrence_date?}`. `occurrence_date` é obrigatório em série. Idempotente. Concluir uma ocorrência não conclui as outras.
- `GET /activities/search?q=` (2 a 60 caracteres; título e nota; sem acento nem caixa; `%` e `_` são literais; até 50). Devolve atividades (não ocorrências), ordenadas por data.

### Post-its (dia e semana)
Limite: 12 por dia e 12 por semana (`NOTE_LIMIT_REACHED`, 409). Texto de 1 a 1000 caracteres, contados em code points (como `len` do Python; um emoji composto conta mais de um).
- Post-it de **dia**: `date` é o próprio dia.
- Post-it de **semana**: o servidor guarda a segunda-feira contida na semana do usuário, conforme `week_start` (domingo: a semana vai do domingo ao sábado; segunda: da segunda ao domingo). Um domingo cai na semana da segunda seguinte (com `week_start=0`) ou da anterior (com `week_start=1`). Exemplo: 03/01/2027 com semana de segunda vira 28/12/2026; com semana de domingo, 04/01/2027.

Item: `{id, scope: "day"|"week", date, text, color, position, stickers}`. Em post-its de semana, `date` é a segunda normalizada.

Adesivos do post-it (`stickers`): lista de até 3 `{emoji, x, y}`. `emoji` segue a mesma regra do adesivo de atividade. `x` e `y` são números finitos entre 0 e 1 (fração da largura e da altura do papel), então a posição vale em qualquer tamanho. Lista fora da faixa, `NaN` ou mais de 3 itens: `400`. Ausente ou vazio = sem adesivos. Guardado como JSON na própria linha do post-it.

- `GET /notes?from=&to=` (até 372 dias): post-its de dia no intervalo e de semana cuja semana toca o intervalo. Ordem: data, posição, id.
- `POST /notes` `{scope, date, text, color?, stickers?}` → `201` item. Cor padrão `#f2de9b`. Posição vai para o fim do dia/semana.
- `PATCH /notes/<id>` `{text?, color?, position?, date?, stickers?}` → item. `stickers` substitui a lista inteira. Em post-it de semana, `date` é normalizada de novo.
- `DELETE /notes/<id>` → `204`.

### Diário (notas com título e corpo)
Notas ligadas a um dia, listadas na coluna direita entre as atividades e os post-its. Login obrigatório; posse por `user_id` (de outro usuário ou inexistente: `404`). Escritas passam por CSRF e pelo limite de escritas.
Limites: 20 notas por dia e 5000 por conta. Estourar qualquer um: `409` `DIARY_LIMIT_REACHED` (criar, ou mover de dia por `PATCH`). Editar sem mudar de dia não conta de novo.
- `title`: 1 a 120 code points. Quebra de linha vira espaço; pontas são aparadas; só espaço é recusado.
- `body`: 1 a 20000 code points. `\r\n` e `\r` viram `\n`; linhas em branco e recuos do meio do texto são preservados; pontas são aparadas; só espaço é recusado. Corpo aceita até 256 KB de JSON (emoji escapado conta 12 bytes); o limite de 16 KB das outras rotas continua valendo nelas.
- Texto de nota nunca vai para log.

Resumo: `{id, date, title, excerpt, created_at, updated_at}`. `excerpt` é o corpo com espaços e quebras colapsados e aparados, até 120 code points, sem reticências. Completo: resumo mais `body`.

- `GET /diary?from=&to=`: resumos no intervalo (mesmas regras de `from`/`to` das outras rotas, até 372 dias). Ordem: `date` asc, `created_at` asc, `id` asc.
- `GET /diary` (sem `from` nem `to`): todos os resumos. Ordem: `date` desc, `created_at` desc, `id` desc. Só um dos dois parâmetros: `400`.
- `GET /diary/<id>` → completo.
- `POST /diary` `{date, title, body}` → `201` completo.
- `PATCH /diary/<id>` `{date?, title?, body?}` → completo. `null` em qualquer campo: `400`.
- `DELETE /diary/<id>` → `204`.
- Conta apagada: as notas de diário saem junto (cascata).

### Adesivos soltos (por página)
Cada adesivo pertence a uma página: `tipo` (`dia`, `semana`, `mes`, `ano`) mais uma data-âncora. A semana usa a segunda da semana do usuário (como o post-it de semana). Máximo de 20 por página (`PAGE_STICKER_LIMIT_REACHED`, 409). `regiao` é um bloco pequeno da página: `cabecalho`, `cabecalho-direita`, `horas`, `postits`, `mes-grade`, `ano-mes-0` a `ano-mes-11`, ou `semana-dia-0` a `semana-dia-6` (domingo é 0). `x` e `y` são frações (0 a 1) desse bloco, então o adesivo rola com ele; `giro` em graus (-180 a 180); `tamanho` `pequeno`, `medio` ou `grande`; `ordem` é a camada (maior fica na frente). `emoji` é um só emoji (como nos adesivos de atividade).
- `GET /page-stickers?tipo=&data=` → lista da página que contém `data`, de trás para a frente.
- `POST /page-stickers` `{tipo, data, emoji, regiao, x, y, tamanho?, giro?}` → `201` item. A ordem vai para o topo.
- `PATCH /page-stickers/<id>` `{regiao?, x?, y?, tamanho?, giro?, ordem?, emoji?}` → item. Só o dono; de outro usuário responde `404`.
- `DELETE /page-stickers/<id>` → `204`.

### Cores salvas
- `GET /colors` → `{colors: ["#rrggbb", ...]}`
- `POST /colors` `{color}` → `201 {colors}`. Repetida é idempotente. Máximo 24.
- `DELETE /colors/<rrggbb>` (sem `#`) → `204`. Idempotente.

## Previsão do tempo

Dados do tempo por Open-Meteo.com. Sem chave. Atribuição exigida: "Dados do tempo por Open-Meteo.com".

- `GET /weather/cities?q=` (2 a 60 caracteres; até 8 resultados, em português) → `[{id, name, region, country}]`. Limite de 30 buscas por minuto por usuário (`429`). Cache de 24 h por texto.
- `PUT /weather/city` `{id}` → usuário. O `id` vem da busca. O servidor consulta a cidade pelo id e grava nome, região, país, coordenadas e fuso. **O cliente nunca envia coordenadas**; campos extras dão `400`.
- `DELETE /weather/city` → `204`.
- `GET /weather/forecast` → `{city, updated_at, stale, days}`. `city` é `{name, region, country}` ou `null`; `days` é `[{date, min, max, rain_probability, code, summary, apparent_max, apparent_min, humidity_mean, humidity_min, uv_max, precipitation_sum, wind_gust_max, sunrise, sunset}]` (7 dias; `summary` em português, pelo código WMO). Campos novos (`apparent_*` sensação térmica °C, `humidity_*` umidade relativa %, `uv_max` índice UV, `precipitation_sum` mm, `wind_gust_max` rajada km/h, `sunrise`/`sunset` `AAAA-MM-DDTHH:MM` no fuso da cidade) são **opcionais no cliente**: ausentes ou `null` quando a fonte não traz; cópias offline antigas não os têm. Sem cidade: `200` com `city: null`, `updated_at: null`, `stale: false` e `days: []`.
  - Cache de 1 h por cidade, compartilhado entre usuários da mesma cidade.
  - Falha da fonte: devolve o último valor com `stale: true` por até 12 h; depois, `503 WEATHER_UNAVAILABLE`.
  - Só o nome da busca e coordenadas arredondadas a 2 casas saem do servidor.
- Usuário em `/auth/me` traz `city: null | {name, region, country}`.
- Desligada no servidor (`WEATHER_ENABLED=false`): busca, cidade e previsão respondem `503`.

## Lembretes por push

Só com `PUSH_NOTIFICATIONS=true` e `VAPID_SUBJECT` preenchido. Sem isso, `GET /push/config` responde `enabled: false` e as demais rotas respondem `503 PUSH_UNAVAILABLE`. Todas exigem login e CSRF (`X-CSRFToken`) nas escritas.

### `GET /push/config` → `{enabled, public_key, hide_content, max_devices, max_leads}`
`public_key` é a chave VAPID pública (base64url) para o navegador se inscrever. `null` quando desligado.

### `PUT /push/settings` `{hide_content}` → configuração
Liga ou desliga "ocultar o conteúdo na tela bloqueada" (o aviso vira "Você tem um lembrete").

### `GET /push/devices` → `[{id, device_name, created_at, marca}]`
Aparelhos da conta. `marca` é um resumo não reversível do endereço de push (12 caracteres); o front o usa para marcar "este aparelho".

### `POST /push/devices` (120 por minuto) → `201 {id, device_name, created_at, marca}`
Body: `{endpoint, keys: {p256dh, auth}, timezone, device_name}`. `timezone` é o fuso IANA do navegador (validado; usado para calcular o horário dos avisos). `endpoint` só aceita `https` e os hosts de `PUSH_ALLOWED_HOSTS` (padrão: Google, Mozilla, Apple e Microsoft), sem porta fora do padrão, sem credenciais e sem IP literal. Se o endereço já existia de outra conta, passa para esta conta.
- Limite de `PUSH_MAX_DEVICES` aparelhos por conta (padrão 10): `409 PUSH_DEVICE_LIMIT`.

### `DELETE /push/devices/{id}` → `204` (só aparelho da própria conta)

### `POST /push/unsubscribe` `{endpoint}` → `204`
Remove o aparelho deste navegador da conta. Idempotente. Usado antes de sair.

### `POST /push/test` (6 por minuto) → `{enviados, falhas}`
Envia um aviso de teste a todos os aparelhos da conta.

### `GET /push/activities/{id}/reminders` → `{leads}`
### `PUT /push/activities/{id}/reminders` `{leads}` → `{leads}` (120 por minuto)
Avisos da atividade (vale para a série inteira). Até 2, sem repetir. `leads` aceitos:
- com horário: `at` (na hora), `10m`, `30m`, `1h`, `1d` (um dia antes);
- sem horário: `day8` (no dia, às 8h), `eve20` (na véspera, às 20h).
Lista vazia remove os avisos. Tipo incompatível com o horário: `400 VALIDATION_ERROR`.

Regras de entrega (servidor): ocorrência concluída ou cancelada não avisa; ocorrência movida avisa no novo horário; aviso atrasado em mais de 15 min é descartado. Cada aparelho recebe cada aviso no máximo uma vez: o registro de entrega é gravado antes do envio. `404`/`410` do serviço de push apagam o aparelho. Falha transitória (rede, tempo limite, `429`, `5xx`) é repetida na próxima volta do agendador (30 s), só enquanto o aviso ainda está na janela de 15 min, e os aparelhos que já receberam não recebem de novo. Recusa definitiva (outros `4xx`) não repete. Se o servidor cair no meio de um envio, o aviso desse aparelho pode se perder: a regra é "no máximo uma vez", não "sempre uma vez".
O payload cifrado tem `t` (título ou texto oculto), `b` (horário), `id`, `occ` (ocorrência de série, vazio em item), `ant` (antecedência do aviso) e `dia`.

Redefinir a senha (pelo administrador) ou trocá-la remove os aparelhos da conta.

## Sino de notificações (lembretes)

Funciona com ou sem push. Um item por usuário e ocorrência; dois avisos da mesma ocorrência ficam num item. Login e CSRF nas escritas. Leituras com 240 por minuto; escritas com 120 por minuto.

- `GET /notificacoes?limite=20&cursor=<cursor>` → `{items, proximo, nao_lidas}`. `limite` de 1 a 50, ordenado por (fire_at, id), mais recente primeiro. `proximo` é o cursor composto (texto opaco) da página seguinte; devolva como veio. Item: `{id, activity_id, occurrence_date, day, start_time, title, color, serie, fire_at, minutes_ago, read}`. O retrato (título, dia, horário, cor) é do momento do aviso.
- `GET /notificacoes/contagem` → `{nao_lidas}`.
- `PUT /notificacoes/{id}/lida` → `204`.
- `POST /notificacoes/lida-por-ocorrencia` `{activity_id, occurrence_date}` → `204` (tocar no aviso do celular).
- `POST /notificacoes/marcar-todas-lidas` → `204`.
- `DELETE /notificacoes/{id}` → `204`. `DELETE /notificacoes` → `204` (limpar).

Limites: 200 itens por usuário (saem os mais antigos) e 30 dias de retenção. Apagar a atividade apaga os itens. Servidor parado na hora do aviso: o item entra no sino com o horário do aviso, quando o servidor voltar.

`PUT /push/activities/{id}/reminders` aceita `timezone` (fuso IANA do navegador), gravado ao salvar o lembrete. `GET /push/config` traz `lembretes_enabled` (o campo "Lembrar" e o sino) e `enabled` (envio por push).

Comando de operação: `flask lembretes processar [--agora AAAA-MM-DDTHH:MM:SS+00:00]` roda uma volta do agendador (com o relógio informado, para testes).

## Saúde

- `GET /health` → `200 {"status": "ok"}`, ou `503` se o banco falhar.
