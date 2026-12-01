"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supabaseServidor } from "@/lib/supabase/server";

function t(f: FormData, k: string): string | null {
  const v = String(f.get(k) ?? "").trim();
  return v || null;
}

export async function salvarCliente(f: FormData) {
  const db = await supabaseServidor();
  if (!db) redirect("/clientes");
  const id = t(f, "id");
  const campos = {
    empresa: t(f, "empresa") ?? "",
    contato: t(f, "contato"),
    telefone: t(f, "telefone"),
    cnpj: t(f, "cnpj"),
    desconto: Number((t(f, "desconto") ?? "0").replace(",", ".")) || 0,
    prazo: t(f, "prazo"),
    forma_pagamento: t(f, "forma_pagamento"),
    observacoes: t(f, "observacoes"),
  };
  let clienteId = id;
  if (id) {
    const { error } = await db.from("clientes").update(campos).eq("id", id);
    if (error) throw error;
  } else {
    const { data, error } = await db.from("clientes").insert(campos).select("id").single();
    if (error) throw error;
    clienteId = data.id;
  }
  // Lista de desejos: um artigo por linha.
  const desejos = String(f.get("desejos") ?? "")
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  await db.from("lista_desejos").delete().eq("cliente_id", clienteId!);
  if (desejos.length) {
    const { error } = await db.from("lista_desejos").insert(desejos.map((artigo) => ({ cliente_id: clienteId, artigo })));
    if (error) throw error;
  }
  revalidatePath("/clientes");
  redirect(`/clientes/${clienteId}`);
}
