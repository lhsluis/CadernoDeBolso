"""Gera ícones, favicons e logos a partir de marca/LogoIdeia.png (fonte única da arte).

Como rodar (a venv fica FORA do projeto, o Pillow não entra no package.json):
    python -m venv C:/caminho/fora/do/projeto/venv-pil
    C:/caminho/fora/do/projeto/venv-pil/Scripts/python.exe -m pip install pillow
    C:/caminho/fora/do/projeto/venv-pil/Scripts/python.exe frontend/scripts/gerar_icones.py

Saídas: public/icons/ (PNG), public/favicon.ico, public/logo.webp e public/logo-pequena.webp (3x da
altura exibida no cabeçalho, 48 px -> 144 px).
"""

from pathlib import Path

from PIL import Image, ImageEnhance, ImageFilter

RAIZ = Path(__file__).resolve().parent.parent
ORIGEM = RAIZ / "marca" / "LogoIdeia.png"
PUBLIC = RAIZ / "public"
ICONES = PUBLIC / "icons"

PAPEL = (251, 246, 234, 255)  # --papel #FBF6EA
LIMITE_X_SILHUETA = 850  # corta antes do ramozinho solto da direita (começa perto de x 855)
LIMIAR_ALPHA = 8
ALTURA_LOGO_PEQUENA = 144  # 3x da altura exibida (48 px)


def caixa_visivel(imagem: Image.Image) -> tuple[int, int, int, int]:
    caixa = imagem.getchannel("A").point(lambda v: 255 if v > LIMIAR_ALPHA else 0).getbbox()
    if caixa is None:
        raise SystemExit("A arte não tem pixels visíveis.")
    return caixa


def silhueta(arte: Image.Image) -> Image.Image:
    """Caderno + celular inteiros, sem o ramo solto e sem margens vazias."""
    corte = arte.crop((0, 0, LIMITE_X_SILHUETA, arte.height))
    x0, y0, x1, y1 = caixa_visivel(corte)
    return arte.crop((x0, y0, x1, y1))


def centralizar_em_quadrado(imagem: Image.Image, lado: int, fundo: tuple[int, int, int, int]) -> Image.Image:
    """Quadrado do tamanho `lado` com a imagem centralizada, sem redimensionar."""
    base = Image.new("RGBA", (lado, lado), fundo)
    base.alpha_composite(imagem, ((lado - imagem.width) // 2, (lado - imagem.height) // 2))
    return base


def reduzir(imagem: Image.Image, tamanho: int, contraste: float = 1.0) -> Image.Image:
    """Reduz com LANCZOS, dá um toque de nitidez e, se pedido, aumenta o contraste (mantendo o alpha)."""
    pequena = imagem.resize((tamanho, tamanho), Image.LANCZOS)
    if contraste != 1.0:
        cores = ImageEnhance.Contrast(pequena.convert("RGB")).enhance(contraste)
        pequena = Image.merge("RGBA", (*cores.split(), pequena.getchannel("A")))
    return pequena.filter(ImageFilter.UnsharpMask(radius=0.6, percent=90, threshold=2))


def maior_raio_opaco(imagem: Image.Image) -> float:
    """Maior distância, a partir do centro, de um pixel visível (para encaixar as pontas no círculo)."""
    alpha = imagem.getchannel("A")
    cx, cy = imagem.width / 2, imagem.height / 2
    largura = imagem.width
    maior = 0.0
    pixels = alpha.load()
    for y in range(imagem.height):
        for x in range(largura):
            if pixels[x, y] > LIMIAR_ALPHA:
                distancia = ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2) ** 0.5
                if distancia > maior:
                    maior = distancia
    return maior


def salvar_png(imagem: Image.Image, caminho: Path) -> None:
    imagem.save(caminho, format="PNG", optimize=True)
    print(f"{caminho.relative_to(RAIZ)}  {imagem.width}x{imagem.height}")


def main() -> None:
    ICONES.mkdir(parents=True, exist_ok=True)
    arte = Image.open(ORIGEM).convert("RGBA")
    sil = silhueta(arte)
    print(f"silhueta {sil.width}x{sil.height}")
    lado_base = sil.height  # altura inteira da silhueta, centralizada num quadrado

    # Favicons: silhueta ocupando a altura toda do quadro, fundo transparente.
    base_favicon = centralizar_em_quadrado(sil, lado_base, (0, 0, 0, 0))
    for tamanho, contraste in ((16, 1.18), (32, 1.06), (48, 1.0)):
        salvar_png(reduzir(base_favicon, tamanho, contraste), ICONES / f"favicon-{tamanho}.png")
    reduzir(base_favicon, 48).save(
        PUBLIC / "favicon.ico", format="ICO", sizes=[(16, 16), (32, 32), (48, 48)]
    )
    print("public/favicon.ico  16, 32, 48")

    # icon-192/512 (any): fundo transparente, arte ocupando ~92% do quadro.
    for lado in (192, 512):
        altura = round(lado * 0.92)
        escala = altura / sil.height
        arte_any = sil.resize((round(sil.width * escala), altura), Image.LANCZOS)
        salvar_png(centralizar_em_quadrado(arte_any, lado, (0, 0, 0, 0)), ICONES / f"icon-{lado}.png")

    # Maskable 512: fundo --papel; as pontas da arte ficam dentro do círculo central de 80%.
    lado_m = 512
    raio_permitido = lado_m * 0.4 * 0.96  # margem de 4% dentro do círculo
    escala_m = raio_permitido / maior_raio_opaco(sil)
    arte_m = sil.resize((round(sil.width * escala_m), round(sil.height * escala_m)), Image.LANCZOS)
    print(f"maskable: arte com {arte_m.height}px de altura ({arte_m.height / lado_m:.0%} do quadro)")
    salvar_png(centralizar_em_quadrado(arte_m, lado_m, PAPEL), ICONES / "icon-maskable-512.png")

    # Apple touch 180: fundo --papel opaco, arte com ~80% da altura.
    altura_apple = round(180 * 0.8)
    escala_a = altura_apple / sil.height
    arte_a = sil.resize((round(sil.width * escala_a), altura_apple), Image.LANCZOS)
    salvar_png(centralizar_em_quadrado(arte_a, 180, PAPEL), ICONES / "apple-touch-icon.png")

    # Logo completa (com o ramo), recortada nas bordas úteis.
    logo = arte.crop(caixa_visivel(arte))
    logo.thumbnail((640, 640), Image.LANCZOS)
    logo.save(PUBLIC / "logo.webp", format="WEBP", quality=82, method=6)
    print(f"public/logo.webp  {logo.width}x{logo.height}")

    # Logo do cabeçalho: 3x da altura exibida (48 px).
    proporcao = logo.width / logo.height
    pequena = logo.resize((round(ALTURA_LOGO_PEQUENA * proporcao), ALTURA_LOGO_PEQUENA), Image.LANCZOS)
    pequena.save(PUBLIC / "logo-pequena.webp", format="WEBP", quality=85, method=6)
    print(f"public/logo-pequena.webp  {pequena.width}x{pequena.height}")


if __name__ == "__main__":
    main()
