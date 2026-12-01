import { chamar, chaveDoPedido, preflight, resposta } from "@/lib/porta";

// Porta de entrada do Claude: marca como faturado o pedido com esse número do portal e guarda a nota.
//
// POST /api/pedidos/faturado   Authorization: Bearer <chave>   corpo JSON:
//   { "pedido": "2296591", "nota": "567999", "emitida": "2026-12-01", "valor": 1249.12, "transportadora": "..." }
//   (emitida, valor e transportadora são opcionais)

export function OPTIONS() {
  return preflight();
}

export async function POST(req: Request) {
  const chave = chaveDoPedido(req);
  if (!chave) return resposta({ erro: "Falta a chave de acesso (Authorization: Bearer ...)." }, 401);
  let d: Record<string, unknown>;
  try {
    d = await req.json();
  } catch {
    return resposta({ erro: "Envie JSON com pedido e nota." }, 400);
  }
  const pedido = String(d.pedido ?? "").trim();
  const nota = String(d.nota ?? "").trim();
  if (!/^\d{5,9}$/.test(pedido)) return resposta({ erro: "Falta o número do pedido do portal (só dígitos)." }, 400);
  if (!/^\d{1,12}$/.test(nota)) return resposta({ erro: "Falta o número da nota (só dígitos)." }, 400);
  const emitida = typeof d.emitida === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d.emitida) ? d.emitida : null;
  const valor = typeof d.valor === "number" && Number.isFinite(d.valor) ? d.valor : null;
  const transportadora = typeof d.transportadora === "string" && d.transportadora.trim() ? d.transportadora.trim() : null;

  const r = await chamar<{ achou: boolean; pedido_id?: string; status_anterior?: string }>("api_marcar_faturado", {
    chave,
    numero_pedido: pedido,
    nota,
    emitida,
    valor,
    transportadora,
  });
  if ("erro" in r) return resposta({ erro: r.erro }, r.status);
  if (!r.dados.achou) return resposta({ achou: false, aviso: `Pedido ${pedido} não está no sistema.` });
  return resposta({
    achou: true,
    pedidoId: r.dados.pedido_id,
    statusAnterior: r.dados.status_anterior,
    link: new URL(`/pedidos/${r.dados.pedido_id}`, req.url).toString(),
  });
}
