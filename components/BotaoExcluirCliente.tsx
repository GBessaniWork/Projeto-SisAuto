"use client";

import { useState, useTransition } from "react";
import { excluirCliente } from "@/lib/acoes/clientes";

export default function BotaoExcluirCliente({ id, nome }: { id: string; nome: string }) {
  const [erro, setErro] = useState<string | null>(null);
  const [excluindo, iniciar] = useTransition();
  return (
    <>
      <button
        type="button"
        className="botao-perigo"
        disabled={excluindo}
        onClick={() => {
          if (!window.confirm(`Excluir o cliente ${nome}? Isso não pode ser desfeito.`)) return;
          setErro(null);
          iniciar(async () => {
            const r = await excluirCliente(id);
            if (r?.erro) setErro(r.erro);
          });
        }}
      >
        {excluindo ? "Excluindo…" : "Excluir cliente"}
      </button>
      {erro && <p className="aviso" style={{ margin: 0 }}>{erro}</p>}
    </>
  );
}
