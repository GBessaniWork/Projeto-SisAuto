"use client";

import { useState } from "react";

export default function CopiarTexto({ texto, rotulo }: { texto: string; rotulo: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      className="botao"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(texto);
          setOk(true);
        } catch {
          setOk(false);
        }
      }}
    >
      {ok ? "Copiado" : rotulo}
    </button>
  );
}
