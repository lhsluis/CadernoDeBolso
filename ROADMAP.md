# Roadmap: Caderno de Bolso

> Sempre que este arquivo mudar, atualize também `roadmap.html` (os dados ficam no bloco `<script type="application/json" id="dados">`). Os dois precisam ter os mesmos itens e os mesmos status.

Legenda: `[x]` feito · `[ ]` pendente · *(em andamento)* · *(bloqueado)*

Status em 2026-12-29:
- Fase 0 concluída: base do projeto, licença e start.ps1 para rodar no seu computador.
- Fase 1 concluída: entrada, cadastro com convite, perfil, convites do administrador, redefinição de senha pelo administrador e acesso pelos outros aparelhos da rede local. Testado de ponta a ponta com o servidor real, no computador e no celular.
- Fase 2 concluída: visual aprovado por você, componentes, cores, ilustrações, paisagens que mudam por estação e capa de caderno fechado na entrada. Telas conferidas em 375, 768, 1366 e 1920 px.
- Fase 3 concluída: atividades, categorias, mês, dia, detalhe, post-its, adesivos, previsão do tempo com dicas e aviso para testar, tudo ligado ao banco real.
- Fase 4 em andamento: semana, ano, repetição, arrastar, busca prontos; falta o seu teste nas telas reais.
- Fase 5 em andamento: app instalado e funcionando no celular (Galaxy S23) e no tablet (iPad 8), e entrada com a digital (passkey) testada no celular; falta testar a leitura offline em aparelho real.
- Fase 6 em andamento: publicado no GitHub e no ar no Synology real, com domínio e HTTPS; falta agendar o backup diário no NAS.
- Fase 7 concluída: lembretes por push, sino de notificações, feriados, adesivos soltos na página e impressão em PDF.
- "Depois da v1" segue planejado.
- Testes de hoje: 350 do servidor, 313 do site e 236 no navegador, todos passando.

## Decisões vigentes

- Banco: SQLite em modo WAL, num volume do NAS.
- Containers: 1 só. O Flask serve também o site, atrás do proxy HTTPS do DSM.
- Nome definitivo: Caderno de Bolso (2026-12-28).
- Convite: código XXXX-XXXX-XXXX de uso único; vale 7 dias pela tela e 30 minutos pela linha de comando.
- Sessão de 30 dias.
- Domínio: definido e em uso com HTTPS (2026-12-29). O endereço fica só no .env do servidor.

## Fase 0 · Fundação · concluída

- [x] Git iniciado no repositório
- [x] Arquivos de repositório: .gitignore, .gitattributes e .editorconfig
- [x] ROADMAP.md e roadmap.html, painel de evolução autocontido
- [x] README.md com o estado atual do projeto
- [x] Esqueleto do backend: Flask, SQLAlchemy, Alembic e Pydantic, com camadas routes, services e domain
- [x] Esqueleto do frontend: React, Vite e TypeScript, com CSS próprio
- [x] start.ps1 para rodar localmente (API 5010, site 5183)
- [x] Licença do projeto: MIT com Commons Clause

## Fase 1 · Acesso · concluída

- [x] Backend de convites e login: código de uso único consumido na mesma transação do cadastro; primeiro convite e primeiro admin pela linha de comando
- [x] Telas de entrada (login)
- [x] Tela de cadastro com convite
- [x] Tela de perfil do usuário
- [x] Tela de convites do admin: criar, listar e revogar
- [x] Redefinição de senha pelo administrador, com troca obrigatória no próximo acesso
- [x] Redefinição de senha por link de uso único, gerado na tela de Convites com o e-mail do usuário
- [x] Acesso por outros aparelhos da rede local, com chave de sessão própria de cada instalação
- [x] Teste de ponta a ponta com o backend real (computador e celular)
- [x] Testes de isolamento entre usuários (item de outro usuário responde 404)

## Fase 2 · Caderno · concluída

- [x] Papel, paleta pastel e variáveis de cor
- [x] Fontes Klee One e Zen Maru Gothic hospedadas no app, com acentos do português conferidos
- [x] Componentes: botões, cartões, campos e abas dos meses
- [x] Seletor de cor: cores prontas, código de cor livre e "minhas cores" salvas
- [x] Layout responsivo: caderno em tela cheia no computador e adaptado ao celular
- [x] Cabeçalho do caderno: botão "Hoje", data por extenso e número da semana
- [x] Ilustrações originais por estação (colinas, nuvens, folhas)
- [x] Paisagens novas: duas por estação, que mudam a cada login e uma vez por dia
- [x] Capa de caderno fechado na tela de entrada
- [x] Componentes de post-it e do post-it do tempo
- [x] Marca: favicons, ícones e logo a partir da arte do usuário
- [x] Acertos visuais finais: marcas da visão Ano, título repetido na Semana e cabeçalho no tablet
- [x] Telas conferidas em 375, 768, 1366 e 1920 px
- [x] Aprovação do visual pelo usuário

## Fase 3 · Planejar · concluída

- [x] Atividades salvas no servidor: criar, editar, concluir e excluir, com título, nota, data ou período, hora opcional, categoria, cor e concluída
- [x] Categorias salvas no servidor
- [x] Notas do dia e cores salvas no servidor
- [x] Post-its de semana salvos no servidor
- [x] Camada de dados do caderno no site, provada com o servidor real
- [x] Tela para criar, editar, concluir e excluir atividades, ligada ao banco real
- [x] Tela de categorias, ligada ao banco real
- [x] Visão de mês: grade; no celular, grade compacta com a lista do dia abaixo
- [x] Visão de dia de 24 horas: horários, tarefas sem hora e nota livre
- [x] Detalhe da atividade, com observação
- [x] Post-its de dia, de semana e do tempo na tela, com dados reais
- [x] Adesivos de emoji em atividades e post-its
- [x] Previsão do tempo: escolha da cidade no perfil, com umidade, UV, sensação térmica, vento e chuva
- [x] Dicas do tempo: 76 dicas, úteis e bem-humoradas, de acordo com a previsão
- [x] Aviso para você quando as telas reais estiverem prontas para testar

## Fase 4 · Visão completa · em andamento

- [x] Visão de semana: 7 colunas; no celular, lista por dia
- [x] Visão de ano: 12 minicalendários com pontos nas cores do dia
- [x] Repetição diária, semanal, mensal ou anual salva no servidor, com exceções por ocorrência
- [x] Repetição na tela: criar, editar e mudar só uma ocorrência
- [x] Arrastar atividade para outro dia, com alternativa por toque
- [x] Busca de atividades salva no servidor
- [x] Tela de busca de atividades
- [x] Busca que abre o dia da atividade e a centraliza na tela
- [x] Correção: na visão Ano, tocar num dia mostra o conteúdo dele na página da direita, como no Mês, em vez de abrir a visão Dia
- [ ] Teste do usuário nas telas reais *(em andamento)*

## Fase 5 · PWA e conta · em andamento

- [x] Instalação como app no computador (testada no Chrome, com simulação)
- [x] Leitura offline do que já foi aberto (apagada ao sair; salvar exige internet; testada no computador, com simulação)
- [x] Página de Ajuda com diagramas, no menu Conta
- [x] Verificação em duas etapas no servidor (código do aplicativo autenticador e códigos de recuperação)
- [x] Telas da verificação em duas etapas no perfil e no login
- [x] Chave de acesso (passkey) no servidor, com desafio de uso único
- [x] Telas da chave de acesso no perfil e no login, testadas com leitor simulado do Chrome
- [x] App instalado em aparelhos reais por HTTPS: celular (Galaxy S23) e tablet (iPad 8)
- [ ] Leitura offline testada em aparelho real
- [x] Chave de acesso (passkey) testada em aparelho real: entrada com a digital no Galaxy S23

## Fase 6 · Deploy · em andamento

- [x] Dockerfile e compose do Synology: 1 container, porta 8090 (testado em Docker no computador: imagem de 303 MB, cerca de 90 MB de memória)
- [x] Guia de deploy
- [x] Migrações do banco protegidas contra perda de dados, com testes
- [x] Backup diário com restauração testada, inclusive com o banco corrompido
- [x] README com imagens e licença
- [x] Instalação com Docker testada em cópia limpa
- [x] Publicação no GitHub
- [x] Testes automáticos do GitHub passando (testes e checagem de segredos)
- [x] Compose próprio para o Synology, sem limite de CPU
- [x] Gravações por HTTPS corrigidas: a origem do pedido é conferida pelo cabeçalho Origin
- [x] Definir o domínio
- [x] Deploy no Synology real, com HTTPS (testado no navegador, no celular e no tablet)
- [ ] Backup diário agendado no Synology real

## Fase 7 · Recursos novos · concluída

- [x] Lembretes por push (campo Lembrar, envio pelo navegador com VAPID, agendador único com trava no banco)
- [x] Sino de notificações dos lembretes (funciona sem push; contador, painel agrupado, marcar como lida, offline só leitura)
- [x] Feriados
- [x] Adesivos soltos na página
- [x] Adesivos arrastados entre a página esquerda e a direita
- [x] Caderno com o celular deitado (semana em sete colunas, cabeçalho compacto)
- [x] Impressão em PDF
- [x] Feriado como post-it na página direita e fita crepe em todos os post-its
- [x] Notas de diário por dia, com lista em páginas no menu Conta e no Perfil

## Depois da v1 · planejada

- [ ] Capa abrindo ao entrar
- [ ] Arrastar atividades por toque
- [ ] Caderno compartilhado
- [ ] Google Agenda
