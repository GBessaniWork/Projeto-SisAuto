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

// Exclui o cliente e a lista de desejos dele. Cliente com pedido não é excluído, para não perder o histórico.
export async function excluirCliente(id: string): Promise<{ erro: string } | void> {
  const db = await supabaseServidor();
  if (!db) return { erro: "Sem conexão com o banco." };
  const { count, error: e1 } = await db.from("pedidos").select("id", { count: "exact", head: true }).eq("cliente_id", id);
  if (e1) return { erro: "Não consegui verificar os pedidos desse cliente." };
  if (count) {
    return { erro: `Esse cliente tem ${count} pedido(s). Cancele ou passe os pedidos para outro cliente antes de excluir.` };
  }
  await db.from("lista_desejos").delete().eq("cliente_id", id);
  const { error } = await db.from("clientes").delete().eq("id", id);
  if (error) return { erro: "Não consegui excluir o cliente." };
  revalidatePath("/clientes");
  redirect("/clientes");
}

export type NovoClientePrevia = {
  empresa: string;
  cnpj: string | null;
  telefone: string | null;
  prazo: string | null;
  formaPagamento: string | null;
  desconto: number;
  observacoes: string | null;
};

// Cadastra o cliente com os dados do PDF da prévia. Se o CNPJ já existe, devolve o cliente que já está lá.
export async function cadastrarClienteDaPrevia(
  d: NovoClientePrevia,
): Promise<{ id: string; empresa: string; contato: string | null; desconto: number; prazo: string | null; formaPagamento: string | null; observacoes: string | null } | { erro: string }> {
  const db = await supabaseServidor();
  if (!db) return { erro: "Para cadastrar, entre com sua conta." };
  if (d.cnpj) {
    const { data: ja } = await db.from("clientes").select("id, empresa, contato, desconto, prazo, forma_pagamento, observacoes").eq("cnpj", d.cnpj).maybeSingle();
    if (ja) return { id: ja.id, empresa: ja.empresa, contato: ja.contato, desconto: Number(ja.desconto), prazo: ja.prazo, formaPagamento: ja.forma_pagamento, observacoes: ja.observacoes };
  }
  const { data, error } = await db
    .from("clientes")
    .insert({
      empresa: d.empresa,
      cnpj: d.cnpj,
      telefone: d.telefone,
      prazo: d.prazo,
      forma_pagamento: d.formaPagamento,
      desconto: d.desconto,
      observacoes: d.observacoes,
    })
    .select("id")
    .single();
  if (error) return { erro: "Não consegui cadastrar o cliente." };
  revalidatePath("/clientes");
  return { id: data.id, empresa: d.empresa, contato: null, desconto: d.desconto, prazo: d.prazo, formaPagamento: d.formaPagamento, observacoes: d.observacoes };
}
