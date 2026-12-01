"use server";

import { lerPrevia, type Previa } from "@/lib/previa";

// Recebe o PDF da prévia do portal e devolve os dados do pedido.
export async function importarPrevia(f: FormData): Promise<Previa | { erro: string }> {
  const arquivo = f.get("pdf");
  if (!(arquivo instanceof File) || arquivo.size === 0) return { erro: "Escolha o PDF da prévia." };
  if (arquivo.size > 5_000_000) return { erro: "PDF grande demais." };
  try {
    const previa = lerPrevia(Buffer.from(await arquivo.arrayBuffer()));
    if (!previa.itens.length) return { erro: "Não achei itens nesse PDF. Ele é a prévia do pedido do portal?" };
    return previa;
  } catch {
    return { erro: "Não consegui ler esse PDF." };
  }
}
