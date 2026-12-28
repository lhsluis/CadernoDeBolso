// Doze pastéis prontos do caderno. Os seis primeiros são os tokens de --salvia até --manteiga.

export interface CorPronta {
  nome: string;
  hex: string;
}

export const CORES_PRONTAS: readonly CorPronta[] = [
  { nome: 'Sálvia', hex: '#a9c5a0' },
  { nome: 'Céu', hex: '#b5d3e0' },
  { nome: 'Pêssego', hex: '#f3c6a8' },
  { nome: 'Rosa-chá', hex: '#e9b7be' },
  { nome: 'Lavanda', hex: '#c9bfe0' },
  { nome: 'Manteiga', hex: '#f2de9b' },
  { nome: 'Menta', hex: '#bfe3d0' },
  { nome: 'Areia', hex: '#e8d5b5' },
  { nome: 'Azul-bebê', hex: '#c5d8f0' },
  { nome: 'Coral-suave', hex: '#f4b6ad' },
  { nome: 'Ameixa', hex: '#d8b4d8' },
  { nome: 'Limão', hex: '#e4eda0' },
];
