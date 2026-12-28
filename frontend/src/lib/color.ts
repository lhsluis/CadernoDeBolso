// Utilidades de cor para as tarefas: hex, HSV, luminância WCAG e cor de texto legível.

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export interface Hsv {
  /** Matiz em graus, 0 a 360. */
  h: number;
  /** Saturação, 0 a 1. */
  s: number;
  /** Valor (brilho), 0 a 1. */
  v: number;
}

// Cores do caderno usadas como candidatas a texto sobre fundo colorido.
const TINTA = '#3f4a5a';
const PAPEL_CLARO = '#fffdf7';
const PRETO = '#000000';
const BRANCO = '#ffffff';
const MIN_CONTRASTE = 4.5;

/** Normaliza para #rrggbb em minúsculas. Aceita com ou sem "#" e a forma curta (#abc). Devolve null se inválido. */
export function normalizeHex(input: string): string | null {
  const raw = input.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(raw)) {
    return `#${raw
      .split('')
      .map((c) => c + c)
      .join('')
      .toLowerCase()}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(raw)) return `#${raw.toLowerCase()}`;
  return null;
}

export function hexToRgb(hex: string): Rgb {
  const normalized = normalizeHex(hex);
  if (normalized === null) throw new Error(`Cor inválida: ${hex}`);
  const n = parseInt(normalized.slice(1), 16);
  return { r: (n >> 16) & 0xff, g: (n >> 8) & 0xff, b: n & 0xff };
}

export function rgbToHex({ r, g, b }: Rgb): string {
  const toHex = (value: number): string => Math.round(Math.min(255, Math.max(0, value))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function hexToHsv(hex: string): Hsv {
  const { r, g, b } = hexToRgb(hex);
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;

  let h = 0;
  if (delta !== 0) {
    if (max === rn) h = 60 * (((gn - bn) / delta) % 6);
    else if (max === gn) h = 60 * ((bn - rn) / delta + 2);
    else h = 60 * ((rn - gn) / delta + 4);
  }
  if (h < 0) h += 360;

  const s = max === 0 ? 0 : delta / max;
  return { h, s, v: max };
}

export function hsvToHex({ h, s, v }: Hsv): string {
  const clampedS = Math.min(1, Math.max(0, s));
  const clampedV = Math.min(1, Math.max(0, v));
  const hue = ((h % 360) + 360) % 360;
  const c = clampedV * clampedS;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = clampedV - c;

  let rgb: [number, number, number];
  if (hue < 60) rgb = [c, x, 0];
  else if (hue < 120) rgb = [x, c, 0];
  else if (hue < 180) rgb = [0, c, x];
  else if (hue < 240) rgb = [0, x, c];
  else if (hue < 300) rgb = [x, 0, c];
  else rgb = [c, 0, x];

  return rgbToHex({
    r: (rgb[0] + m) * 255,
    g: (rgb[1] + m) * 255,
    b: (rgb[2] + m) * 255,
  });
}

/** Luminância relativa (WCAG 2.x), de 0 (preto) a 1 (branco). */
export function luminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const [lr, lg, lb] = [r, g, b].map((channel) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
}

/** Razão de contraste WCAG entre duas cores, de 1 a 21. */
export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  const [light, dark] = la >= lb ? [la, lb] : [lb, la];
  return (light + 0.05) / (dark + 0.05);
}

/**
 * Cor de texto legível sobre o fundo `hex`. Escolhe entre a tinta e o papel claro a de maior contraste;
 * se nenhuma chegar a 4.5:1, usa preto ou branco puro (o que tiver mais contraste).
 */
export function textColorFor(hex: string): string {
  const background = normalizeHex(hex);
  if (background === null) throw new Error(`Cor inválida: ${hex}`);

  const tinta = contrastRatio(TINTA, background);
  const papel = contrastRatio(PAPEL_CLARO, background);
  const melhor = tinta >= papel ? TINTA : PAPEL_CLARO;
  if (Math.max(tinta, papel) >= MIN_CONTRASTE) return melhor;

  return contrastRatio(PRETO, background) >= contrastRatio(BRANCO, background) ? PRETO : BRANCO;
}
