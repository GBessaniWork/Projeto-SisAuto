"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { totalComDesconto } from "@/lib/regras";
import { supabaseServidor } from "@/lib/supabase/server";
import { PROXIMO_STATUS, type ItemPedido, type StatusPedido } from "@/lib/tipos";

export type DadosPedido = {
  id?: string;
  clienteId: string;
  filialId: string | null;
  formaPagamento: string | null;
  prazo: string | null;
  desconto: number;
  observacoes: string | null;
  itens: ItemPedido[];
};

async function banco() {
  const db = await supabaseServidor();
  if (!db) throw new Error("Entre com sua conta para salvar pedidos.");
  return db;
}

export async function salvarPedido(d: DadosPedido): Promise<{ erro?: string }> {
  const db = await banco();
  const itens = d.itens.filter((i) => i.codigo.trim() && i.quantidade > 0);
  if (!d.clienteId) return { erro: "Escolha o cliente." };
  if (itens.length === 0) return { erro: "Adicione pelo menos um item com código e quantidade." };

  const campos = {
    cliente_id: d.clienteId,
    filial_id: d.filialId || null,
    forma_pagamento: d.formaPagamento || null,
    prazo: d.prazo || null,
    desconto: d.desconto || 0,
    observacoes: d.observacoes || null,
    valor_total: totalComDesconto(itens, d.desconto || 0),
    atualizado_em: new Date().toISOString(),
  };

  let id = d.id;
  if (id) {
    const { error } = await db.from("pedidos").update(campos).eq("id", id);
    if (error) return { erro: error.message };
    const { error: e2 } = await db.from("itens_pedido").delete().eq("pedido_id", id);
    if (e2) return { erro: e2.message };
  } else {
    const { data, error } = await db.from("pedidos").insert(campos).select("id").single();
    if (error) return { erro: error.message };
    id = data.id as string;
    await db.from("historico_status").insert({ pedido_id: id, status: "rascunho" });
  }

  const { error: e3 } = await db.from("itens_pedido").insert(
    itens.map((i) => ({
      pedido_id: id,
      codigo: i.codigo.trim(),
      descricao: i.descricao?.trim() || null,
      cor: i.cor?.trim() || null,
      quantidade: i.quantidade,
      unidade: i.unidade?.trim() || null,
      preco_unitario: i.precoUnitario,
    })),
  );
  if (e3) return { erro: e3.message };

  revalidatePath("/");
  redirect(`/pedidos/${id}`);
}

// Avança o pedido para o próximo status do fluxo, guardando nº do portal ou da nota quando vier.
export async function avancarStatus(f: FormData) {
  const db = await banco();
  const id = String(f.get("id"));
  const atual = String(f.get("status")) as StatusPedido;
  const novo = PROXIMO_STATUS[atual];
  if (!novo) return;

  const numeroPortal = String(f.get("numero_fabrica") ?? "").trim();
  const numeroNota = String(f.get("nota") ?? "").trim();

  const mudancas: Record<string, unknown> = { status: novo, atualizado_em: new Date().toISOString() };
  if (numeroPortal) mudancas.numero_fabrica = numeroPortal;
  const { error } = await db.from("pedidos").update(mudancas).eq("id", id);
  if (error) throw error;

  if (numeroNota) {
    await db.from("notas_fiscais").insert({ pedido_id: id, numero: numeroNota });
  }
  await db.from("historico_status").insert({ pedido_id: id, status: novo });
  revalidatePath("/");
  revalidatePath(`/pedidos/${id}`);
}

export async function cancelarPedido(f: FormData) {
  const db = await banco();
  const id = String(f.get("id"));
  const { error } = await db.from("pedidos").update({ status: "cancelado" }).eq("id", id);
  if (error) throw error;
  await db.from("historico_status").insert({ pedido_id: id, status: "cancelado" });
  revalidatePath("/");
  revalidatePath(`/pedidos/${id}`);
}
