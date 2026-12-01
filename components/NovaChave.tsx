"use client";

import { useState } from "react";
import { gerarChave } from "@/lib/acoes/chaves";

export default function NovaChave() {
  const [chave, setChave] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [gerando, setGerando] = useState(false);
  const [copiado, setCopiado] = useState(false);

  async function gerar() {
    setGerando(true);
    setErro(null);
    const r = await gerarChave();
    setGerando(false);
    if ("erro" in r) setErro(r.erro);
    else setChave(r.chave);
  }

  if (chave) {
    return (
      <div className="cartao" style={{ borderColor: "var(--verde, #1a7f37)" }}>
        <h2>Chave nova</h2>
        <p style={{ margin: 0 }}>Copie e mande para o Claude no chat. Ela não aparece de novo.</p>
        <input className="chave" readOnly value={chave} onFocus={(e) => e.currentTarget.select()} />
        <button
          type="button"
          className="botao"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(chave);
              setCopiado(true);
            } catch {
              setErro("Não consegui copiar. Segure o dedo na chave e copie.");
            }
          }}
        >
          {copiado ? "Copiada" : "Copiar chave"}
        </button>
        {erro && <p className="aviso">{erro}</p>}
      </div>
    );
  }
  return (
    <>
      <button type="button" className="botao" onClick={gerar} disabled={gerando}>
        {gerando ? "Gerando..." : "Gerar chave para o Claude"}
      </button>
      {erro && <p className="aviso">{erro}</p>}
    </>
  );
}
