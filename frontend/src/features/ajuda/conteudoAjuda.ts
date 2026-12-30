// Conteúdo da página de Ajuda. Só dados: a tela fica em AjudaPage.tsx.
// Regras: cada rótulo em `rotulos` tem de existir no código do app (ajuda.test.ts confere); cada `ver.rota`
// tem de ser rota real; ids de seções, blocos e guias são únicos (viram âncoras). Escreva o que se VÊ na tela.

export type RotaAjuda = '/' | '/perfil' | '/convites' | '/notas';

export interface AcaoAjuda {
  rotulo: string;
  rota: RotaAjuda;
}

export interface Guia {
  id: string;
  /** Pergunta na voz de quem usa, como aparece no resumo que abre o guia. */
  pergunta: string;
  passos: string[];
  /** Rótulos de botões, campos e títulos que os passos citam. Conferidos contra o código-fonte. */
  rotulos: string[];
  ver?: AcaoAjuda;
  soAdmin?: boolean;
}

export interface Bloco {
  id: string;
  titulo: string;
  guias: Guia[];
}

export interface Item {
  titulo: string;
  texto: string;
  /** Só para quem é administrador. */
  soAdmin?: boolean;
  /** Rótulos citados, conferidos no código. */
  rotulos?: string[];
}

export interface Secao {
  id: string;
  /** Nome curto para a aba do índice. */
  abas: string;
  titulo: string;
  intro: string;
  passos?: string[];
  blocos?: Bloco[];
  itens?: Item[];
  rotulos?: string[];
}

export const SECOES: readonly Secao[] = [
  {
    id: 'comece-aqui',
    abas: 'Comece aqui',
    titulo: 'Comece aqui',
    intro: 'Em cinco passos você tem a cidade, a primeira atividade e o primeiro post-it.',
    passos: [
      'Abra Perfil pelo menu Conta. Em "Minha cidade", digite o nome da sua cidade e escolha na lista. Sem cidade, a previsão do tempo não aparece.',
      'Volte ao caderno e toque no + rosa, ao lado de "Hoje". Escreva o Título, escolha a Data e toque em "Guardar".',
      'Toque em "+ post-it", na coluna de post-its, escolha uma cor e toque em "Guardar".',
      'Toque em "Hoje" para voltar ao dia de hoje.',
      'Toque na caixinha ao lado de uma atividade para marcá-la como feita.',
    ],
    rotulos: ['Minha cidade', 'Nova tarefa', 'Guardar', '+ post-it', 'Hoje', 'Perfil'],
  },
  {
    id: 'como-fazer',
    abas: 'Como fazer',
    titulo: 'Como fazer',
    intro: 'Cada pergunta abre o passo a passo. Toque para abrir só o que precisa.',
    blocos: [
      {
        id: 'atividades',
        titulo: 'Atividades',
        guias: [
          {
            id: 'criar-com-horario',
            pergunta: 'Quero criar uma atividade com horário',
            passos: [
              'Toque no + rosa, ao lado de "Hoje".',
              'Escreva o "Título" e escolha a "Data".',
              'Preencha "Hora de início" e, se quiser, "Hora de fim".',
              'Toque em "Guardar".',
            ],
            rotulos: ['Nova tarefa', 'Título', 'Data', 'Hora de início', 'Hora de fim', 'Guardar'],
          },
          {
            id: 'criar-sem-horario',
            pergunta: 'Quero criar uma atividade sem horário',
            passos: [
              'Toque no + rosa, ao lado de "Hoje".',
              'Escreva o "Título" e escolha a "Data". Deixe "Hora de início" em branco.',
              'Toque em "Guardar". Ela aparece na lista do dia, sem hora.',
            ],
            rotulos: ['Título', 'Data', 'Hora de início', 'Guardar'],
          },
          {
            id: 'cor',
            pergunta: 'Quero dar uma cor à atividade',
            passos: [
              'No formulário, toque numa cor em "Cores prontas".',
              'Para uma cor sua, toque em "Outra cor" e escolha o tom.',
              'Toque em "Guardar esta cor" para ela aparecer em "Minhas cores".',
            ],
            rotulos: ['Cores prontas', 'Outra cor', 'Guardar esta cor', 'Minhas cores', 'Cor'],
          },
          {
            id: 'categoria',
            pergunta: 'Quero agrupar por área da vida (categorias)',
            passos: [
              'Abra o menu "Conta" e toque em "Categorias".',
              'Toque em "Criar categoria", dê um nome e uma cor.',
              'Para mudar o nome, toque em "Renomear". Para apagar, toque em "Excluir".',
              'No formulário da atividade, escolha a categoria no campo "Categoria".',
            ],
            rotulos: ['Conta', 'Categorias', 'Criar categoria', 'Renomear', 'Excluir', 'Categoria'],
          },
          {
            id: 'observacao-concluir',
            pergunta: 'Quero ver a observação e marcar como feita',
            passos: [
              'Na lista do dia, a primeira linha da observação aparece embaixo do título.',
              'Toque no título para abrir o detalhe, com a "Observação" inteira.',
              'Para marcar como feita, toque na caixinha ao lado da atividade. Toque de novo para desfazer.',
            ],
            rotulos: ['Observação'],
          },
          {
            id: 'editar-excluir',
            pergunta: 'Quero editar ou excluir uma atividade',
            passos: [
              'Toque no título da atividade para abrir o detalhe.',
              'Toque em "Editar", mude o que precisar e toque em "Guardar".',
              'Para apagar, toque em "Excluir" e confirme.',
            ],
            rotulos: ['Editar', 'Excluir', 'Guardar'],
          },
          {
            id: 'repetir',
            pergunta: 'Quero repetir toda semana (ou todo dia, mês ou ano)',
            passos: [
              'No formulário, em "Repetição", escolha "Todo dia", "Toda semana", "Todo mês" ou "Todo ano".',
              'Em "A cada", escolha o intervalo (de 2 em 2 semanas, por exemplo).',
              'Em "Dias da semana", marque os dias. Sem nenhum marcado vale o dia da data.',
              'Em "Até (opcional)", escolha quando a série termina. Vazio, ela não termina.',
            ],
            rotulos: ['Repetição', 'Todo dia', 'Toda semana', 'Todo mês', 'Todo ano', 'A cada', 'Até (opcional)', 'Dias da semana (vazio = o dia da data)'],
          },
          {
            id: 'so-um-dia',
            pergunta: 'Quero mudar só um dia de uma série',
            passos: [
              'Abra a atividade repetida e toque em "Editar".',
              'Na pergunta "Editar repetição", escolha "Só esta" para mudar só aquele dia.',
              'Para mudar todos os dias, escolha "Toda a série".',
              'Para excluir, toque em "Excluir" e escolha "Só esta" ou "Toda a série" em "Excluir atividade".',
            ],
            rotulos: ['Editar', 'Editar repetição', 'Só esta', 'Toda a série', 'Excluir atividade'],
          },
          {
            id: 'mover',
            pergunta: 'Quero mover a atividade para outro dia',
            passos: [
              'Abra o detalhe da atividade.',
              'No campo "Mover para outro dia", escolha a nova data.',
              'Toque em "Mover".',
              'No computador, também dá para arrastar a atividade até o dia certo na visão Mês ou Semana. No celular, use o detalhe.',
            ],
            rotulos: ['Mover para outro dia', 'Mover', 'Mês', 'Semana'],
          },
          {
            id: 'sino-avisos',
            pergunta: 'Quero ver os avisos no sino',
            passos: [
              'O sino fica no topo do caderno, ao lado de Conta. Um número vermelho mostra quantos avisos ainda não foram lidos.',
              'Toque no sino para abrir o painel de Notificações. Os avisos aparecem agrupados por dia, do mais novo para o mais antigo.',
              'Toque num aviso para ir ao dia da atividade. Use "Marcar todas como lidas" para zerar o número, ou "Limpar" para tirar os avisos da lista.',
              'O sino funciona sem notificação no celular: o aviso aparece aqui quando a hora chega, com o caderno aberto ou depois que você voltar.',
            ],
            rotulos: ['Notificações', 'Marcar todas como lidas', 'Limpar'],
          },
          {
            id: 'quero-ser-lembrado',
            pergunta: 'Quero ser lembrado de uma atividade',
            passos: [
              'No formulário, em "Lembrar", escolha o primeiro aviso (e um segundo, se quiser; no máximo dois). Com horário: na hora, 10 minutos, 30 minutos, 1 hora ou 1 dia antes. Sem horário: no dia, às 8h, ou na véspera, às 20h. Funciona mesmo sem notificação no celular.',
              'O ícone de sino, no topo, reúne os avisos. O número mostra quantos ainda não foram lidos. Toque num aviso para ir ao dia da atividade. "Marcar todas como lidas" e "Limpar" ficam no mesmo painel.',
              'Para o aviso aparecer também no celular ou no computador, ative em Perfil, em "Lembretes neste aparelho". No iPhone, é preciso o caderno instalado na Tela de Início (iOS 16.4 ou mais novo).',
              'Numa atividade repetida, o aviso vale para cada ocorrência. Concluir ou cancelar uma ocorrência cancela o aviso dela.',
              'Para não ver o título na tela bloqueada, ligue "Ocultar o conteúdo na tela bloqueada" no Perfil. O aviso mostra só "Você tem um lembrete".',
            ],
            rotulos: [
              'Lembrar',
              'Primeiro aviso',
              'Segundo aviso',
              'Na hora',
              '10 minutos antes',
              '1 hora antes',
              '1 dia antes',
              'No dia, às 8h',
              'Na véspera, às 20h',
              'Notificações',
              'Marcar todas como lidas',
              'Limpar',
              'Lembretes neste aparelho',
              'Ocultar o conteúdo na tela bloqueada',
            ],
            ver: { rotulo: 'Abrir o Perfil', rota: '/perfil' },
          },
        ],
      },
      {
        id: 'post-its-e-tempo',
        titulo: 'Post-its e previsão',
        guias: [
          {
            id: 'post-it-dia',
            pergunta: 'Quero um post-it do dia',
            passos: [
              'Abra a visão Dia.',
              'Na coluna de post-its, toque em "+ post-it".',
              'Escreva o texto, escolha uma cor e toque em "Guardar".',
            ],
            rotulos: ['+ post-it', 'Post-its', 'Novo post-it', 'Cor', 'Guardar'],
          },
          {
            id: 'post-it-semana',
            pergunta: 'Quero planejar a semana com até três prioridades',
            passos: [
              'Abra a visão Semana.',
              'Toque em "+ post-it" e escreva até três prioridades da semana.',
              'Para apagar uma nota, abra-a e toque em "Excluir".',
            ],
            rotulos: ['+ post-it', 'Excluir', 'Editar post-it'],
          },
          {
            id: 'notas-do-dia',
            pergunta: 'Quero escrever uma nota no diário do dia',
            passos: [
              'Toque em "Nota" (o botão com lápis), ao lado de "+ post-it".',
              'Escreva o título e o texto. A nota vai para o dia selecionado, mesmo na visão Semana.',
              'Toque em "Salvar nota". Se der erro, o texto continua na folha: tente de novo.',
              'A nota aparece como link entre as atividades e os post-its. Toque nela para ler, editar ou excluir.',
              'Enquanto você escreve, o texto fica guardado neste aparelho como rascunho. Se a página fechar ou a conexão cair, abra "Nota" no mesmo dia de novo e o texto volta; sair da conta apaga o rascunho.',
            ],
            rotulos: ['Nota', 'Salvar nota', 'Título da nota', 'Excluir', 'Começar em branco'],
          },
          {
            id: 'notas-lista',
            pergunta: 'Quero ver todas as minhas notas de uma vez',
            passos: [
              'No menu Conta, toque em "Notas". No Perfil, há o link "Ver as notas".',
              'As notas aparecem em duas páginas (uma no celular). Use as setas para virar a página.',
              'Toque numa nota para ler. "Voltar às notas" volta à lista; "Ver o dia" leva ao caderno, nesse dia.',
            ],
            rotulos: ['Notas', 'Voltar às notas', 'Ver o dia'],
            ver: { rotulo: 'Abrir as Notas', rota: '/notas' },
          },
          {
            id: 'previsao',
            pergunta: 'Quero ver a previsão e as dicas',
            passos: [
              'O post-it "Previsão do tempo" mostra a previsão da sua cidade, com dados do Open-Meteo.com.',
              'Toque em "Outra dica" para trocar a dica útil ou a de "Para rir".',
              'Sem cidade, toque em "Ir ao perfil" e escolha a cidade.',
              'Se a previsão estiver velha, aparece "Previsão desatualizada".',
            ],
            rotulos: ['Previsão do tempo', 'Dica útil', 'Para rir', 'Outra dica', 'Ir ao perfil', 'Previsão desatualizada', 'Open-Meteo.com'],
            ver: { rotulo: 'Abrir o Perfil e a cidade', rota: '/perfil' },
          },
        ],
      },
      {
        id: 'encontrar-navegar',
        titulo: 'Encontrar e navegar',
        guias: [
          {
            id: 'buscar',
            pergunta: 'Quero encontrar uma atividade',
            passos: [
              'Toque em "Buscar" no cabeçalho. No celular, toque na lupa.',
              'Digite pelo menos 2 letras e toque em "Buscar".',
              'Toque no resultado: o caderno abre o dia e destaca a atividade.',
              'Para buscar de novo, toque no campo: a lista volta.',
            ],
            rotulos: ['Buscar', 'Buscar atividades', 'Resultados da busca'],
          },
          {
            id: 'visoes',
            pergunta: 'Quero trocar de visão, de mês ou de ano',
            passos: [
              'Na barra de visões, toque em "Ano", "Mês", "Semana" ou "Dia".',
              'No Ano, tocar num dia mostra o dia na página da direita e a visão continua sendo o Ano. Para abrir o mês inteiro, toque no nome do mês.',
              'Use as setas ‹ e › ao lado do título para ir ao mês ou ao dia anterior ou seguinte.',
              'Toque em "Hoje" para voltar à data de hoje, em qualquer visão.',
            ],
            rotulos: ['Ano', 'Mês', 'Semana', 'Dia', 'Hoje', 'Visões do planner'],
          },
          {
            id: 'adesivos',
            pergunta: 'Quero colar adesivos de emoji',
            passos: [
              'Na atividade, toque em "Escolher adesivo" e escolha um: ele fica colado na tarefa. Para trocar, toque em "Trocar adesivo"; para tirar, em "Tirar adesivo".',
              'Em uma ocorrência de série, "Usar o da série" volta ao adesivo da série.',
              'No post-it, toque em "+ adesivo": cabem até três. Arraste cada um, ou mova com as setas do teclado; o "×" tira o adesivo.',
              'Em "Buscar adesivo", digite o nome (sol, coração, festa). Veja os "Recentes" ou cole qualquer emoji no campo. No Ano, os adesivos não aparecem.',
            ],
            rotulos: ['Escolher adesivo', 'Trocar adesivo', 'Tirar adesivo', 'Usar o da série', '+ adesivo', 'Buscar adesivo', 'Recentes'],
          },
          {
            id: 'enfeitar-pagina',
            pergunta: 'Quero enfeitar a página',
            passos: [
              'No cabeçalho dos post-its, toque em "Adesivos" para ligar o modo. Depois toque em "Colar", escolha um emoji e ele cai num lugar livre da página que você vê, sem cobrir o texto. Vale no dia, na semana, no mês e no ano: cada página tem os seus, até 20.',
              'Só no modo os adesivos se movem: arraste com o dedo ou o mouse, ou use as setas do teclado. Dá para levar um adesivo da página da esquerda para a da direita, e de volta. Fora dele, os adesivos ficam atrás do texto e não atrapalham toques nem a rolagem.',
              'Com um adesivo selecionado, troque o tamanho (P, M, G), gire com ↺ e ↻, toque em "Trazer para frente" ou em "Remover". "Desfazer" volta a última ação.',
              'Para sair do modo, toque em "Pronto" ou aperte Esc. Com o teclado, Tab passa de um adesivo a outro e Delete remove o selecionado.',
              'Sem internet dá para ver os adesivos, mas não colar nem mover até a conexão voltar.',
            ],
            rotulos: ['Adesivos', 'Colar', 'Trazer para frente', 'Remover', 'Desfazer', 'Pronto'],
          },
        ],
      },
      {
        id: 'feriados-e-impressao',
        titulo: 'Feriados e impressão',
        guias: [
          {
            id: 'ver-feriados',
            pergunta: 'Quero ver os feriados',
            passos: [
              'Os feriados nacionais e os pontos facultativos aparecem sozinhos em todas as visões: Ano, Mês, Semana e Dia.',
              'Na página da direita aparece um post-it verde com bandeirinhas para cada feriado: no Dia, no Mês e no Ano, o do dia selecionado; na Semana, um por dia com feriado, com a data. O post-it de feriado só se lê, não se edita e não conta no limite de post-its.',
              'Feriado e ponto facultativo se distinguem pelo rótulo do post-it e pela marca: no Mês (no computador) o nome curto aparece no dia; na Semana o nome aparece por extenso. No celular, o Mês mostra só o número do dia sublinhado.',
              'Os feriados estaduais seguem o estado da cidade escolhida no Perfil. Feriados municipais não estão incluídos.',
              'Para esconder ou mostrar, abra o menu "Conta" e toque em "Feriados: ligados" ou "Feriados: desligados". A escolha vale só neste aparelho.',
            ],
            rotulos: ['Conta', 'Feriados', 'Perfil', 'Ano', 'Mês', 'Semana', 'Dia'],
            ver: { rotulo: 'Abrir o Perfil', rota: '/perfil' },
          },
          {
            id: 'imprimir-pdf',
            pergunta: 'Quero imprimir ou salvar em PDF',
            passos: [
              'Abra o menu "Conta" e toque em "Imprimir".',
              'Escolha o tipo: Mês ou Semana (A4 paisagem), Dia (A4 retrato) ou Ano (A4 paisagem, doze meses).',
              'Escolha o período pela data e marque o que quer: com ou sem observações, com ou sem post-its, ou em branco para preencher à mão.',
              'Toque em "Imprimir ou salvar em PDF". Na janela do navegador, escolha "Salvar como PDF" para guardar o arquivo, ou uma impressora para papel.',
              'Se o navegador não puser a orientação certa, confira em "Layout". Sem internet, a impressão usa os dados já guardados neste aparelho.',
            ],
            rotulos: ['Conta', 'Imprimir', 'Imprimir ou salvar em PDF', 'Salvar como PDF', 'Com observações', 'Com post-its', 'Em branco para preencher à mão'],
          },
        ],
      },
    ],
  },
  {
    id: 'tire-proveito',
    abas: 'Tire o proveito',
    titulo: 'Tire o melhor proveito',
    intro: 'Hábitos simples que fazem o caderno trabalhar por você.',
    itens: [
      { titulo: 'Planeje a semana no domingo', texto: 'Dez minutos na visão Semana: marque o fixo e o que você quer fazer.' },
      { titulo: 'Uma cor por área da vida', texto: 'Trabalho, casa, saúde e estudo com cores diferentes. O mês fica legível de relance.' },
      { titulo: 'Até três prioridades por semana', texto: 'Um post-it da semana com no máximo três prioridades.' },
      { titulo: 'Repita o que é rotina', texto: 'Academia, contas e regas viram série repetida: você cadastra uma vez só.' },
      { titulo: 'Revise o mês na visão Ano', texto: 'No fim do mês, veja o ano inteiro: as cores mostram onde o tempo foi.' },
      { titulo: 'Confira a previsão antes de dormir', texto: 'Casaco, guarda-chuva e garrafa de água já ficam decididos.' },
      { titulo: 'A paisagem muda', texto: 'A paisagem do caderno muda com a estação e a cada vez que você entra.' },
      { titulo: 'Marque na hora', texto: 'Toque na caixinha quando terminar. Dez segundos agora evitam atraso depois.' },
    ],
  },
  {
    id: 'celular',
    abas: 'No celular',
    titulo: 'No celular e no computador',
    intro: 'Instale o caderno como app para abri-lo pela tela inicial.',
    itens: [
      { titulo: 'Android (Chrome)', texto: 'Toque no menu do Chrome e escolha "Instalar app" ou "Adicionar à tela inicial", conforme o Chrome mostrar.' },
      { titulo: 'iPhone (Safari)', texto: 'Toque em Compartilhar e depois em "Adicionar à Tela de Início".', rotulos: ['Adicionar à Tela de Início'] },
      { titulo: 'Computador (Chrome ou Edge)', texto: 'Abra o menu Conta e toque em "Instalar no aparelho", se essa opção aparecer.', rotulos: ['Instalar no aparelho'] },
      { titulo: 'Sem internet: o que funciona', texto: 'Você vê o que já abriu neste aparelho, com conexão: atividades, post-its, categorias e a previsão guardada. Não é preciso instalar; basta ter aberto o caderno antes, com o mesmo usuário.' },
      { titulo: 'Sem internet: o que não funciona', texto: 'Gravar não funciona sem conexão: criar, editar, marcar, excluir e buscar precisam da internet.' },
      { titulo: 'Digital e rosto pedem https', texto: 'Se o endereço começa com http:// e um número, estas opções não aparecem. Use o endereço https:// do caderno.' },
    ],
    rotulos: ['Instalar no aparelho', 'Conta'],
  },
  {
    id: 'conta-seguranca',
    abas: 'Conta e segurança',
    titulo: 'Conta e segurança',
    intro: 'Tudo que protege a sua conta fica no Perfil.',
    blocos: [
      {
        id: 'senha-e-entrada',
        titulo: 'Senha e entrada',
        guias: [
          {
            id: 'trocar-senha',
            pergunta: 'Quero trocar a senha',
            passos: [
              'Abra o Perfil pelo menu Conta.',
              'Na seção "Trocar senha", preencha a senha atual e a nova.',
              'Toque no botão "Trocar senha" dessa seção.',
            ],
            rotulos: ['Perfil', 'Trocar senha'],
            ver: { rotulo: 'Abrir o Perfil', rota: '/perfil' },
          },
          {
            id: 'digital-passkey',
            pergunta: 'Quero entrar com digital ou rosto',
            passos: [
              'No Perfil, em "Digital ou rosto (passkeys)", toque em "Cadastrar" e digite sua senha.',
              'Na tela de entrada, toque em "Entrar com digital ou rosto".',
              'Para tirar um aparelho, toque em "Remover passkey" e digite sua senha.',
            ],
            rotulos: ['Digital ou rosto (passkeys)', 'Cadastrar', 'Remover passkey', 'Entrar com digital ou rosto'],
            ver: { rotulo: 'Abrir o Perfil', rota: '/perfil' },
          },
        ],
      },
      {
        id: 'protecao',
        titulo: 'Proteção',
        guias: [
          {
            id: 'duas-etapas',
            pergunta: 'Quero ativar a verificação em duas etapas',
            passos: [
              'No Perfil, em "Segurança da conta", toque em "Ativar" na "Verificação em duas etapas".',
              'Guarde os códigos de recuperação: toque em "Copiar códigos" ou "Baixar arquivo".',
              'Marque "Guardei estes códigos em um lugar seguro" e toque em "Concluir".',
              'Para trocar os códigos, toque em "Gerar novos códigos de recuperação". Os antigos deixam de funcionar.',
            ],
            rotulos: ['Segurança da conta', 'Verificação em duas etapas', 'Ativar', 'Copiar códigos', 'Baixar arquivo', 'Guardei estes códigos em um lugar seguro', 'Concluir', 'Gerar novos códigos de recuperação', 'Desativar'],
            ver: { rotulo: 'Abrir a segurança', rota: '/perfil' },
          },
          {
            id: 'convites',
            pergunta: 'Quero convidar alguém',
            soAdmin: true,
            passos: [
              'Abra "Convites" pelo menu Conta.',
              'Toque em "Gerar convite" e escolha "1 dia" ou "7 dias" de validade.',
              'Copie o convite e envie para a pessoa.',
              'Para cancelar um convite, toque em "Revogar".',
            ],
            rotulos: ['Convites', 'Gerar convite', 'Revogar', 'Seus convites'],
            ver: { rotulo: 'Abrir Convites', rota: '/convites' },
          },
          {
            id: 'redefinir-senha-usuario',
            pergunta: 'Quero ajudar alguém que esqueceu a senha',
            soAdmin: true,
            passos: [
              'Abra "Convites" pelo menu Conta e vá até "Redefinir senha de um usuário".',
              'Digite o e-mail da pessoa, toque em "Gerar link" e confirme com a sua senha.',
              'Toque em "Copiar link" e envie o link só para essa pessoa, por um meio seguro. Ele vale 24 horas e serve uma vez.',
              'Quem abrir o link escolhe uma senha nova. Os aparelhos dela saem da conta, e a verificação em duas etapas continua ligada.',
              'Enquanto a pessoa não usar o link, a senha atual continua valendo e nada muda na conta.',
            ],
            rotulos: ['Convites', 'Redefinir senha de um usuário', 'Gerar link', 'Copiar link', 'Concluir'],
            ver: { rotulo: 'Abrir Convites', rota: '/convites' },
          },
          {
            id: 'sair',
            pergunta: 'Quero sair do caderno',
            passos: ['No menu Conta, toque em "Sair".', 'Ou abra o Perfil e toque em "Sair do caderno".'],
            rotulos: ['Sair', 'Sair do caderno', 'Conta'],
          },
        ],
      },
    ],
  },
  {
    id: 'duvidas',
    abas: 'Dúvidas',
    titulo: 'Dúvidas comuns',
    intro: 'As perguntas que mais aparecem.',
    itens: [
      {
        titulo: 'Perdi o celular, mas tenho um código de recuperação',
        texto: 'Na tela de entrada, depois da senha, toque em "Usar código de recuperação" e digite um dos códigos. Cada código vale uma vez. Depois, no Perfil, gere novos códigos e ative o app de novo.',
        rotulos: ['Usar código de recuperação', 'Gerar novos códigos de recuperação'],
      },
      {
        titulo: 'Perdi o celular e os códigos de recuperação',
        texto: 'O app não resolve isso sozinho. Quem administra o servidor desativa a verificação em duas etapas pelo terminal, com o seu e-mail. Depois você entra com a senha e ativa de novo no Perfil.',
      },
      {
        titulo: 'Esqueci a senha',
        texto: 'Na tela de entrada, toque em "Esqueceu a senha?" e fale com quem administra o caderno. Essa pessoa pode enviar um link de redefinição. O link vale por 24 horas e serve uma vez: ao abri-lo, você escolhe uma senha nova. Os aparelhos conectados saem, e a verificação em duas etapas continua ligada. Se ainda lembra a senha, troque-a no Perfil.',
      },
      {
        titulo: 'Esqueci a senha (para quem administra)',
        texto: 'Use a tela Convites: em "Redefinir senha de um usuário", gere um link para a pessoa e envie por um meio seguro. Ele vale 24 horas e serve uma vez. Só se você mesmo esqueceu a sua senha de administrador e não consegue entrar, use o terminal do servidor: flask user reset-password <e-mail>. Esse comando gera uma senha temporária, válida por 24 horas, que a pessoa troca ao entrar.',
        rotulos: ['Convites', 'Redefinir senha de um usuário', 'Gerar link'],
        soAdmin: true,
      },
      {
        titulo: 'A previsão do tempo não aparece',
        texto: 'Quase sempre falta a cidade. Abra o Perfil e escolha a cidade em "Minha cidade". Para mudar, use "Trocar cidade".',
        rotulos: ['Minha cidade', 'Trocar cidade'],
      },
      {
        titulo: 'Por que não consigo salvar sem internet?',
        texto: 'O caderno é guardado no servidor. Sem conexão, o app mostra só o que já leu e não grava. Quando a conexão voltar, toque em "Guardar" de novo.',
        rotulos: ['Guardar'],
      },
      {
        titulo: 'O emoji muda de aparência entre aparelhos',
        texto: 'Cada sistema tem o seu desenho de emoji. O mesmo adesivo pode parecer diferente no Android, no iPhone e no computador. É normal.',
      },
    ],
  },
];

/** Blocos, guias e itens visíveis para quem usa (só os de administrador dependem de quem entrou). */
export function secoesVisiveis(admin: boolean): Secao[] {
  return SECOES.map((secao) => ({
    ...secao,
    blocos: secao.blocos?.map((bloco) => ({
      ...bloco,
      guias: bloco.guias
        .filter((guia) => (guia.soAdmin ? admin : true)),
    })),
    itens: secao.itens?.filter((item) => (item.soAdmin ? admin : true)),
  }));
}

/** Tira acento e caixa, para a busca achar "horário" digitando "horario". */
export function normalizarBusca(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}
