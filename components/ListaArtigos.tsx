"use client";

import { useMemo, useState } from "react";
import { buscarArtigos, ondeFica, textoFaixa } from "@/lib/catalogo";
import { precoComDesconto, reais } from "@/lib/regras";

export default function ListaArtigos() {
  const [termo, setTermo] = useState("");
  const [desconto, setDesconto] = useState("10");
  const lista = useMemo(() => buscarArtigos(termo), [termo]);
  const desc = Number(desconto.replace(",", ".")) || 0;

  return (
    <>
      <div className="cartao" style={{ gap: 10 }}>
        <label className="campo">
          Buscar por código ou nome
          <input type="search" value={termo} onChange={(e) => setTermo(e.target.value)} placeholder="Ex.: 3886, felpudo, oxford 3,00" autoFocus />
        </label>
        <label className="campo" style={{ maxWidth: 200 }}>
          Mostrar preço com desconto (%)
          <input inputMode="decimal" value={desconto} onChange={(e) => setDesconto(e.target.value)} />
        </label>
        <span className="detalhe">{lista.length} artigo(s)</span>
      </div>
      <div className="lista">
        {lista.slice(0, 200).map((a) => (
          <div key={a.codigo} className="cartao">
            <div className="linha">
              <span className="nome">{a.codigo}</span>
              <span className="valor">{a.preco != null ? `${reais(a.preco)}/${a.unidade}` : "—"}</span>
            </div>
            <div>{a.descricao}</div>
            <div className="detalhe">
              Fica em: {ondeFica(a)}
              {desc > 0 && a.preco != null && ` · com ${desconto}%: ${reais(precoComDesconto(a.preco, desc))}`}
              {a.ipi ? ` · IPI ${String(a.ipi).replace(".", ",")}%` : ""}
            </div>
            {a.faixas.map((f, i) => (
              <div key={i} className="detalhe">
                {textoFaixa(f, a.unidade)}: {f.preco != null ? reais(f.preco) : "—"}
              </div>
            ))}
          </div>
        ))}
      </div>
      {lista.length > 200 && <p className="detalhe">Mostrando 200. Digite mais para filtrar.</p>}
    </>
  );
}
