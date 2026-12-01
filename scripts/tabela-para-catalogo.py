"""Converte a tabela de preços da Eurotextil (texto do PDF do portal) no catálogo do sistema.

Entrada: data/tabela-precos-eurotextil.txt, uma linha por item:
  código|descrição|qtd. mínima|des/cor|IPI|UN|preço|filiais
Saída: lib/catalogo-eurotextil.json

Uso: python3 scripts/tabela-para-catalogo.py 01/12/2026
"""
import json, sys

UNIDADE = {"MT": "m", "KG": "kg", "UN": "peça"}
data = sys.argv[1] if len(sys.argv) > 1 else ""


def num(v):
    return float(v.replace(".", "").replace(",", ".")) if v else None


artigos = {}
for linha in open("data/tabela-precos-eurotextil.txt", encoding="utf-8"):
    linha = linha.rstrip("\n")
    if not linha:
        continue
    cod, desc, qmin, descor, ipi, un, preco, emp = (linha.split("|") + [""] * 8)[:8]
    filiais = [f for f in emp.split(",") if f]
    a = artigos.setdefault(cod, {
        "codigo": cod, "descricao": desc.strip(), "unidade": UNIDADE.get(un, un.lower()),
        "preco": None, "ipi": num(ipi), "filiais": [], "faixas": [],
    })
    a["filiais"] = sorted(set(a["filiais"]) | set(filiais))
    if qmin:
        faixa = {"minimo": num(qmin), "cores": descor, "preco": num(preco)}
        if faixa not in a["faixas"]:
            a["faixas"].append(faixa)
    elif a["preco"] is None:
        a["preco"] = num(preco)

lista = sorted(artigos.values(), key=lambda a: a["descricao"])
for a in lista:
    if a["preco"] is None and a["faixas"]:
        a["preco"] = a["faixas"][0]["preco"]
json.dump({"atualizadaEm": data, "artigos": lista}, open("lib/catalogo-eurotextil.json", "w", encoding="utf-8"),
          ensure_ascii=False, indent=0)
print(len(lista), "artigos")
