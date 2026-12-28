// Onde cada desenho aparece. Chaves são ids de seção e de guia (conteudoAjuda.ts); ajuda.test.ts confere
// que existem. Seção "celular" não entra aqui: tem composição própria (SecaoCelular).
import type { ComponentType } from 'react';
import { DiagramaAdesivos } from './DiagramaAdesivos';
import { DiagramaEnfeitar } from './DiagramaEnfeitar';
import { DiagramaEtapas } from './DiagramaEtapas';
import { DiagramaMover } from './DiagramaMover';
import { DiagramaPostIts } from './DiagramaPostIts';
import { DiagramaRepeticao } from './DiagramaRepeticao';
import { DiagramaVisoes } from './DiagramaVisoes';
import { ExemploBotoes } from './ExemploBotoes';
import { ExemploCartao } from './ExemploCartao';
import { ExemploPostItSemana } from './ExemploPostItSemana';
import { ExemploPostItTempo } from './ExemploPostItTempo';
import { MapaCaderno } from './MapaCaderno';

/** Desenho logo abaixo da introdução da seção (fica visível com a seção aberta). */
export const FIGURAS_DA_SECAO: Readonly<Record<string, ComponentType>> = {
  'comece-aqui': MapaCaderno,
};

/** Desenhos e exemplos dentro do guia que explicam (ficam recolhidos junto com o guia). */
export const FIGURAS_DO_GUIA: Readonly<Record<string, readonly ComponentType[]>> = {
  'criar-com-horario': [ExemploBotoes],
  'observacao-concluir': [ExemploCartao],
  'so-um-dia': [DiagramaRepeticao],
  mover: [DiagramaMover],
  visoes: [DiagramaVisoes],
  'post-it-dia': [DiagramaPostIts],
  'post-it-semana': [ExemploPostItSemana],
  previsao: [ExemploPostItTempo],
  'duas-etapas': [DiagramaEtapas],
  adesivos: [DiagramaAdesivos],
  'enfeitar-pagina': [DiagramaEnfeitar],
};
