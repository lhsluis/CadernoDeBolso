// Coleção de dicas do post-it do tempo. Só dados: a regra que escolhe condição e dica fica em clima.ts.
// Cada condição tem dicas úteis e dicas bem-humoradas (campo `tipo`). Textos com até 90 caracteres.
// Tom: humor leve e brasileiro. Sem piada com tragédia, corpo, gênero, religião ou política,
// e sem conselho médico além do senso comum (água, protetor, sombra, agasalho).

export type CondicaoClima =
  | 'trovoada'
  | 'calorExtremo'
  | 'umidadeMuitoBaixa'
  | 'ventoForte'
  | 'uvMuitoAlto'
  | 'geada'
  | 'chuvaForte'
  | 'chuvaProvavel'
  | 'frioIntenso'
  | 'calor'
  | 'abafado'
  | 'frio'
  | 'uvAlto'
  | 'garoa'
  | 'neblina'
  | 'amplitude'
  | 'porDoSol'
  | 'ameno'
  | 'geral';

export type TipoDica = 'util' | 'humor';

export interface Dica {
  id: string;
  condicao: CondicaoClima;
  tipo: TipoDica;
  texto: string;
}

export const DICAS: readonly Dica[] = [
  // Trovoada
  { id: 'trovoada-u1', condicao: 'trovoada', tipo: 'util', texto: 'Trovoada prevista: fique em lugar fechado e longe de árvores isoladas.' },
  { id: 'trovoada-u2', condicao: 'trovoada', tipo: 'util', texto: 'Trovoada: desligue da tomada os aparelhos que não precisa usar agora.' },
  { id: 'trovoada-h1', condicao: 'trovoada', tipo: 'humor', texto: 'O céu marcou show de trovões. Ingresso grátis, mas assista de dentro de casa.' },
  { id: 'trovoada-h2', condicao: 'trovoada', tipo: 'humor', texto: 'O cachorro já se escondeu debaixo da mesa. Faça companhia a ele.' },

  // Calor extremo (35 °C ou mais)
  { id: 'calorExtremo-u1', condicao: 'calorExtremo', tipo: 'util', texto: 'Calor extremo: beba água mesmo sem sede e evite o sol forte entre 10h e 16h.' },
  { id: 'calorExtremo-u2', condicao: 'calorExtremo', tipo: 'util', texto: 'Calor forte: roupa leve e clara, cortinas fechadas no sol e busque sombra.' },
  { id: 'calorExtremo-h1', condicao: 'calorExtremo', tipo: 'humor', texto: 'Está tão quente que o asfalto pediu licença para descansar. Vá devagar.' },
  { id: 'calorExtremo-h2', condicao: 'calorExtremo', tipo: 'humor', texto: 'Calorão: o sorvete já desistiu de derreter porque não tem mais graça.' },

  // Umidade abaixo de 30 % (atenção; abaixo de 20 % é alerta)
  { id: 'umidadeMuitoBaixa-u1', condicao: 'umidadeMuitoBaixa', tipo: 'util', texto: 'Umidade baixa: água por perto e hidratante na bolsa.' },
  { id: 'umidadeMuitoBaixa-u2', condicao: 'umidadeMuitoBaixa', tipo: 'util', texto: 'Ar muito seco: beba água em intervalos e faça pausas do ar-condicionado.' },
  { id: 'umidadeMuitoBaixa-h1', condicao: 'umidadeMuitoBaixa', tipo: 'humor', texto: 'Ar tão seco que o cabelo estalou ao acordar. Aproveite e passe creme.' },
  { id: 'umidadeMuitoBaixa-h2', condicao: 'umidadeMuitoBaixa', tipo: 'humor', texto: 'Pele sequinha e cabelo com vontade própria. Hidratante virou item de bolsa.' },

  // Vento forte (rajada de 50 km/h ou mais)
  { id: 'ventoForte-u1', condicao: 'ventoForte', tipo: 'util', texto: 'Rajadas fortes: prenda vasos, toldos e objetos soltos na varanda.' },
  { id: 'ventoForte-u2', condicao: 'ventoForte', tipo: 'util', texto: 'Vento forte: cuidado com galhos e placas e dirija com atenção nas pontes.' },
  { id: 'ventoForte-h1', condicao: 'ventoForte', tipo: 'humor', texto: 'O vento levou a sombrinha, o chapéu e um pouco da sua paciência. Segure o resto.' },
  { id: 'ventoForte-h2', condicao: 'ventoForte', tipo: 'humor', texto: 'Hoje o cabelo vai ter opinião própria. Leve elástico e aceite o destino.' },

  // UV muito alto (8 a 10, e também 11 ou mais, que é extremo)
  { id: 'uvMuitoAlto-u1', condicao: 'uvMuitoAlto', tipo: 'util', texto: 'UV muito alto: protetor FPS 30 ou mais, chapéu, óculos e sombra no meio do dia.' },
  { id: 'uvMuitoAlto-u2', condicao: 'uvMuitoAlto', tipo: 'util', texto: 'Sol de pico: reaplique o protetor a cada 2 horas e depois de se molhar.' },
  { id: 'uvMuitoAlto-h1', condicao: 'uvMuitoAlto', tipo: 'humor', texto: 'O sol hoje está em modo turbo. Protetor na bolsa, por favor.' },
  { id: 'uvMuitoAlto-h2', condicao: 'uvMuitoAlto', tipo: 'humor', texto: 'Protetor solar não é coisa de praia: o sol também pega o ponto de ônibus.' },

  // Geada possível (mínima de 3 °C ou menos)
  { id: 'geada-u1', condicao: 'geada', tipo: 'util', texto: 'Geada possível: proteja plantas sensíveis e cuidado com piso molhado de manhã.' },
  { id: 'geada-u2', condicao: 'geada', tipo: 'util', texto: 'Madrugada gelada: aqueça o carro com calma e calce sapato antiderrapante.' },
  { id: 'geada-h1', condicao: 'geada', tipo: 'humor', texto: 'A grama amanheceu com gelo nas pontas. Ela também queria ficar na cama.' },
  { id: 'geada-h2', condicao: 'geada', tipo: 'humor', texto: 'Friozinho de geada: o café da manhã passa a ser obrigatoriamente quentinho.' },

  // Chuva forte por volume (10 mm ou mais no dia)
  { id: 'chuvaForte-u1', condicao: 'chuvaForte', tipo: 'util', texto: 'Chuva de muito volume: evite atalhos alagados e fique longe de bueiros.' },
  { id: 'chuvaForte-u2', condicao: 'chuvaForte', tipo: 'util', texto: 'Volume alto de chuva: capa de chuva e celular em saco plástico na rua.' },
  { id: 'chuvaForte-h1', condicao: 'chuvaForte', tipo: 'humor', texto: 'Chuva de balde: o guarda-chuva desistiu e você também. Pelo menos o café é quente.' },
  { id: 'chuvaForte-h2', condicao: 'chuvaForte', tipo: 'humor', texto: 'Hoje o tênis branco vira cinza. Escolha o mais velho para essa missão.' },

  // Chuva provável (50 % ou mais)
  { id: 'chuvaProvavel-u1', condicao: 'chuvaProvavel', tipo: 'util', texto: 'Chuva provável: leve guarda-chuva ou capa. Dobrado na bolsa também conta.' },
  { id: 'chuvaProvavel-u2', condicao: 'chuvaProvavel', tipo: 'util', texto: 'Chance alta de chuva: deixe as entregas e a roupa de fora para depois.' },
  { id: 'chuvaProvavel-h1', condicao: 'chuvaProvavel', tipo: 'humor', texto: 'Leve o guarda-chuva. Se não levar, chove só por implicância.' },
  { id: 'chuvaProvavel-h2', condicao: 'chuvaProvavel', tipo: 'humor', texto: 'Chance de chuva alta. O varal fica para amanhã, combinado?' },

  // Frio intenso (5 °C ou menos na mínima)
  { id: 'frioIntenso-u1', condicao: 'frioIntenso', tipo: 'util', texto: 'Frio intenso: camadas de roupa, gorro, meia grossa e algo quente para beber.' },
  { id: 'frioIntenso-u2', condicao: 'frioIntenso', tipo: 'util', texto: 'Madrugada muito fria: cobertor extra e, se usar aquecedor, ambiente ventilado.' },
  { id: 'frioIntenso-h1', condicao: 'frioIntenso', tipo: 'humor', texto: 'O casaco que estava no fundo do armário acaba de ser promovido.' },
  { id: 'frioIntenso-h2', condicao: 'frioIntenso', tipo: 'humor', texto: 'Tanto frio que o cobertor pediu outro cobertor. Sem julgamentos.' },

  // Calor (30 a 34,9 °C na máxima)
  { id: 'calor-u1', condicao: 'calor', tipo: 'util', texto: 'Dia quente: beba água ao longo do dia e prefira roupas leves e claras.' },
  { id: 'calor-u2', condicao: 'calor', tipo: 'util', texto: 'Calor: evite exercício no sol forte e leve uma garrafinha de água na bolsa.' },
  { id: 'calor-h1', condicao: 'calor', tipo: 'humor', texto: 'O ventilador virou seu melhor amigo, e ele não cobra nada por isso.' },
  { id: 'calor-h2', condicao: 'calor', tipo: 'humor', texto: 'Calor de respeito: a sombra da árvore virou o lugar mais disputado da cidade.' },

  // Abafado: umidade média de 70 % ou mais com máxima de 28 °C ou mais
  { id: 'abafado-u1', condicao: 'abafado', tipo: 'util', texto: 'Ar abafado: ventile a casa de manhã cedo e tome água com frequência.' },
  { id: 'abafado-u2', condicao: 'abafado', tipo: 'util', texto: 'Umidade alta com calor: roupa de algodão e esforço só fora das horas quentes.' },
  { id: 'abafado-h1', condicao: 'abafado', tipo: 'humor', texto: 'Abafado hoje. O cabelo já deu o veredito: ninguém precisa de chapinha.' },
  { id: 'abafado-h2', condicao: 'abafado', tipo: 'humor', texto: 'Ar pesado como cobertor de lã em dia de verão. O ventilador agradece.' },

  // Frio (mínima de 12 °C ou menos)
  { id: 'frio-u1', condicao: 'frio', tipo: 'util', texto: 'Madrugada fresca: leve um casaco para a rua e vista roupas em camadas.' },
  { id: 'frio-u2', condicao: 'frio', tipo: 'util', texto: 'Manhã fria: tome algo quente antes de sair e use blusa que dê para tirar.' },
  { id: 'frio-h1', condicao: 'frio', tipo: 'humor', texto: 'Leve um casaco. Se não levar, a manhã vai te lembrar disso na fila do ônibus.' },
  { id: 'frio-h2', condicao: 'frio', tipo: 'humor', texto: 'Frio de manhã, sol à tarde: casaco na mochila é sinal de sabedoria.' },

  // UV alto (6 a 7)
  { id: 'uvAlto-u1', condicao: 'uvAlto', tipo: 'util', texto: 'UV alto: protetor solar e chapéu se for ficar um bom tempo na rua.' },
  { id: 'uvAlto-u2', condicao: 'uvAlto', tipo: 'util', texto: 'Sol de UV alto: procure sombra entre 10h e 16h e use óculos com proteção.' },
  { id: 'uvAlto-h1', condicao: 'uvAlto', tipo: 'humor', texto: 'O sol está de olho em você e anda sem cerimônia. Protetor solar na mão, por favor.' },
  { id: 'uvAlto-h2', condicao: 'uvAlto', tipo: 'humor', texto: 'Protetor também serve no ponto de ônibus, na fila do pão e na padaria.' },

  // Garoa (chuva fraca e fina)
  { id: 'garoa-u1', condicao: 'garoa', tipo: 'util', texto: 'Garoa: capa ou guarda-chuva e calçado que não escorrega.' },
  { id: 'garoa-u2', condicao: 'garoa', tipo: 'util', texto: 'Chuva fina molha sem avisar: leve lenço e roupa que seca rápido.' },
  { id: 'garoa-h1', condicao: 'garoa', tipo: 'humor', texto: 'Garoa é a chuva que não se decide. Seu cabelo também não.' },
  { id: 'garoa-h2', condicao: 'garoa', tipo: 'humor', texto: 'A garoa finge que não está chovendo. Leve o guarda-chuva mesmo assim.' },

  // Neblina (45 e 48)
  { id: 'neblina-u1', condicao: 'neblina', tipo: 'util', texto: 'Neblina: acenda o farol baixo ao dirigir e reduza a velocidade.' },
  { id: 'neblina-u2', condicao: 'neblina', tipo: 'util', texto: 'Pouca visibilidade: atravesse com atenção, usando a faixa de pedestre.' },
  { id: 'neblina-h1', condicao: 'neblina', tipo: 'humor', texto: 'A neblina escondeu a cidade. Boa desculpa para chegar atrasado, mas não recomendo.' },
  { id: 'neblina-h2', condicao: 'neblina', tipo: 'humor', texto: 'Neblina de manhã: o sol ainda está no banho e a rua também.' },

  // Amplitude grande no dia (12 °C ou mais entre mínima e máxima)
  { id: 'amplitude-u1', condicao: 'amplitude', tipo: 'util', texto: 'Grande variação de temperatura: camadas que tiram e colocam com facilidade.' },
  { id: 'amplitude-u2', condicao: 'amplitude', tipo: 'util', texto: 'Casaco de manhã e camiseta à tarde, com o casaco guardado na bolsa.' },
  { id: 'amplitude-h1', condicao: 'amplitude', tipo: 'humor', texto: 'Casaco de manhã, camiseta à tarde. Vestir-se virou uma negociação diária.' },
  { id: 'amplitude-h2', condicao: 'amplitude', tipo: 'humor', texto: 'Manhã de geladeira, tarde de forno. Roupa em camadas e bolsa cheia de decisões.' },

  // Pôr do sol (com horário previsto e céu limpo ou pouco nublado)
  { id: 'porDoSol-u1', condicao: 'porDoSol', tipo: 'util', texto: 'Pôr do sol hoje: confira o horário e chegue uns 15 minutos antes do melhor momento.' },
  { id: 'porDoSol-u2', condicao: 'porDoSol', tipo: 'util', texto: 'Para ver o pôr do sol, leve uma camada extra: a brisa do fim do dia esfria.' },
  { id: 'porDoSol-h1', condicao: 'porDoSol', tipo: 'humor', texto: 'Pôr do sol marcado no céu. Pena que ele não aceita reagendamento.' },
  { id: 'porDoSol-h2', condicao: 'porDoSol', tipo: 'humor', texto: 'Cinco minutos olhando o pôr do sol valem mais que dez rolando a tela.' },

  // Dia ameno e bonito (máxima de 20 a 28 °C, pouca chuva, céu aberto)
  { id: 'ameno-u1', condicao: 'ameno', tipo: 'util', texto: 'Dia ameno: bom para caminhar, mas leve água por precaução.' },
  { id: 'ameno-u2', condicao: 'ameno', tipo: 'util', texto: 'Dia agradável: aproveite para arejar a casa e secar roupa ao sol.' },
  { id: 'ameno-h1', condicao: 'ameno', tipo: 'humor', texto: 'Dia perfeito para o varal. Ele seca antes de você achar os pregadores.' },
  { id: 'ameno-h2', condicao: 'ameno', tipo: 'humor', texto: 'Dia tão bom que o cachorro já escolheu o lugar do sol. Não atrapalhe.' },

  // Geral: quando nenhuma outra condição aparece
  { id: 'geral-u1', condicao: 'geral', tipo: 'util', texto: 'Tempo comum: confira a previsão antes de sair para não ser pego de surpresa.' },
  { id: 'geral-u2', condicao: 'geral', tipo: 'util', texto: 'Sem alerta hoje: leve a garrafinha de água e uma blusa na bolsa, por garantia.' },
  { id: 'geral-h1', condicao: 'geral', tipo: 'humor', texto: 'Dia comum, do jeito que deve ser. Sem drama, sem guarda-chuva, sem desculpa.' },
  { id: 'geral-h2', condicao: 'geral', tipo: 'humor', texto: 'Tempo tranquilo: o café da manhã continua sendo a parte mais importante do dia.' },
];
