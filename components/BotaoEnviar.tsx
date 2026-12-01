"use client";

import { useFormStatus } from "react-dom";

// Botão que trava depois do primeiro toque, para não salvar duas vezes.
export default function BotaoEnviar({ texto, enviando, className = "botao", style }: { texto: string; enviando: string; className?: string; style?: React.CSSProperties }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} style={style} disabled={pending}>
      {pending ? enviando : texto}
    </button>
  );
}
