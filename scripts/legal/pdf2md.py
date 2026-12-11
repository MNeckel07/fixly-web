import json, re, sys

def norm(s):
    return re.sub(r"\s+", " ", s.replace("**", "")).strip()

def conv(nome):
    L = json.load(open(f"legal/{nome}.json"))
    bold = set(norm(b) for b in json.load(open(f"legal/{nome}.bold.json")))
    for l in L:
        l["t"] = l["t"].replace("**", "")
        l["b"] = norm(l["t"]) in bold
        l["n"] = norm(l["t"])
    L = [l for l in L if l["n"]]
    # ordem: página, y desc, x asc
    L.sort(key=lambda l: (l["p"], -round(l["y"]), l["x"]))
    out = []
    head = []
    i = 0
    # cabeçalho: tudo antes do primeiro título "1."
    while i < len(L) and not re.match(r"^1\.\s", L[i]["n"]):
        head.append(L[i]["n"]); i += 1
    para = None  # dict(kind, text, bold, y, p)

    def flush():
        nonlocal para
        if para:
            t = para["text"].strip()
            if para["bold"]:
                t = f"**{t}**"
            out.append(("- " if para["kind"] == "li" else "") + t)
            out.append("")
        para = None

    tabela = None
    while i < len(L):
        l = L[i]
        s = l["s"]
        if s >= 15.5:
            flush(); out.append("## " + l["n"]); out.append(""); i += 1; continue
        if 12.5 < s < 15.5:
            flush(); out.append("### " + l["n"]); out.append(""); i += 1; continue
        # tabela: linha fora da margem 72 que não é marcador nem continuação de marcador
        if l["x"] > 74 and not l["n"].startswith("•") and not (para and para["kind"] == "li" and abs(l["x"] - para["xc"]) < 3):
            flush()
            j = i
            rows = []
            while j < len(L) and (L[j]["x"] > 74 or L[j]["n"] in ("",)) and L[j]["s"] < 12.5:
                rows.append(L[j]); j += 1
            out.append(tabela_md(rows)); out.append("")
            i = j; continue
        if l["n"].startswith("•"):
            flush()
            para = {"kind": "li", "text": l["n"][1:].strip(), "bold": l["b"], "y": l["y"], "p": l["p"], "xc": None}
            i += 1
            if i < len(L) and not L[i]["n"].startswith("•") and L[i]["x"] > 74 and L[i]["s"] < 12.5:
                para["xc"] = L[i]["x"]
            continue
        # corpo
        if para and para["kind"] == "li" and para["xc"] is not None and abs(l["x"] - para["xc"]) < 3:
            para["text"] += " " + l["n"]; para["y"] = l["y"]; para["p"] = l["p"]; para["bold"] = para["bold"] and l["b"]; i += 1; continue
        if para and para["kind"] == "p":
            gap = (para["y"] - l["y"]) if l["p"] == para["p"] else None
            mesma = (gap is not None and gap < 16.5) or (gap is None and not re.search(r"[.:;]$", para["text"]))
            if mesma and para["bold"] == l["b"]:
                para["text"] += " " + l["n"]; para["y"] = l["y"]; para["p"] = l["p"]; i += 1; continue
            if mesma and not para["bold"] and l["b"]:
                pass
        flush()
        para = {"kind": "p", "text": l["n"], "bold": l["b"], "y": l["y"], "p": l["p"]}
        i += 1
    flush()
    return head, "\n".join(out)

def tabela_md(rows):
    # colunas pelas posições x da primeira linha (cabeçalho)
    y0 = rows[0]["y"]; p0 = rows[0]["p"]
    cols = sorted(set(round(r["x"]) for r in rows if r["p"] == p0 and abs(r["y"] - y0) < 1))
    def col(x):
        return min(range(len(cols)), key=lambda k: abs(cols[k] - x))
    # linhas da tabela: agrupa por (página, y) e quebra linha de tabela quando o salto > 17
    ys = sorted(set((r["p"], round(r["y"])) for r in rows), key=lambda t: (t[0], -t[1]))
    grupos = []
    prev = None
    for p, y in ys:
        if prev is None or p != prev[0] or (prev[1] - y) > 17:
            grupos.append([])
        grupos[-1].append((p, y)); prev = (p, y)
    tab = []
    for g in grupos:
        cel = [""] * len(cols)
        for p, y in g:
            for r in rows:
                if r["p"] == p and round(r["y"]) == y:
                    k = col(r["x"])
                    cel[k] = (cel[k] + " " + r["n"]).strip()
        tab.append(cel)
    # cabeçalho repetido na página seguinte: remove
    hdr = tab[0]
    corpo = [r for r in tab[1:] if r != hdr]
    md = "| " + " | ".join(hdr) + " |\n|" + "---|" * len(hdr) + "\n"
    md += "\n".join("| " + " | ".join(c) + " |" for c in corpo)
    return md

for nome, slug in [("Termos_de_Uso", "termos"), ("Politica_de_Privacidade", "privacidade"), ("Politica_de_Cancelamento", "cancelamento"), ("Regulamento_Selo", "selo")]:
    head, md = conv(nome)
    open(f"legal/{slug}.md", "w").write("<!-- " + " | ".join(head) + " -->\n\n" + md + "\n")
    print(slug, head, len(md))
