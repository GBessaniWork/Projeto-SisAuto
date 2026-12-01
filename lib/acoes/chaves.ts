"use server";

import { createHash, randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { supabaseServidor } from "@/lib/supabase/server";

// Gera uma chave nova. Ela só aparece agora: no banco fica só o "resumo" (sha256) dela.
export async function gerarChave(): Promise<{ chave: string } | { erro: string }> {
  const db = await supabaseServidor();
  if (!db) return { erro: "Entre com sua conta para gerar a chave." };
  const chave = `mp_${randomBytes(24).toString("base64url")}`;
  const hash = createHash("sha256").update(chave, "utf8").digest("hex");
  const { error } = await db.from("chaves_acesso").insert({ hash, final: chave.slice(-4) });
  if (error) return { erro: "Não consegui gerar a chave. Rodou o passo do banco?" };
  revalidatePath("/acesso");
  return { chave };
}

export async function apagarChave(f: FormData) {
  const db = await supabaseServidor();
  if (!db) return;
  await db.from("chaves_acesso").delete().eq("id", String(f.get("id")));
  revalidatePath("/acesso");
}
