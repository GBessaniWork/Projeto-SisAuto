import { clientesDemo, pedidosDemo } from "./demo";
import { supabaseConfigurado, supabaseServidor } from "./supabase/server";
import type { Cliente, Filial, Pedido, PedidoDetalhe, StatusPedido } from "./tipos";

function falhou(onde: string, e: { message: string; code?: string }): never {
  console.error(`[sisauto] ${onde}:`, e.code, e.message);
  throw new Error(`${onde}: ${e.message}`);
}

// Valor final faturado: soma das notas que têm valor. Sem nenhum valor de nota, null.
function somaNotas(notas: { valor: number | string | null }[]): number | null {
  const com = notas.filter((n) => n.valor != null);
  if (com.length === 0) return null;
  return Math.round(com.reduce((s, n) => s + Number(n.valor), 0) * 100) / 100;
}

// Data de faturamento do pedido: a da nota mais recente que tem data.
function dataFaturamento(notas: { emitida_em?: string | null }[]): string | null {
  const datas = notas.map((n) => n.emitida_em).filter((d): d is string => !!d).sort();
  return datas.at(-1) ?? null;
}

export function modoDemo(): boolean {
  return !supabaseConfigurado();
}

export async function listarClientes(): Promise<Cliente[]> {
  const db = await supabaseServidor();
  if (!db) return clientesDemo;
  const { data, error } = await db
    .from("clientes")
    .select("id, empresa, contato, telefone, cnpj, desconto, prazo, forma_pagamento, observacoes, lista_desejos(artigo)")
    .order("contato");
  if (error) falhou("consulta", error);
  return (data ?? []).map((c) => ({
    id: c.id,
    empresa: c.empresa,
    contato: c.contato,
    telefone: c.telefone,
    cnpj: c.cnpj,
    desconto: Number(c.desconto),
    prazo: c.prazo,
    formaPagamento: c.forma_pagamento,
    observacoes: c.observacoes,
    desejos: (c.lista_desejos ?? []).map((d: { artigo: string }) => d.artigo),
  }));
}

export async function listarPedidos(): Promise<Pedido[]> {
  const db = await supabaseServidor();
  if (!db) return pedidosDemo;
  const { data, error } = await db
    .from("pedidos")
    .select("id, numero_fabrica, cliente_id, forma_pagamento, prazo, desconto, valor_total, status, comissao_percentual, criado_em, filiais(nome), notas_fiscais(numero, valor, emitida_em)")
    .order("criado_em", { ascending: false });
  if (error) falhou("consulta", error);
  return (data ?? []).map((p) => {
    const filial = p.filiais as unknown as { nome: string } | null;
    const notas = (p.notas_fiscais ?? []) as { id?: string; numero: string; valor: number | string | null; emitida_em?: string | null }[];
    return {
      id: p.id,
      numeroFabrica: p.numero_fabrica,
      clienteId: p.cliente_id,
      filial: filial?.nome ?? null,
      formaPagamento: p.forma_pagamento,
      prazo: p.prazo,
      desconto: Number(p.desconto),
      valorTotal: Number(p.valor_total),
      status: p.status as StatusPedido,
      comissaoPercentual: p.comissao_percentual == null ? null : Number(p.comissao_percentual),
      criadoEm: p.criado_em,
      notaFiscal: notas.at(-1)?.numero ?? null,
      valorFaturado: somaNotas(notas),
      faturadoEm: dataFaturamento(notas),
    };
  });
}

const filiaisDemo: Filial[] = [
  { id: "matriz", nome: "Matriz", minimoTabelaCheia: 3000, minimoComDesconto: 6000 },
  { id: "es", nome: "Filial ES", minimoTabelaCheia: 3000, minimoComDesconto: 6000 },
  { id: "sc", nome: "Filial SC", minimoTabelaCheia: 3000, minimoComDesconto: 6000 },
];

// Garante que a Eurotextil e as três filiais existam para quem está logado.
export async function listarFiliais(): Promise<Filial[]> {
  const db = await supabaseServidor();
  if (!db) return filiaisDemo;
  const ler = async () => {
    const { data, error } = await db
      .from("filiais")
      .select("id, nome, minimo_tabela_cheia, minimo_com_desconto")
      .order("nome");
    if (error) falhou("consulta", error);
    return data ?? [];
  };
  let linhas = await ler();
  if (linhas.length === 0) {
    const { data: fab, error } = await db
      .from("fabricas")
      .insert({ nome: "Eurotextil" })
      .select("id")
      .single();
    if (error) falhou("consulta", error);
    const { error: e2 } = await db.from("filiais").insert(
      filiaisDemo.map((f) => ({
        fabrica_id: fab.id,
        nome: f.nome,
        minimo_tabela_cheia: f.minimoTabelaCheia,
        minimo_com_desconto: f.minimoComDesconto,
      })),
    );
    if (e2) throw e2;
    linhas = await ler();
  }
  return linhas.map((f) => ({
    id: f.id,
    nome: f.nome,
    minimoTabelaCheia: f.minimo_tabela_cheia == null ? null : Number(f.minimo_tabela_cheia),
    minimoComDesconto: f.minimo_com_desconto == null ? null : Number(f.minimo_com_desconto),
  }));
}

export async function buscarPedido(id: string): Promise<PedidoDetalhe | null> {
  const db = await supabaseServidor();
  if (!db) {
    const p = pedidosDemo.find((x) => x.id === id);
    return p ? { ...p, filialId: null, observacoes: null, itens: [], notas: p.notaFiscal ? [{ id: "demo", numero: p.notaFiscal, valor: p.valorFaturado, emitidaEm: p.faturadoEm }] : [] } : null;
  }
  const { data: p, error } = await db
    .from("pedidos")
    .select("id, numero_fabrica, cliente_id, filial_id, forma_pagamento, prazo, desconto, valor_total, status, comissao_percentual, criado_em, observacoes, filiais(nome), notas_fiscais(id, numero, valor, emitida_em), itens_pedido(id, codigo, descricao, cor, quantidade, unidade, preco_unitario)")
    .eq("id", id)
    .maybeSingle();
  if (error) falhou("consulta", error);
  if (!p) return null;
  const filial = p.filiais as unknown as { nome: string } | null;
  const notas = (p.notas_fiscais ?? []) as { id?: string; numero: string; valor: number | string | null; emitida_em?: string | null }[];
  const itens = (p.itens_pedido ?? []) as {
    id: string; codigo: string; descricao: string | null; cor: string | null;
    quantidade: number; unidade: string | null; preco_unitario: number;
  }[];
  return {
    id: p.id,
    numeroFabrica: p.numero_fabrica,
    clienteId: p.cliente_id,
    filialId: p.filial_id,
    filial: filial?.nome ?? null,
    formaPagamento: p.forma_pagamento,
    prazo: p.prazo,
    desconto: Number(p.desconto),
    valorTotal: Number(p.valor_total),
    status: p.status as StatusPedido,
    comissaoPercentual: p.comissao_percentual == null ? null : Number(p.comissao_percentual),
    criadoEm: p.criado_em,
    notaFiscal: notas.at(-1)?.numero ?? null,
    valorFaturado: somaNotas(notas),
    faturadoEm: dataFaturamento(notas),
    notas: notas.map((n) => ({ id: n.id!, numero: n.numero, valor: n.valor == null ? null : Number(n.valor), emitidaEm: n.emitida_em ?? null })),
    observacoes: p.observacoes,
    itens: itens.map((i) => ({
      id: i.id,
      codigo: i.codigo,
      descricao: i.descricao,
      cor: i.cor,
      quantidade: Number(i.quantidade),
      unidade: i.unidade,
      precoUnitario: Number(i.preco_unitario),
    })),
  };
}
