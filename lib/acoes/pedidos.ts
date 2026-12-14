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
    await db.from("notas_fiscais").insert({ pedido_id: id, numero: numeroNota, valor: lerValor(f.get("valor")), emitida_em: lerData(f.get("emitida")) ?? hoje() });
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

// "1.234,56", "1234,56" ou "1234.56" -> 1234.56. Vazio ou inválido -> null.
function lerValor(v: FormDataEntryValue | null): number | null {
  let t = String(v ?? "").replace(/[R$\s]/g, "");
  if (!t) return null;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

// "2026-12-08" (campo de data) ou "08/12/2026" -> "2026-12-08". Vazio ou inválido -> null.
function lerData(v: FormDataEntryValue | null): string | null {
  const t = String(v ?? "").trim();
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
}

// Hoje no horário de Brasília (AAAA-MM-DD).
function hoje(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

// Guarda o valor final de uma nota do pedido (o que a Euro faturou de verdade).
// Com nota_id atualiza a nota; sem, cria uma nota nova com o número informado.
export async function salvarNota(f: FormData) {
  const db = await banco();
  const pedidoId = String(f.get("pedido_id"));
  const notaId = String(f.get("nota_id") ?? "").trim();
  const numero = String(f.get("numero") ?? "").replace(/\D/g, "");
  const valor = lerValor(f.get("valor"));
  const emitida = lerData(f.get("emitida"));
  if (notaId) {
    const mudancas: Record<string, unknown> = { valor };
    if (numero) mudancas.numero = numero;
    if (emitida) mudancas.emitida_em = emitida;
    const { error } = await db.from("notas_fiscais").update(mudancas).eq("id", notaId).eq("pedido_id", pedidoId);
    if (error) throw error;
  } else if (numero) {
    const { error } = await db.from("notas_fiscais").insert({ pedido_id: pedidoId, numero, valor, emitida_em: emitida ?? hoje() });
    if (error) throw error;
  }
  revalidatePath("/");
  revalidatePath("/comissao");
  revalidatePath(`/pedidos/${pedidoId}`);
}

// Muda o % de comissão do pedido (ex.: 1 para tabela cheia, 0,65 com desconto). Vazio volta para a regra.
export async function salvarPercentual(f: FormData) {
  const db = await banco();
  const id = String(f.get("pedido_id"));
  const t = String(f.get("percentual") ?? "").replace(",", ".").replace("%", "").trim();
  const n = t === "" ? null : Number(t);
  if (n != null && (!Number.isFinite(n) || n < 0 || n > 20)) throw new Error("Percentual inválido.");
  const { error } = await db.from("pedidos").update({ comissao_percentual: n }).eq("id", id);
  if (error) throw error;
  revalidatePath("/comissao");
  revalidatePath(`/pedidos/${id}`);
}
