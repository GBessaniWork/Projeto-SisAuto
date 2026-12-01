import { chamar, chaveDoPedido, preflight, resposta } from "@/lib/porta";

// Porta de entrada do Claude: importa pedidos da planilha de comissão (sem itens).
//
// POST /api/importar   Authorization: Bearer <chave>   corpo JSON:
//   { "linhas": [{ "numero": "2266272", "status": "faturado", "valor": 9581.19, "comissao": 0.65,
//                  "data": "2026-11-01", "empresa": "COM. DE TEC. APF LTDA", "contato": "APF", "observacoes": null }] }
// Pedido com o mesmo número já no sistema é atualizado (status só avança). Cliente que não existe é cadastrado.

type ClienteApi = { id: string; empresa: string; cnpj: string | null };
const limpar = (t: string) => t.normalize("NFD").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
const STATUS = new Set(["rascunho", "previa_enviada", "aprovado", "lancado", "faturado", "entregue", "cancelado"]);

export function OPTIONS() {
  return preflight();
}

export async function POST(req: Request) {
  const chave = chaveDoPedido(req);
  if (!chave) return resposta({ erro: "Falta a chave de acesso (Authorization: Bearer ...)." }, 401);
  let linhas: Record<string, unknown>[];
  try {
    linhas = (await req.json()).linhas;
  } catch {
    return resposta({ erro: "Envie JSON com a lista linhas." }, 400);
  }
  if (!Array.isArray(linhas) || !linhas.length) return resposta({ erro: "linhas está vazia." }, 400);
  if (linhas.length > 300) return resposta({ erro: "Mande no máximo 300 linhas por vez." }, 400);

  const erros: string[] = [];
  linhas.forEach((l, i) => {
    if (!/^\d{5,9}$/.test(String(l.numero ?? ""))) erros.push(`linha ${i + 1}: número inválido`);
    if (!STATUS.has(String(l.status ?? ""))) erros.push(`linha ${i + 1}: status inválido`);
    if (typeof l.valor !== "number" || !Number.isFinite(l.valor)) erros.push(`linha ${i + 1}: valor inválido`);
    if (l.comissao != null && (typeof l.comissao !== "number" || l.comissao < 0 || l.comissao > 100)) erros.push(`linha ${i + 1}: comissão inválida`);
    if (l.data != null && !/^\d{4}-\d{2}-\d{2}$/.test(String(l.data))) erros.push(`linha ${i + 1}: data inválida`);
    if (!String(l.empresa ?? "").trim()) erros.push(`linha ${i + 1}: falta a empresa`);
  });
  if (erros.length) return resposta({ erro: "Linhas com problema.", detalhes: erros.slice(0, 20) }, 400);

  const r = await chamar<ClienteApi[]>("api_clientes", { chave });
  if ("erro" in r) return resposta({ erro: r.erro }, r.status);
  const clientes = r.dados;

  const prontas = linhas.map((l) => {
    // Nome igual (sem acento, ponto e espaço) ou um nome que começa com o outro, como "GOTEX" e
    // "GOTEX INDUSTRIA E COMERCIO TEXTIL LTDA". Nomes com menos de 5 letras só valem iguais.
    const alvo = limpar(String(l.empresa));
    const achado =
      clientes.find((c) => limpar(c.empresa) === alvo) ??
      clientes.find((c) => {
        const n = limpar(c.empresa);
        const [curto, longo] = n.length < alvo.length ? [n, alvo] : [alvo, n];
        return curto.length >= 5 && longo.startsWith(curto);
      });
    return {
      numero: String(l.numero),
      status: String(l.status),
      valor: l.valor,
      comissao: l.comissao ?? null,
      data: l.data ?? null,
      empresa: String(l.empresa).trim(),
      contato: typeof l.contato === "string" ? l.contato.trim() : null,
      cliente_id: achado?.id ?? null,
      observacoes: typeof l.observacoes === "string" ? l.observacoes : null,
    };
  });
  const g = await chamar<{ criados: number; atualizados: number; clientes_novos: number }>("api_importar_planilha", { chave, linhas: prontas });
  if ("erro" in g) return resposta({ erro: g.erro }, g.status);
  return resposta(g.dados);
}
