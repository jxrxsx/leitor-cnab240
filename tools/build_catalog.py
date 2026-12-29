#!/usr/bin/env python3
"""Gera src/catalog.js a partir do manual CNAB 240 da FEBRABAN (PDF).

Uso:  python3 tools/build_catalog.py
Requer: pip install pypdf
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PDF = os.path.join(ROOT, "manual-cnab240-febraban-v11.0.pdf")
OUT = os.path.join(ROOT, "src", "catalog.js")

# ---------------------------------------------------------------- extração ---

def extract_text(pdf_path):
    from pypdf import PdfReader
    reader = PdfReader(pdf_path)
    chunks = []
    for idx, page in enumerate(reader.pages):
        chunks.append("\n===== PAGE %d =====\n" % (idx + 1))
        chunks.append(page.extract_text() or "")
    return "".join(chunks)


def fixtext(s):
    s = re.sub(r"-\s*\n\s*", "", s)
    s = re.sub(r"\s+", " ", s).strip()

    def joinsp(m):
        return m.group(0).replace(" ", "")

    s = re.sub(r"\b(?:[A-Za-zÀ-ÿ]\s){2,}[A-Za-zÀ-ÿ]\b", joinsp, s)
    s = s.replace("\u2013", "-").replace("\u2014", "-").replace("\u2018", "'").replace("\u2019", "'").replace("\u201c", '"').replace("\u201d", '"')
    return s


def extract_tables(text):
    lines = []
    for l in text.split("\n"):
        if (l.startswith("===== PAGE") or "Um sistema financeiro" in l
                or "é condição essencial" in l or "econômico, social" in l
                or l.startswith("Layout Padrão Febraban 240")):
            continue
        lines.append(l.rstrip())

    code_re = re.compile(r"^(\d{2}\.[0-9A-Za-z.]{1,8}?)\.?(?:\s+(.*))?$")
    tail_re = re.compile(
        r"^(?:(.*?)\s+)?(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})\s*([\d-]+)?\s+(Num|Alfa)\s*(.*?)\s*$")
    title_re = re.compile(r"^\s*(Registro (Header|Trailer|Detalhe|Inicial|Final|Saldo)[^\(]{0,120})")
    sec_re = re.compile(r"^\s*(3\.\d(?:\.\d)?)\s*[-\u2013\u2014]?\s*(.+?)\s*$")
    inline_title_re = re.compile(
        r"^\s*(3\.\d(?:\.\d)?)\s*[-\u2013\u2014]\s*(?P<desc>.+?)\s+"
        r"(?P<title>Registro (?:Header|Trailer|Detalhe|Inicial|Final|Saldo)[^\(]{0,120})\s*$")
    inline_code_re = re.compile(r"(?<=\s)(\d{2}\.[0-9A-Za-z]{1,8})(?=\s)")

    def expand_codes(raw_lines):
        """Separa linhas que trazem mais de um campo na mesma linha do PDF."""
        out = []
        for l in raw_lines:
            starts = [m.start() for m in inline_code_re.finditer(l)]
            if not starts or not code_re.match(l):
                out.append(l)
                continue
            prev = 0
            for pos in starts:
                out.append(l[prev:pos].rstrip())
                prev = pos
            out.append(l[prev:].rstrip())
        return out

    tables = []
    cur_table = None
    cur = None
    last_section = None
    just_section = False

    def flush():
        nonlocal cur
        if cur is not None and cur_table is not None:
            cur_table["rawfields"].append(cur)
        cur = None

    for l in expand_codes(lines):
        m = title_re.match(l)
        mi = None if m else inline_title_re.match(l)
        mcont = None
        if not m and not mi and just_section:
            mcont = re.search(r"(Registro (?:Header|Trailer|Detalhe|Inicial|Final|Saldo)[^\(]{0,120})", l)
        if m or mi or mcont:
            flush()
            if mi:
                last_section = fixtext(mi.group(1) + " - " + mi.group("desc"))
                title = mi.group("title")
            elif mcont:
                title = mcont.group(1)
            else:
                title = m.group(1)
            cur_table = {"title": fixtext(title), "section": last_section, "rawfields": []}
            tables.append(cur_table)
            just_section = False
            continue
        just_section = False
        ms = sec_re.match(l)
        flat = l.replace("\u2013", "-").replace("\u2014", "-")
        if ms and len(l) < 120 and not re.search(r"\d\s+\d\s+\d", l) and ms.group(2)[:1].isupper():
            last_section = fixtext(l)
            just_section = True
        mc = code_re.match(l) if cur_table is not None else None
        if mc:
            fc = mc.group(1)
            if re.match(r"^\d{2}\.[0-9A-Za-z.]+$", fc):
                if cur_table["rawfields"]:
                    blob = "\n".join(cur_table["rawfields"][-1]["raw"])
                    if re.search(r"\b240\s+(Num|Alfa)\b", blob):
                        cur = None
                        continue
                flush()
                cur = {"code": fc, "raw": [mc.group(2)] if mc.group(2) else []}
                continue
        if cur is not None:
            cur["raw"].append(l)
    flush()

    out = []
    for t in tables:
        fs = []
        for f in t["rawfields"]:
            tail = None
            name_parts, joined = [], []
            for ln in f["raw"]:
                st = ln.strip()
                mt = tail_re.match(st)
                if mt and tail is None:
                    de, ate, dig = int(mt.group(2)), int(mt.group(3)), int(mt.group(4))
                    if 1 <= de <= ate <= 240 and 1 <= dig <= ate - de + 1:
                        tail = mt
                        pre = (mt.group(1) or "").strip()
                        pre = re.sub(r"^\d{2}\.[0-9A-Za-z.]+\s*", "", pre)
                        name_parts = joined + ([pre] if pre else [])
                        joined = []
                        continue
                joined.append(ln)
            if not tail:
                continue
            label = fixtext(" ".join(name_parts)).strip(" -")
            desc_extra = fixtext(" ".join(joined))
            rest = (tail.group(7) or "").strip()
            dcode = ""
            mm = re.search(r"(\*?[A-Z][A-Z0-9]{1,5})\s*$", rest)
            dflt = rest
            if mm and (mm.group(1).startswith("*") or re.search(r"[A-Z]\d", mm.group(1))
                       or "_" in mm.group(1) or mm.group(1) == "CNAB"):
                dcode = mm.group(1).lstrip("*")
                dflt = rest[:mm.start()].strip()
            if not dcode:
                for ln in joined:
                    mm2 = re.match(r"^\*?([A-Z]{1,2}\d{2,3})\b", ln.strip())
                    if mm2:
                        dcode = mm2.group(1)
                        break
            dflt = dflt.strip().strip("'\"")
            fs.append({
                "code": f["code"], "label": label,
                "from": int(tail.group(2)), "to": int(tail.group(3)),
                "digits": int(tail.group(4)),
                "decimals": int(tail.group(5)) if (tail.group(5) or "").isdigit() else None,
                "type": tail.group(6), "default": dflt, "ref": dcode,
                "extra": desc_extra,
            })
        if fs:
            t["fields"] = fs
            out.append(t)
    return out


# ------------------------------------------------------------- saneamento ---

def sanitize(fields):
    """Ordena, remove sobreposições e preenche lacunas com campo genérico."""
    out = []
    prev = 0
    fields = sorted(fields, key=lambda f: (f["from"], f["to"]))
    for f in fields:
        if f["from"] <= prev:
            continue
        if f["from"] > prev + 1:
            out.append(gap(prev + 1, f["from"] - 1))
        out.append(f)
        prev = f["to"]
        if prev >= 240:
            break
    if prev < 240:
        out.append(gap(prev + 1, 240))
    return out


def gap(a, b):
    return {
        "code": "", "label": "Reservado (sem definição no layout)", "from": a, "to": b,
        "digits": b - a + 1, "decimals": None, "type": "Alfa", "default": "",
        "ref": "", "extra": "",
    }


def clean_default(d):
    d = re.sub(r"['\"\u2018\u2019\u201c\u201d]", "", d or "").strip()
    if d in ("Brancos", "brancos"):
        return "Brancos"
    return d


def slim(fields):
    return [
        {"code": f["code"], "label": f["label"], "from": f["from"], "to": f["to"],
         "digits": f["digits"], "decimals": f["decimals"], "type": f["type"],
         "default": clean_default(f["default"]), "ref": f["ref"]}
        for f in fields
    ]


# ---------------------------------------------------------------- montagem ---

SECTIONS = {
    "3.1.2": "Pagamentos (crédito em conta, cheque, OP, TED, Pix, autenticação)",
    "3.1.3": "Pagamento de Títulos de Cobrança e QR Code Pix",
    "3.1.4": "Pagamento de Tributos",
    "3.1.5": "Pagamento de Duplicatas",
    "3.2.2": "Títulos em Cobrança",
    "3.2.3": "Boleto de Pagamento Eletrônico",
    "3.2.4": "Alegação do Pagador",
    "3.3.2": "Extrato de Conta Corrente para Conciliação Bancária",
    "3.4.2": "Débito em Conta Corrente",
    "3.5.2": "Vendor",
    "3.6.2": "Custódia de Cheques",
    "3.7.2": "Extrato para Gestão de Caixa",
    "3.8.2": "Empréstimo por Consignação",
    "3.9.2": "Compror / Compror Rotativo",
}

SERVICE_SECTION = {
    "01": "3.2.2", "03": "3.2.3", "04": "3.3.2", "05": "3.4.2", "06": "3.6.2",
    "07": "3.7.2", "08": "3.8.2", "09": "3.8.2", "10": "3.1.2", "11": "3.8.2",
    "12": "3.8.2", "13": "3.8.2", "14": "3.1.4", "20": "3.1.2", "22": "3.1.4",
    "23": "3.1.2", "25": "3.9.2", "26": "3.9.2", "29": "3.2.4", "30": "3.1.2",
    "32": "3.1.2", "33": "3.1.2", "34": "3.1.2", "35": "3.1.5", "36": "3.1.5",
    "40": "3.5.2", "41": "3.5.2", "50": "3.1.2", "60": "3.1.2", "70": "3.1.2",
    "75": "3.1.2", "77": "3.1.2", "80": "3.1.2", "90": "3.1.2", "98": "3.1.2",
}
SERVICE_NAMES = {
    "01": "Cobrança", "03": "Boleto de Pagamento Eletrônico", "04": "Conciliação Bancária",
    "05": "Débitos", "06": "Custódia de Cheques", "07": "Gestão de Caixa",
    "08": "Consulta/Informação Margem", "09": "Averbação da Consignação/Retenção",
    "10": "Pagamento Dividendos", "11": "Manutenção da Consignação",
    "12": "Consignação de Parcelas", "13": "Glosa da Consignação (INSS)",
    "14": "Consulta de Tributos a pagar", "20": "Pagamento Fornecedor",
    "22": "Pagamento de Contas, Tributos e Impostos",
    "23": "Interoperabilidade entre Contas de Instituições de Pagamentos",
    "25": "Compror", "26": "Compror Rotativo", "29": "Alegação do Pagador",
    "30": "Pagamento Salários", "32": "Pagamento de honorários",
    "33": "Pagamento de bolsa auxílio", "34": "Pagamento de prebenda",
    "35": "Pagamento de Duplicata", "36": "Consulta de Duplicata", "40": "Vendor",
    "41": "Vendor a Termo", "50": "Pagamento Sinistros Segurados",
    "60": "Pagamento Despesas Viajante em Trânsito", "70": "Pagamento Autorizado",
    "75": "Pagamento Credenciados", "77": "Pagamento de Remuneração",
    "80": "Pagamento Representantes / Vendedores Autorizados",
    "90": "Pagamento Benefícios", "98": "Pagamentos Diversos",
}


def section_of(table):
    sec = (table.get("section") or "")
    m = re.match(r"(3\.\d\.\d)", sec)
    return m.group(1) if m else None


def seg_key_from_title(title):
    m = re.search(r"Segmento\s+([A-Z])(?:-(\d+))?", title)
    if m:
        return m.group(1) + ("-" + m.group(2) if m.group(2) else "")
    if "Saldo Inicial" in title:
        return "SALDO-INICIAL"
    if "Saldo Final" in title:
        return "SALDO-FINAL"
    return None


def main():
    if not os.path.exists(PDF):
        print("PDF não encontrado:", PDF)
        sys.exit(1)
    text = extract_text(PDF)
    tables = extract_tables(text)
    print("Tabelas extraídas:", len(tables))

    catalog = {
        "manual": "Layout Padrão FEBRABAN 240 posições",
        "version": "11.0",
        "date": "11/09/2026",
        "source": "manual-cnab240-febraban-v11.0.pdf",
        "services": SERVICE_NAMES,
        "sections": SECTIONS,
        "fileHeader": None,
        "fileTrailer": None,
        "lotHeader": {},
        "lotTrailer": {},
        "segments": {},
        "lotHeaderDefault": None,
        "lotTrailerDefault": None,
    }
    headers, trailers = {}, {}
    for t in tables:
        title = t["title"]
        sec = section_of(t)
        fields = sanitize(t["fields"])
        if title.startswith("Registro Header de Arquivo") and catalog["fileHeader"] is None:
            catalog["fileHeader"] = {"title": title, "fields": slim(fields)}
        elif title.startswith("Registro Trailer de Arquivo") and catalog["fileTrailer"] is None:
            catalog["fileTrailer"] = {"title": title, "fields": slim(fields)}
        elif title.startswith("Registro Header de Lote"):
            if sec:
                headers.setdefault(sec, {"title": title + " (" + SECTIONS.get(sec, sec) + ")", "fields": slim(fields)})
        elif title.startswith("Registro Trailer de Lote"):
            if sec:
                trailers.setdefault(sec, {"title": title + " (" + SECTIONS.get(sec, sec) + ")", "fields": slim(fields)})
        elif title.startswith("Registro Detalhe") or title.startswith("Registro Saldo"):
            key = seg_key_from_title(title)
            if not key:
                continue
            item = {"title": title, "section": sec,
                    "sectionName": SECTIONS.get(sec, sec or ""), "fields": slim(fields)}
            catalog["segments"].setdefault(key, []).append(item)

    catalog["lotHeaderDefault"] = headers.get("3.1.2") or next(iter(headers.values()), None)
    catalog["lotTrailerDefault"] = trailers.get("3.1.2") or next(iter(trailers.values()), None)
    catalog["lotHeader"] = headers
    catalog["lotTrailer"] = trailers

    # serviços -> seção (para o app escolher o layout do lote e dos segmentos)
    catalog["serviceSection"] = SERVICE_SECTION

    # ordena segmentos: seção preferida primeiro
    for key, arr in catalog["segments"].items():
        arr.sort(key=lambda it: (it["section"] != "3.1.2",))

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    body = json.dumps(catalog, ensure_ascii=False, indent=1)
    with open(OUT, "w") as f:
        f.write("// Gerado automaticamente por tools/build_catalog.py a partir do manual FEBRABAN V11.0.\n")
        f.write("// Não edite à mão. Fonte: %s (%s, %s)\n" % (catalog["source"], catalog["version"], catalog["date"]))
        f.write("const CNAB_CATALOG = ")
        f.write(body)
        f.write(";\nexport default CNAB_CATALOG;\n")

    nfields = 0
    for coll in (catalog["fileHeader"], catalog["fileTrailer"]):
        nfields += len(coll["fields"]) if coll else 0
    for coll in (catalog["lotHeader"], catalog["lotTrailer"]):
        nfields += sum(len(v["fields"]) for v in coll.values())
    for arr in catalog["segments"].values():
        nfields += sum(len(iv["fields"]) for iv in arr)
    print("Lotes (header):", len(catalog["lotHeader"]), "| Lotes (trailer):", len(catalog["lotTrailer"]))
    print("Segmentos:", len(catalog["segments"]), "| Campos:", nfields)
    print("Gravado:", OUT)


if __name__ == "__main__":
    main()
