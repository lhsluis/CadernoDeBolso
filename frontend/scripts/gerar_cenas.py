"""Gera as 8 cenas de paisagem do cabeçalho do Caderno de Bolso (2 por estação), em WebP, e a máscara da borda.

Dependências: numpy e Pillow (ex.: pip install numpy pillow). Sem gerador externo e sem imagem baixada.
Uso: python scripts/gerar_cenas.py [pasta_saida]   (padrão: public/assets/cenas)
Saída: <estacao>-<n>-v6.webp, 3120 x 240 (duas páginas de 1560 x 240; cada página mostra 780 x 120 em 2x),
com semente fixa (mesma entrada, mesmo arquivo), e borda-direita-v6.png, a máscara de dissolver da borda
direita de uma página sozinha (Ano, Mês, Dia e Semana no celular). A pasta de máscaras fica uma pasta acima.
"""

import math
import os
import random
import sys
from multiprocessing import Pool

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

S = 4
W1, H1 = 3120, 240
WL = 1560  # largura de uma página (metade do panorama), na escala de 1x
W, H = W1 * S, H1 * S
_XR = np.arange(W, dtype=np.float32)[None, :]
_YR = np.arange(H, dtype=np.float32)[:, None]
XG = np.broadcast_to(_XR, (H, W)).copy()
YG = np.broadcast_to(_YR, (H, W)).copy()
_tabelas = {}


# ---------------------------------------------------------------- ruído e cor

def _tab(semente):
    if semente not in _tabelas:
        _tabelas[semente] = np.random.default_rng(semente).random((256, 256)).astype(np.float32)
    return _tabelas[semente]


def vn(gx_px, gy_px, celula, semente):
    """Ruído de valor com interpolação suave. Coordenadas e célula em pixels 4x."""
    T = _tab(semente)
    gx = gx_px / celula
    gy = gy_px / celula
    ix = np.floor(gx)
    iy = np.floor(gy)
    fx = gx - ix
    fy = gy - iy
    fx = fx * fx * (3 - 2 * fx)
    fy = fy * fy * (3 - 2 * fy)
    x0 = ix.astype(np.int64) & 255
    y0 = iy.astype(np.int64) & 255
    x1 = (x0 + 1) & 255
    y1 = (y0 + 1) & 255
    a = T[y0, x0]
    b = T[y0, x1]
    c = T[y1, x0]
    d = T[y1, x1]
    topo = a + (b - a) * fx
    base = c + (d - c) * fx
    return topo + (base - topo) * fy


def fbm(xg, yg, celula, oitavas=4, semente=1):
    total = np.zeros(np.broadcast(xg, yg).shape, np.float32)
    norma = 0.0
    amp = 1.0
    c = celula
    for o in range(oitavas):
        total += amp * vn(xg, yg, c, semente + o * 17)
        norma += amp
        amp *= 0.5
        c *= 0.5
    return total / norma


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def hexc(h):
    return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255.0


def mix(c1, c2, t):
    """c1, c2: vetores RGB (3,) ou campos (H, W, 3); t: campo (H, W)."""
    if t.ndim == 2:
        t = t[..., None]
    return c1 * (1 - t) + c2 * t


def composto(img, cor, alfa):
    a = alfa[..., None]
    return img * (1 - a) + cor * a


def _sobrepoe(img, camada):
    """Compõe uma camada RGBA (PIL, tamanho da cena 4x) sobre a imagem."""
    arr = np.asarray(camada).astype(np.float32) / 255.0
    return composto(img, arr[..., :3], arr[..., 3])


def _norma(v):
    n = math.hypot(v[0], v[1])
    return v[0] / n, v[1] / n


def ceu(topo, base, semente=3):
    t = np.clip(YG / (H - 1), 0, 1)
    img = mix(hexc(topo), hexc(base), t)
    ruido = fbm(XG, YG, 900, 3, semente)[..., None] - 0.5
    return np.clip(img + ruido * 0.04, 0, 1).astype(np.float32)


def brilho(img, x, y, raio, cor, forca):
    """Halo suave do sol ou da lua (coordenadas 1x)."""
    d = np.sqrt(((XG - x * S) / (raio * S * 1.6)) ** 2 + ((YG - y * S) / (raio * S)) ** 2)
    a = np.exp(-d * d * 1.2) * forca * (0.7 + 0.5 * (fbm(XG, YG, 200 * S, 3, 77) - 0.5))
    return composto(img, hexc(cor), np.clip(a, 0, 1))


def nuvem(img, cx, cy, w, h, semente, luz, sombra, sol=(-0.6, -0.8), dens=0.55):
    """Cúmulo com volume: densidade com deformação, base achatada, luz vinda da direção do sol."""
    cx *= S
    cy *= S
    w *= S
    h *= S

    def densidade(px, py):
        dx = (px - cx) / (w / 2)
        dy = (py - cy) / (h / 2)
        dy = np.where(dy > 0, dy * 2.2, dy)
        env = 1 - np.sqrt(dx * dx + dy * dy)
        wx = fbm(px, py, h * 0.9, 3, semente + 50) - 0.5
        wy = fbm(px, py, h * 0.9, 3, semente + 60) - 0.5
        n = fbm(px + wx * h * 0.8, py + wy * h * 0.8, h * 0.45, 5, semente)
        return env * 1.0 + (n - 0.5) * 0.9 + (dens - 0.5)

    d = densidade(XG, YG)
    alfa = smooth(0.02, 0.12, d)
    k = h * 0.10
    d_luz = densidade(XG + sol[0] * k, YG + sol[1] * k)
    lit = np.clip(0.55 - (d_luz - d) * 3.0, 0, 1)
    cor = mix(hexc(sombra), hexc(luz), lit)
    return composto(img, cor, alfa * 0.97)


def bruma(img, y, altura, cor, forca, semente=9, horizontal=1.0):
    """Faixa de névoa em y (1x), com textura irregular."""
    y *= S
    altura *= S
    n = fbm(XG, YG, 260 * S, 3, semente)
    faixa = np.exp(-((YG - y) / (altura / 2)) ** 2)
    alfa = np.clip(faixa * (0.55 + 0.9 * (n - 0.5)), 0, 1) * forca
    return composto(img, hexc(cor), alfa)


# ---------------------------------------------------------------- relevo

def serra(img, base, amp, celula, semente, cor_topo, cor_base, neblina=0.0, cor_neblina=None,
          profundidade=44):
    """Camada de montanha: crista em relevo ridged, suavizada, com preenchimento em degradê vertical.

    Sem sombreamento por inclinação: ele criava listras verticais em cada coluna.
    """
    n = fbm(_XR, np.zeros((1, 1), np.float32), celula, 5, semente)[0]
    cumeca = 1 - np.abs(2 * n - 1)
    h = (base * S) - amp * S * (cumeca ** 1.6)
    k = np.ones(2 * S * 3 + 1, np.float32)
    k /= k.sum()
    h = np.convolve(np.pad(h, (len(k) // 2, len(k) // 2), mode='edge'), k, mode='valid')
    prof = h[None, :]
    alfa = np.clip((YG - prof) + 0.5, 0, 1)
    t = np.clip((YG - prof) / (profundidade * S), 0, 1)
    cor = mix(hexc(cor_topo), hexc(cor_base), t)
    if cor_neblina is not None and neblina > 0:
        cor = mix(cor, hexc(cor_neblina), np.full((H, W), neblina, np.float32))
    return composto(img, cor, alfa)


def estrelas(img, semente, n, y_max):
    rng = random.Random(semente)
    camada = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(camada)
    for _ in range(int(n * W1 / WL)):
        x = rng.uniform(0, W1) * S
        y = rng.uniform(4, y_max) * S
        b = rng.random() ** 3
        raio = (0.5 + 0.5 * b) * S * 0.5 + S * 0.2
        if b > 0.8:
            raio *= 1.5
        cor = (236, 240, 252, int(70 + 185 * b))
        d.ellipse([x - raio, y - raio, x + raio, y + raio], fill=cor)
    return _sobrepoe(img, camada)


def lua(img, x, y, raio, cor='#f6efdc', semente=7):
    """Lua de contorno nítido, halo discreto, manchas de mar lunar em tom mais escuro."""
    dist = np.sqrt((XG - x * S) ** 2 + (YG - y * S) ** 2) / (raio * S)
    halo = np.exp(-np.clip(dist - 1, 0, None) * 2.6) * 0.22 * (dist > 1)
    img = composto(img, hexc(cor), halo.astype(np.float32))
    manchas = fbm(XG, YG, raio * S * 0.7, 3, semente)
    tom = hexc(cor)[None, None, :] * (0.9 + 0.14 * (manchas[..., None] - 0.5))
    alfa = 1 - smooth(0.985, 1.01, dist)
    return composto(img, np.broadcast_to(tom, (H, W, 3)), alfa)


def mar(img, y0, y1, cor_a, cor_b, semente, x_sol):
    """Mar entre y0 e y1 (1x): degradê, pinceladas onduladas e brilho do sol na água."""
    t = np.clip((YG - y0 * S) / ((y1 - y0) * S), 0, 1)
    cor = mix(hexc(cor_a), hexc(cor_b), t)
    alfa = smooth(y0 * S - 1, y0 * S + 3, YG) * (1 - smooth(y1 * S - 3, y1 * S + 2, YG))
    img = composto(img, cor, alfa)
    rng = random.Random(semente)
    camada = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(camada)
    for _ in range(int(900 * W1 / WL)):
        y = rng.uniform(y0 + 1, y1 - 1)
        x = rng.uniform(0, W1)
        comp = rng.uniform(5, 26) * (0.5 + (y - y0) / (y1 - y0))
        fase = rng.uniform(0, 6.28)
        pts = []
        for i in range(7):
            u = i / 6
            pts.append(((x + comp * u) * S, (y + 0.5 * math.sin(u * 5 + fase)) * S))
        d.line(pts, fill=(250, 246, 232, rng.randint(50, 150)), width=max(1, int(S * 0.6)))
    for _ in range(int(330 * W1 / WL)):
        y = rng.uniform(y0 + 2, y1 - 2)
        espalha = (4 + (y - y0) * 2.2) * S
        x = x_sol * S + rng.gauss(0, espalha)
        r = rng.uniform(0.6, 1.5) * S * 0.6
        d.ellipse([x - r, y * S - r, x + r, y * S + r], fill=(255, 247, 220, rng.randint(120, 255)))
    return _sobrepoe(img, camada)


def espuma(img, y, semente):
    """Linha de arrebentação ondulada, entre o mar e a areia."""
    rng = random.Random(semente)
    camada = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(camada)
    topo = []
    for x in range(0, W1 + 4, 4):
        v = y + 1.4 * math.sin(x * 0.031 + semente) + 0.8 * math.sin(x * 0.12 + semente * 2)
        topo.append((x * S, v * S))
    fundo = [(px, py + (1.6 + 1.6 * rng.random()) * S) for px, py in reversed(topo)]
    d.polygon(topo + fundo, fill=(251, 246, 234, 190))
    return _sobrepoe(img, camada)


def areia(img, y0):
    alfa = smooth(y0 * S - 2, y0 * S + 4, YG)
    t = np.clip((YG - y0 * S) / ((H - y0 * S)), 0, 1)
    cor = mix(hexc('#e7cfa6'), hexc('#f4e6cb'), t)
    return composto(img, cor, alfa)


def barco(img, x, y, cor):
    """Barco de vela sobre a linha d'água y (1x)."""
    camada = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(camada)
    bx, by = x * S, y * S
    c = tuple(int(v) for v in hexc(cor) * 255) + (255,)
    d.polygon([(bx - 14 * S, by), (bx + 14 * S, by), (bx + 10 * S, by + 3.5 * S), (bx - 9 * S, by + 3.5 * S)],
              fill=c)
    d.line([(bx, by), (bx, by - 26 * S)], fill=c, width=max(2, S))
    d.polygon([(bx + 1.5 * S, by - 24 * S), (bx + 1.5 * S, by - 3 * S), (bx + 13 * S, by - 4 * S)],
              fill=(244, 239, 228, 255))
    return _sobrepoe(img, camada)


def vilarejo(img, x0, base, semente, n=7, dispersao=64, escala=1.0):
    """Vilarejo pequeno: casas com telhados tortos, poucas janelas acesas."""
    rng = random.Random(semente)
    camada = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(camada)
    cor = (18, 25, 48, 255)
    for _ in range(n):
        hx = x0 + rng.uniform(0, dispersao) * escala
        w = rng.uniform(5, 9) * escala
        h = rng.uniform(4, 7) * escala
        hb = base + rng.uniform(-2, 2)
        d.rectangle([hx * S, (hb - h) * S, (hx + w) * S, hb * S], fill=cor)
        pico = (hx + w * rng.uniform(0.3, 0.6), hb - h - rng.uniform(2.5, 4.5) * escala)
        d.polygon([((hx - 1) * S, (hb - h) * S), (pico[0] * S, pico[1] * S),
                   ((hx + w + 1) * S, (hb - h + rng.uniform(-0.5, 0.8)) * S)], fill=cor)
        if rng.random() < 0.45:
            jx = hx + w * rng.uniform(0.2, 0.6)
            jy = hb - h * rng.uniform(0.35, 0.7)
            d.rectangle([jx * S, jy * S, (jx + 1.3 * escala) * S, (jy + 1.3 * escala) * S], fill=(246, 213, 138, 255))
    return _sobrepoe(img, camada)


def petalas(img, x, y, raio, n, cores, semente):
    """Pétalas caídas junto à base de uma árvore."""
    rng = random.Random(semente)
    camada = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(camada)
    for _ in range(n):
        px = (x + rng.gauss(0, raio)) * S
        py = (y + rng.uniform(-1.5, 3.5)) * S
        r = rng.uniform(0.9, 1.8) * S * 0.5
        c = hexc(rng.choice(cores)) * 255
        d.ellipse([px - r * 1.4, py - r, px + r * 1.4, py + r], fill=(int(c[0]), int(c[1]), int(c[2]), 235))
    return _sobrepoe(img, camada)


# ---------------------------------------------------------------- copas e araucárias

def _pinceladas(d, rng, cx, cy, raio, n, tons, luz, vertical=1.0, ilum=0.0):
    """Tufo de pinceladas curtas e alongadas, em 4x.

    A cor vem da posição: o lado voltado para a luz e o topo ficam mais claros. As pinceladas são
    desenhadas da mais escura para a mais clara, e uma parte delas fica de fora (falhas com céu e galho).
    """
    lx, ly = luz
    k = len(tons)
    cores = [hexc(t) for t in tons]
    lista = []
    for _ in range(n):
        a = rng.uniform(0, 2 * math.pi)
        r = raio * math.sqrt(rng.random())
        px = cx + math.cos(a) * r
        py = cy + math.sin(a) * r * vertical
        nx = (px - cx) / raio
        ny = (py - cy) / (raio * vertical)
        lum = 0.5 + 0.3 * (nx * lx + ny * ly) + ilum + rng.gauss(0, 0.09)
        if rng.random() < 0.10:
            continue
        ang = -math.pi / 2 + rng.uniform(-0.9, 0.9)
        comp = rng.uniform(3, 9) * S * 0.9
        dx = math.cos(ang) * comp / 2
        dy = math.sin(ang) * comp / 2
        largura = max(1, int(rng.uniform(1.2, 2.2) * S * 0.8))
        idx = min(k - 1, max(0, int(lum * k)))
        c = cores[idx] * np.array([rng.uniform(0.94, 1.05) for _ in range(3)], np.float32)
        rgb = tuple(int(v) for v in np.clip(c * 255, 0, 255))
        lista.append((lum, px, py, dx, dy, largura, rgb))
    lista.sort(key=lambda t: t[0])
    for lum, px, py, dx, dy, largura, rgb in lista:
        d.line([(px - dx, py - dy), (px + dx, py + dy)], fill=rgb + (255,), width=largura)


def _galhos(rng, x, y, ang, comp, larg, prof, seg, pontas):
    x2 = x + math.cos(ang) * comp
    y2 = y + math.sin(ang) * comp
    seg.append((x, y, x2, y2, larg))
    if prof <= 0 or comp < 4 * S:
        pontas.append((x2, y2))
        return
    n = 2 if prof > 2 else rng.choice([2, 3])
    for i in range(n):
        lado = 1 if i % 2 == 0 else -1
        da = lado * rng.uniform(0.25, 0.7) + rng.uniform(-0.15, 0.15)
        _galhos(rng, x2, y2, ang + da, comp * rng.uniform(0.6, 0.8), max(1.0, larg * 0.64),
                prof - 1, seg, pontas)


def arvore(img, x, base, altura, semente, tons, luz=(-0.6, -0.8), copa=0.22, prof=5,
           tronco='#4a3a2e', sombra=0.28):
    """Árvore: tronco com galhos recursivos e copa feita de tufos de pinceladas nas pontas.

    x, base e altura em 1x. tons: cores da copa, do escuro ao claro. luz: direção de onde vem o sol.
    """
    rng = random.Random(semente)
    lx, ly = _norma(luz)
    camada = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(camada)
    bx, by, alt = x * S, base * S, altura * S
    sombra_pts = []
    for i in range(24):
        a = 2 * math.pi * i / 24
        r = 1 + rng.uniform(-0.25, 0.25)
        sombra_pts.append((bx + math.cos(a) * alt * 0.42 * r, by + alt * 0.012 + math.sin(a) * alt * 0.035 * r))
    d.polygon(sombra_pts, fill=(40, 32, 24, int(255 * sombra)))
    seg, pontas = [], []
    _galhos(rng, bx, by, -math.pi / 2 + rng.uniform(-0.08, 0.08), alt * 0.30, alt * 0.055, prof, seg, pontas)
    cor_tronco = hexc(tronco) * 255
    cor_tronco = (int(cor_tronco[0]), int(cor_tronco[1]), int(cor_tronco[2]), 255)
    for x0, y0, x1, y1, larg in seg:
        d.line([(x0, y0), (x1, y1)], fill=cor_tronco, width=max(1, int(larg)))
    pontas.sort(key=lambda p: p[1])
    for px, py in pontas:
        if rng.random() < 0.18:
            continue
        px += rng.uniform(-0.12, 0.12) * alt
        py += rng.uniform(-0.08, 0.08) * alt
        raio = alt * copa * rng.uniform(0.6, 1.0)
        n = int(rng.uniform(40, 120) * (0.6 + 0.4 * raio / (alt * 0.22)))
        ilum = 0.10 * (by - py) / max(1.0, alt)
        _pinceladas(d, rng, px, py, raio, n, tons, (lx, ly), vertical=0.85, ilum=ilum)
    return _sobrepoe(img, camada)


def araucaria(img, x, base, altura, semente, tons, luz=(-0.6, -0.8)):
    """Araucária: tronco alto e reto; 5 a 8 ramos saem do topo, sobem como candelabro, e cada ponta tem tufo denso."""
    rng = random.Random(semente)
    lx, ly = _norma(luz)
    camada = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(camada)
    bx, by, alt = x * S, base * S, altura * S
    topo = by - alt
    d.ellipse([bx - alt * 0.12, by - alt * 0.01, bx + alt * 0.12, by + alt * 0.03], fill=(40, 32, 24, 70))
    esq, dir_ = [], []
    for i in range(24):
        t = i / 23
        yy = by - alt * t
        xx = bx + alt * 0.012 * math.sin(t * 2.4 + semente % 7)
        w = alt * (0.017 * (1 - t) + 0.005 * t)
        esq.append((xx - w, yy))
        dir_.append((xx + w, yy))
    d.polygon(esq + dir_[::-1], fill=(58, 46, 38, 255))
    ramos = rng.randint(5, 8)
    pontas = []
    for i in range(ramos):
        ang = math.radians(rng.uniform(-172, -8))
        comp = alt * rng.uniform(0.20, 0.34)
        x0 = bx + rng.uniform(-1, 1) * S
        y0 = topo + alt * rng.uniform(0.03, 0.09)
        x2 = x0 + math.cos(ang) * comp
        y2 = y0 + math.sin(ang) * comp * 0.55 - alt * 0.05
        xc = x0 + math.cos(ang) * comp * 0.6
        yc = y0 + math.sin(ang) * comp * 0.1
        pts = []
        for j in range(13):
            u = j / 12
            px = (1 - u) ** 2 * x0 + 2 * (1 - u) * u * xc + u * u * x2
            py = (1 - u) ** 2 * y0 + 2 * (1 - u) * u * yc + u * u * y2
            pts.append((px, py))
        d.line(pts, fill=(58, 46, 38, 255), width=max(2, int(alt * 0.010)), joint='curve')
        pontas.append((x2, y2, rng.uniform(0.04, 0.07)))
    d.ellipse([bx - alt * 0.05, topo - alt * 0.02, bx + alt * 0.05, topo + alt * 0.04], fill=(70, 88, 74, 255))
    pontas.sort(key=lambda p: p[1])
    for px, py, r in pontas:
        raio = alt * r
        n = int(rng.uniform(110, 190))
        ilum = 0.08 * (by - py) / max(1.0, alt)
        _pinceladas(d, rng, px, py, raio, n, tons, (lx, ly), vertical=0.6, ilum=ilum)
    return _sobrepoe(img, camada)


def capim(img, semente, y0, y1, n, cores, altura=(6, 18), largura=(1.0, 2.2), inclina=0.0):
    """Capim em traços finos e curvos (mesmo traço da v4, que foi aprovado). y0 a y1 em 1x."""
    rng = random.Random(semente)
    n = int(n * W1 / WL)
    camada = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(camada)
    for _ in range(n):
        x = rng.uniform(-20, W1 + 20) * S
        y = rng.uniform(y0, y1) * S
        k = (y / S - y0) / max(1, (y1 - y0))
        h = rng.uniform(*altura) * S * (0.6 + 0.8 * k)
        curva = rng.uniform(-0.35, 0.35) + inclina
        p0 = (x, y)
        p1 = (x + curva * h * 0.5, y - h * 0.5)
        p2 = (x + curva * h * 0.9 + rng.uniform(-1, 1) * S, y - h)
        cr, cg, cb = hexc(rng.choice(cores)) * 255
        cor_rgba = (int(cr), int(cg), int(cb), rng.randint(180, 255))
        pts = []
        for t in np.linspace(0, 1, 6):
            px = (1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * p1[0] + t * t * p2[0]
            py = (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * p1[1] + t * t * p2[1]
            pts.append((px, py))
        d.line(pts, fill=cor_rgba, width=max(1, int(rng.uniform(*largura) * S * (0.7 + 0.6 * k))), joint='curve')
    return _sobrepoe(img, camada)


def finalizar(img, semente=5):
    """Base dissolvida no papel por aguada irregular; grão de papel sutil."""
    papel = hexc('#fffdf7')
    n = fbm(XG, YG, 240 * S, 4, semente) - 0.5
    # Respiro de 12% no topo e na base: a arte se dissolve no papel com borda irregular.
    borda = np.minimum(YG / (H * 0.12), (H - YG) / (H * 0.12)) + n * 0.5
    a = 1 - smooth(0.0, 1.0, np.clip(borda, 0, 1))
    borda_x = np.minimum(XG / (W * 0.06), (W - XG) / (W * 0.06)) + n * 0.5
    a = np.maximum(a, 1 - smooth(0.0, 1.0, np.clip(borda_x, 0, 1)))
    img = img * (1 - a[..., None]) + papel * a[..., None]
    grao = (np.random.default_rng(semente).random((H, W)).astype(np.float32) - 0.5) * 0.02
    return np.clip(img + grao[..., None], 0, 1)


def salvar(img, caminho):
    arr = np.clip(img, 0, 1)
    im = Image.fromarray((arr * 255).astype(np.uint8), 'RGB').resize((W1, H1), Image.LANCZOS)
    im.save(caminho, 'WEBP', quality=72, method=6)
    return os.path.getsize(caminho)


# ---------------------------------------------------------------- cenas

VERDES_MATA = ['#2f4a3c', '#3d5f4a', '#557a5c', '#7d9d74', '#a7bf8a']


def verao_praia():
    img = ceu('#7fa7bc', '#f6d6a8', 12)
    img = brilho(img, 600, 150, 150, '#fff0c8', 0.6)
    img = nuvem(img, 250, 70, 430, 90, 13, '#fff2dc', '#8e93a4', sol=(-0.6, -0.8), dens=0.58)
    img = nuvem(img, 1000, 44, 340, 52, 14, '#fff6e6', '#aab2c0', sol=(-0.6, -0.8), dens=0.5)
    img = nuvem(img, 2250, 56, 380, 60, 15, '#fff2dc', '#9aa0b0', sol=(-0.6, -0.8), dens=0.5)
    img = serra(img, 136, 10, 300 * S, 15, '#c8c5c9', '#d9cfd0', neblina=0.5, cor_neblina='#f2d9bc')
    img = mar(img, 148, 172, '#8fb4bd', '#5f8f9c', 3, 600)
    img = espuma(img, 173, 4)
    img = areia(img, 173)
    img = barco(img, 430, 160, '#3f4450')
    img = barco(img, 2330, 156, '#4a4f5c')
    img = arvore(img, 110, 200, 104, 21, ['#2f4a3c', '#40614b', '#5b7c56', '#7fa06a', '#b3c98e'],
                 luz=(1, -0.6), copa=0.2, prof=5)
    img = arvore(img, 214, 196, 52, 22, ['#3d5f4a', '#557a5c', '#7d9d74', '#a7bf8a'], luz=(1, -0.6), copa=0.26, prof=4)
    img = arvore(img, 2680, 198, 80, 23, VERDES_MATA, luz=(-1, -0.6), copa=0.22, prof=5)
    img = capim(img, 23, 178, 220, 500, ['#d8c3a0', '#e6d3b2'], altura=(2, 5), largura=(0.8, 1.4))
    return img


def verao_mata():
    img = ceu('#c6d6cb', '#eaeedd', 22)
    img = brilho(img, 180, 46, 170, '#fff3d6', 0.35)
    cores = ['#b9d2c6', '#9fc0b0', '#86ad99', '#6b9580', '#4f7a67']
    alturas = [118, 128, 140, 152, 164]
    for i, (c, b) in enumerate(zip(cores, alturas)):
        img = serra(img, b, 14 - i * 1.5, (150 + 60 * i) * S, 30 + i, c, '#e6eedf',
                    neblina=0.5 - 0.08 * i, cor_neblina='#e9efe2')
    img = bruma(img, 150, 30, '#eef1e6', 0.55)
    rng = random.Random(40)
    for i in range(110):
        base = (146 if i % 2 == 0 else 160) + rng.uniform(-3, 3)
        alt = rng.uniform(34, 44) if i % 2 == 0 else rng.uniform(40, 52)
        img = arvore(img, -20 + i * 28 + rng.uniform(-6, 6), base, alt, 400 + i, VERDES_MATA[:4],
                     luz=(0.7, -0.7), copa=0.5, prof=3)
    img = bruma(img, 140, 26, '#eef1e6', 0.45)
    img = arvore(img, 120, 196, 112, 31, VERDES_MATA, luz=(0.7, -0.7), copa=0.2, prof=5)
    img = arvore(img, 430, 198, 84, 32, VERDES_MATA, luz=(0.7, -0.7), copa=0.22, prof=5)
    img = arvore(img, 2100, 196, 90, 33, VERDES_MATA, luz=(-1, -0.2), copa=0.22, prof=5)
    img = capim(img, 33, 178, 206, 900, ['#2f4a3c', '#3d5f4a', '#557a5c'], altura=(3, 9), largura=(0.9, 1.6))
    return img


def outono_araucarias():
    img = ceu('#cfd2cc', '#f1e9d8', 11)
    img = serra(img, 92, 30, 500 * S, 21, '#c9cfc9', '#e8ebe3', neblina=0.55, cor_neblina='#ece6d6')
    img = serra(img, 124, 24, 260 * S, 31, '#b3bab3', '#dfe4da', neblina=0.45, cor_neblina='#ece6d6')
    img = bruma(img, 130, 36, '#efe9da', 0.7)
    img = araucaria(img, 640, 184, 96, 303, ['#7f9184', '#93a58f', '#a4b5a6', '#b9c8b4'])
    img = bruma(img, 160, 30, '#efe9da', 0.5)
    img = araucaria(img, 200, 204, 134, 101, ['#2f4a40', '#3f5a4d', '#5d7d6c', '#7f9b88'])
    img = araucaria(img, 370, 206, 118, 202, ['#2b4339', '#3f5a4d', '#5d7d6c', '#7f9b88'])
    img = araucaria(img, 2050, 178, 84, 304, ['#7f9184', '#93a58f', '#a4b5a6'])
    img = araucaria(img, 2220, 176, 74, 305, ['#7f9184', '#93a58f', '#a4b5a6'])
    img = bruma(img, 170, 34, '#efe9da', 0.6)
    img = serra(img, 182, 8, 120 * S, 41, '#c4bfa6', '#d8d1b6')
    img = bruma(img, 184, 26, '#f2ecdc', 0.6)
    img = capim(img, 7, 176, 226, 2600, ['#9aa383', '#b3b48e', '#7f8c70', '#c5bb92'], altura=(5, 14))
    img = capim(img, 8, 186, 228, 1200, ['#c9a96a', '#b9955a', '#d8bd84'], altura=(8, 20), largura=(1.2, 2.6))
    return img


def outono_capim():
    img = ceu('#eab47e', '#f7dfb4', 32)
    img = brilho(img, 600, 150, 170, '#fbe2a6', 0.9)
    img = serra(img, 140, 18, 400 * S, 33, '#d4a081', '#ecc39c', neblina=0.45, cor_neblina='#f5d9b2')
    img = serra(img, 160, 14, 220 * S, 34, '#c28a6a', '#e0ad84', neblina=0.25, cor_neblina='#f5d9b2')
    img = bruma(img, 150, 24, '#f5dcb4', 0.4)
    img = arvore(img, 300, 186, 108, 35, ['#8a4a22', '#a85f2c', '#c8803a', '#e0a35a'], luz=(1, -0.35), copa=0.2, prof=5)
    img = arvore(img, 500, 180, 52, 36, ['#9a5526', '#c8803a', '#e7a95c'], luz=(1, -0.35), copa=0.28, prof=4)
    img = arvore(img, 2050, 178, 46, 37, ['#9a5526', '#c8803a', '#e7a95c'], luz=(-1, -0.35), copa=0.28, prof=4)
    img = capim(img, 37, 160, 214, 6000, ['#d9a54a', '#c48a38', '#e9bf6a', '#b07430'], altura=(8, 24),
                largura=(1.0, 2.2), inclina=0.25)
    img = capim(img, 38, 176, 218, 2000, ['#f2d07e', '#f7dc98'], altura=(10, 26), largura=(1.2, 2.4), inclina=0.3)
    return img


def inverno_serra():
    img = ceu('#9fb0cc', '#f0d7c4', 44)
    img = brilho(img, 300, 176, 200, '#ffd9b0', 0.75)
    img = serra(img, 66, 40, 260 * S, 45, '#b7bfd6', '#e9eef8', neblina=0.45, cor_neblina='#f1dccb')
    img = serra(img, 104, 36, 170 * S, 46, '#8d98b9', '#d8dfef', neblina=0.35, cor_neblina='#f1dccb')
    img = serra(img, 146, 26, 110 * S, 47, '#6b7698', '#bfc8de', neblina=0.2, cor_neblina='#f1dccb')
    img = bruma(img, 120, 26, '#f0e4da', 0.5)
    img = araucaria(img, 560, 136, 44, 401, ['#2e3446', '#3a4256'])
    img = araucaria(img, 612, 138, 36, 402, ['#2e3446', '#3a4256'])
    img = araucaria(img, 2180, 132, 40, 403, ['#2e3446', '#3a4256'])
    img = serra(img, 184, 14, 70 * S, 48, '#48506f', '#9ea8c4')
    img = bruma(img, 150, 22, '#f0e4da', 0.4)
    img = capim(img, 49, 176, 226, 900, ['#3d4a3a', '#4e5b48', '#5f6b58', '#c9d8e0'], altura=(3, 9),
                largura=(0.9, 1.6))
    img = bruma(img, 196, 26, '#f4f8fb', 0.45)
    return img


def inverno_noite():
    img = ceu('#131c38', '#49598a', 55)
    img = estrelas(img, 3, 280, 150)
    img = lua(img, 262, 70, 26, semente=7)
    img = serra(img, 150, 26, 500 * S, 56, '#33406a', '#5a6a96', neblina=0.2, cor_neblina='#7f8db5')
    img = serra(img, 176, 20, 260 * S, 57, '#222b4d', '#3e4a74')
    img = vilarejo(img, 400, 180, 58, n=9, dispersao=90, escala=2.2)
    img = vilarejo(img, 2060, 184, 59, n=6, dispersao=70, escala=1.7)
    img = serra(img, 190, 6, 90 * S, 59, '#1a2240', '#222b4d')
    img = bruma(img, 170, 24, '#8e9bc0', 0.3)
    return img


def primavera_ipes():
    img = ceu('#bfe0ec', '#f7f3d8', 66)
    img = nuvem(img, 1020, 46, 330, 44, 67, '#ffffff', '#b9cfd8', dens=0.5)
    img = serra(img, 116, 20, 480 * S, 68, '#c7e0c6', '#eef7e6', neblina=0.5, cor_neblina='#f2f6e0')
    img = serra(img, 150, 16, 240 * S, 69, '#a8d09a', '#dff0d2', neblina=0.3, cor_neblina='#f2f6e0')
    img = bruma(img, 136, 30, '#f2f6e0', 0.35)
    ipes = ['#8a6a1e', '#b8892a', '#d9a02c', '#eec04a', '#fff0a0']
    img = arvore(img, 240, 190, 100, 70, ipes, luz=(-0.5, -0.85), copa=0.24, prof=5, tronco='#5a4030')
    img = arvore(img, 560, 172, 56, 71, ipes[1:], luz=(-0.5, -0.85), copa=0.3, prof=4, tronco='#5a4030')
    img = arvore(img, 2150, 178, 72, 73, ipes, luz=(-0.5, -0.85), copa=0.26, prof=5, tronco='#5a4030')
    img = bruma(img, 160, 26, '#f2f6e0', 0.35)
    img = petalas(img, 240, 188, 40, 90, ['#f2cb55', '#e2b03a', '#fff0a0'], 72)
    img = capim(img, 72, 170, 226, 5000, ['#8fbc66', '#a3c978', '#7aab58', '#b6d88a'], altura=(6, 18),
                largura=(1.0, 2.0))
    return img


def primavera_jacaranda():
    img = ceu('#cfe0ee', '#f4f1e4', 77)
    img = serra(img, 120, 28, 380 * S, 78, '#cdd3e6', '#eceff8', neblina=0.45, cor_neblina='#f5f1e8')
    img = serra(img, 150, 22, 220 * S, 79, '#b0a7cc', '#dcd4ec', neblina=0.25, cor_neblina='#f5f1e8')
    img = serra(img, 176, 18, 150 * S, 84, '#a9b89a', '#c8d2a8')
    img = bruma(img, 140, 26, '#f4f1e4', 0.3)
    jac = ['#5f4a8a', '#7a62a8', '#9176c0', '#bca3dd', '#e4d4f5']
    img = arvore(img, 230, 184, 96, 80, jac, luz=(-0.5, -0.85), copa=0.24, prof=5, tronco='#4a3a4a')
    img = arvore(img, 480, 170, 74, 81, jac[1:], luz=(-0.5, -0.85), copa=0.26, prof=5, tronco='#4a3a4a')
    img = arvore(img, 2330, 172, 80, 83, jac, luz=(-0.5, -0.85), copa=0.25, prof=5, tronco='#4a3a4a')
    img = petalas(img, 230, 182, 40, 110, ['#b093d8', '#c5afe4', '#e4d4f5'], 82)
    img = capim(img, 83, 168, 226, 3500, ['#9ab47a', '#b1c088', '#88a268'], altura=(5, 14), largura=(1, 2), inclina=0.5)
    return img


CENAS = {
    'verao-1': verao_praia,
    'verao-2': verao_mata,
    'outono-1': outono_araucarias,
    'outono-2': outono_capim,
    'inverno-1': inverno_serra,
    'inverno-2': inverno_noite,
    'primavera-1': primavera_ipes,
    'primavera-2': primavera_jacaranda,
}
VERSAO = 'v6'


def _gerar(args):
    nome, pasta = args
    img = CENAS[nome]()
    img = finalizar(img)
    tam = salvar(img, os.path.join(pasta, f'{nome}-{VERSAO}.webp'))
    return nome, tam


def gerar_mascara(caminho):
    """Máscara da borda direita de uma página sozinha: dissolve irregular (aguada), não um degradê reto."""
    rng = np.random.default_rng(6)
    w, h = 1040, 160
    ruido = (rng.random((10, 26)) * 255).astype(np.uint8)
    ruido = np.asarray(Image.fromarray(ruido).resize((w, h), Image.BICUBIC).filter(ImageFilter.GaussianBlur(5)),
                       np.float32) / 255.0
    x = np.linspace(0, 1, w, dtype=np.float32)[None, :]
    t = np.clip((x - 0.92 + (ruido - 0.5) * 0.08) / 0.08, 0, 1)
    alfa = 1 - t * t * (3 - 2 * t)
    arr = np.zeros((h, w, 4), np.uint8)
    arr[..., 3] = (alfa * 255).astype(np.uint8)
    Image.fromarray(arr, 'RGBA').save(caminho, 'PNG', optimize=True)


if __name__ == '__main__':
    pasta = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'assets', 'cenas')
    os.makedirs(pasta, exist_ok=True)
    pasta_mascaras = os.path.join(pasta, '..', 'mascaras')
    os.makedirs(pasta_mascaras, exist_ok=True)
    gerar_mascara(os.path.join(pasta_mascaras, 'borda-direita-v6.png'))
    nomes = list(CENAS)
    with Pool(2) as p:
        for nome, tam in p.imap_unordered(_gerar, [(n, pasta) for n in nomes]):
            print(nome, tam, 'bytes', flush=True)
