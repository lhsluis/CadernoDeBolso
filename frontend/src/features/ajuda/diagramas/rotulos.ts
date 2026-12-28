// Rótulos que os desenhos da Ajuda mostram. Cada um tem de existir no código do app (ajuda.test.ts confere),
// assim o desenho nunca ensina um botão que não existe. Os desenhos importam daqui, não digitam à mão.
export const ROTULOS = {
  buscar: 'Buscar',
  hoje: 'Hoje',
  ano: 'Ano',
  mes: 'Mês',
  semana: 'Semana',
  dia: 'Dia',
  conta: 'Conta',
  perfil: 'Perfil',
  categorias: 'Categorias',
  sair: 'Sair',
  novaTarefa: 'Nova tarefa',
  postIt: '+ post-it',
  postIts: 'Post-its',
  maisAdesivo: '+ adesivo',
  outraDica: 'Outra dica',
  previsaoDoTempo: 'Previsão do tempo',
  soEsta: 'Só esta',
  todaASerie: 'Toda a série',
  mover: 'Mover',
  moverParaOutroDia: 'Mover para outro dia',
  titulo: 'Título',
  senha: 'Senha',
  entrar: 'Entrar',
  codigoDe6Digitos: 'Código de 6 dígitos',
  codigoDeRecuperacao: 'Código de recuperação',
  usarCodigoDeRecuperacao: 'Usar código de recuperação',
  adicionarNaTelaDeInicio: 'Adicionar à Tela de Início',
} as const;

/** Todos os rótulos desenhados, para o teste conferir contra o código do app. */
export const TODOS_OS_ROTULOS: readonly string[] = Object.values(ROTULOS);
