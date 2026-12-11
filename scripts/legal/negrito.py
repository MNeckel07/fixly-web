"""Trechos em negrito (fonte *-Bold) de cada PDF → legal/<Nome>.bold.json. Uso: python3 -I negrito.py <pasta-dos-pdfs>"""
import json, sys
from pypdf import PdfReader
pasta = sys.argv[1]
for n in ["Termos_de_Uso", "Politica_de_Privacidade", "Politica_de_Cancelamento", "Regulamento_Selo"]:
    runs = []
    for pg in PdfReader(f"{pasta}/FIXly_{n}.pdf").pages:
        pg.extract_text(visitor_text=lambda t, cm, tm, fd, fs: runs.append((("bold" in ((fd or {}).get("/BaseFont", "") or "").lower()), t)))
    out, acc = [], ""
    for b, t in runs:
        if b:
            acc += t
        else:
            if acc.strip():
                out.append(acc)
            acc = ""
    if acc.strip():
        out.append(acc)
    json.dump(out, open(f"legal/{n}.bold.json", "w"), ensure_ascii=False)
