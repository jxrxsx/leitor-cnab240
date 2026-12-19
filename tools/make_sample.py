#!/usr/bin/env python3
"""Gera um arquivo CNAB 240 de exemplo (remessa de pagamentos) em samples/.

O arquivo é sintético, mas segue as posições do Layout Padrão FEBRABAN 240 (V11.0).
Uso: python3 tools/make_sample.py
"""
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "samples", "exemplo-pagamentos-cnab240.txt")


def line(parts):
    """parts: lista de (posicao_inicial_1based, texto). Retorna linha de 240 chars."""
    buf = [" "] * 240
    for start, text in parts:
        text = str(text)
        for i, ch in enumerate(text):
            pos = start - 1 + i
            if 0 <= pos < 240:
                buf[pos] = ch
    return "".join(buf)


def num(value, width):
    return str(value).rjust(width, "0")


def txt(value, width):
    return str(value)[:width].ljust(width, " ")


BANCO = "341"
EMPRESA_INSCRICAO = "12345678000199"
CONVENIO = "00000000000000000001"
AGENCIA = "12345"
AGENCIA_DV = "6"
CONTA = num(123456, 12)
CONTA_DV = "7"
EMPRESA = txt("EMPRESA EXEMPLO LTDA", 30)
NOME_BANCO = txt("BANCO EXEMPLO S.A.", 30)

header_arquivo = line([
    (1, BANCO), (4, "0000"), (8, "0"), (9, " " * 9),
    (18, "2"), (19, EMPRESA_INSCRICAO), (33, CONVENIO),
    (53, AGENCIA), (58, AGENCIA_DV), (59, CONTA), (71, CONTA_DV), (72, " "),
    (73, EMPRESA), (103, NOME_BANCO), (133, " " * 10),
    (143, "1"), (144, "19122026"), (152, "090000"), (158, "000001"),
    (164, "103"), (167, "01600"), (172, " " * 20), (192, " " * 20), (212, " " * 29),
])

header_lote = line([
    (1, BANCO), (4, "0001"), (8, "1"), (9, "C"), (10, "98"), (12, "01"), (14, "046"), (17, " "),
    (18, "2"), (19, EMPRESA_INSCRICAO), (33, CONVENIO),
    (53, AGENCIA), (58, AGENCIA_DV), (59, CONTA), (71, CONTA_DV), (72, " "),
    (73, EMPRESA), (103, txt("FOLHA DE PAGAMENTO DEZEMBRO/2026", 40)),
    (143, txt("AV PAULISTA", 30)), (173, "01000"), (178, txt("ANDAR 5", 15)),
    (193, txt("SAO PAULO", 20)), (213, "01310"), (218, "000"), (221, "SP"),
    (223, "01"), (225, " " * 6), (231, " " * 10),
])

seg_a = line([
    (1, BANCO), (4, "0001"), (8, "3"), (9, "00001"), (14, "A"),
    (15, "0"), (16, "00"), (18, "018"), (21, "001"),
    (24, AGENCIA), (29, AGENCIA_DV), (30, CONTA), (42, CONTA_DV), (43, " "),
    (44, txt("JOAO DA SILVA", 30)), (74, txt("NF12345", 20)),
    (94, "19122026"), (102, "BRL"),
    (105, num(100000, 15)),          # quantidade da moeda (10 inteiros + 5 decimais)
    (120, num(150000, 15)),          # valor do pagamento (13 inteiros + 2 decimais)
    (135, txt("", 20)), (155, "00000000"), (163, num(0, 15)),
    (178, txt("", 40)), (218, "01"), (220, txt("", 5)), (225, "00"),
    (227, "   "), (230, "0"), (231, " " * 10),
])

seg_b = line([
    (1, BANCO), (4, "0001"), (8, "3"), (9, "00002"), (14, "B"),
    (15, "001"), (18, "1"), (19, txt("00012345678901", 14)),
    (33, txt("PAGAMENTO REF NF 12345", 35)),
    (68, txt("COMPETENCIA 12/2026", 60)),
    (128, " " * 99), (227, "000000"), (233, "12345678"),
])

seg_c = line([
    (1, BANCO), (4, "0001"), (8, "3"), (9, "00003"), (14, "C"),
    (15, "   "),
    (18, num(0, 15)), (33, num(0, 15)), (48, num(0, 15)), (63, num(0, 15)), (78, num(0, 15)),
    (93, num(0, 5)), (98, " "), (99, num(0, 12)), (111, " "), (112, " "),
    (113, num(0, 15)), (128, txt("", 20)), (148, " " * 93),
])

trailer_lote = line([
    (1, BANCO), (4, "0001"), (8, "5"), (9, " " * 9),
    (18, num(5, 6)),                  # header + A + B + C + trailer = 5 registros
    (24, num(150000, 18)),            # soma dos valores (16 inteiros + 2 decimais)
    (42, num(100000, 18)),            # soma das quantidades de moeda (13 + 5)
    (60, num(0, 6)), (66, " " * 165), (231, " " * 10),
])

trailer_arquivo = line([
    (1, BANCO), (4, "9999"), (8, "9"), (9, " " * 9),
    (18, num(1, 6)), (24, num(7, 6)), (30, num(0, 6)), (36, " " * 205),
])

lines = [header_arquivo, header_lote, seg_a, seg_b, seg_c, trailer_lote, trailer_arquivo]
assert len(lines) == 7
for i, l in enumerate(lines):
    assert len(l) == 240, (i, len(l))
assert all(l.isascii() for l in lines)

os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, "w", newline="\r\n") as f:
    f.write("\n".join(lines) + "\n")
print("Gravado:", OUT)
for i, l in enumerate(lines):
    print(f"{i+1}: tipo={l[7]} lote={l[3:7]} len={len(l)}")
