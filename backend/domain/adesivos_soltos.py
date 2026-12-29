"""Adesivos soltos: âncora da página, regiões e limites. Função pura: sem Flask e sem banco.

Cada adesivo solto pertence a UMA página: tipo (dia, semana, mês ou ano) mais uma data-âncora.
- dia: o próprio dia.
- semana: a segunda-feira da semana do usuário (mesma regra do post-it de semana, domain/weeks.py).
- mês: o dia 1 do mês.
- ano: 1º de janeiro do ano.
Assim, um adesivo colado na Semana 42 só aparece nela.

Região: um bloco da página que existe no computador e no celular (cabeçalho, horas do dia, post-its,
grade do mês, meses do ano, coluna de cada dia da semana) ou a página direita inteira ("pagina-direita"),
que serve de área de respiro: um adesivo pode morar nela quando não cabe num bloco menor. A posição é uma
fração da região, então o adesivo acompanha o bloco (e a rolagem dele) nos dois formatos.
"""

from datetime import date

from domain.weeks import week_monday

TIPOS_PAGINA = ("dia", "semana", "mes", "ano")
REGIOES = (
    "cabecalho",
    "cabecalho-direita",
    "pagina-direita",
    "horas",
    "postits",
    "mes-grade",
    "ano-mes-0",
    "ano-mes-1",
    "ano-mes-2",
    "ano-mes-3",
    "ano-mes-4",
    "ano-mes-5",
    "ano-mes-6",
    "ano-mes-7",
    "ano-mes-8",
    "ano-mes-9",
    "ano-mes-10",
    "ano-mes-11",
    "semana-dia-0",
    "semana-dia-1",
    "semana-dia-2",
    "semana-dia-3",
    "semana-dia-4",
    "semana-dia-5",
    "semana-dia-6",
)
TAMANHOS = ("pequeno", "medio", "grande")
MAXIMO_POR_PAGINA = 20
GIRO_LIMITE = 180.0
ORDEM_LIMITE = 1_000_000


def ancora(tipo: str, dia: date, inicio_semana: int) -> date:
    """Data que identifica a página. Estável para qualquer dia que pertença à mesma página."""
    if tipo == "dia":
        return dia
    if tipo == "semana":
        return week_monday(dia, inicio_semana)
    if tipo == "mes":
        return dia.replace(day=1)
    if tipo == "ano":
        return date(dia.year, 1, 1)
    raise ValueError(f"Tipo de página desconhecido: {tipo}")
