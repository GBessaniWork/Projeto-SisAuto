import { chamar, chaveDoPedido, preflight, resposta } from "@/lib/porta";

// GET /api/clientes   Authorization: Bearer <chave>: lista os clientes (id, empresa, contato, CNPJ, desconto, prazo).
export function OPTIONS() {
  return preflight();
}

export async function GET(req: Request) {
  const chave = chaveDoPedido(req);
  if (!chave) return resposta({ erro: "Falta a chave de acesso (Authorization: Bearer ...)." }, 401);
  const r = await chamar<unknown[]>("api_clientes", { chave });
  if ("erro" in r) return resposta({ erro: r.erro }, r.status);
  return resposta({ clientes: r.dados });
}
