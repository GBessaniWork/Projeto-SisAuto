import { acharCliente, artigosDaPrevia, depositoDaPrevia, descontoDaPrevia } from "@/lib/importar";
import { chamar, chaveDoPedido, preflight, resposta } from "@/lib/porta";
import { lerPrevia } from "@/lib/previa";
import { totalComDesconto } from "@/lib/regras";

// Porta de entrada do Claude: recebe o PDF (prévia ou pedido do portal) e registra o pedido no sistema.
//
// POST /api/pedidos   Authorization: Bearer <chave>   corpo multipart:
//   pdf        arquivo PDF (obrigatório)
//   status     previa_enviada | aprovado | lancado   (padrão: aprovado)
//   numero     nº do pedido no portal, 7 dígitos (opcional)
//   pedido_id  id devolvido numa chamada anterior, para atualizar o mesmo pedido (opcional)
//   observacoes, forma_pagamento (opcionais)
//   simular=1  só lê o PDF e mostra o que seria gravado

type ClienteApi = { id: string; empresa: string; contato: string | null; cnpj: string | null; desconto: number; prazo: string | null; forma_pagamento: string | null };

const STATUS = new Set(["rascunho", "previa_enviada", "aprovado", "lancado"]);

export function OPTIONS() {
  return preflight();
}

// GET /api/pedidos: lista os pedidos (id, número, status, valor, cliente, data, nº de itens).
export async function GET(req: Request) {
  const chave = chaveDoPedido(req);
  if (!chave) return resposta({ erro: "Falta a chave de acesso (Authorization: Bearer ...)." }, 401);
  const r = await chamar<unknown[]>("api_listar_pedidos", { chave });
  if ("erro" in r) return resposta({ erro: r.erro }, r.status);
  return resposta({ pedidos: r.dados });
}

// DELETE /api/pedidos  corpo JSON { "ids": ["..."] }: apaga esses pedidos (itens, notas e histórico juntos).
export async function DELETE(req: Request) {
  const chave = chaveDoPedido(req);
  if (!chave) return resposta({ erro: "Falta a chave de acesso (Authorization: Bearer ...)." }, 401);
  let ids: unknown;
  try {
    ids = (await req.json()).ids;
  } catch {
    return resposta({ erro: "Envie JSON com a lista ids." }, 400);
  }
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!Array.isArray(ids) || !ids.length || !ids.every((i) => typeof i === "string" && uuid.test(i))) {
    return resposta({ erro: "ids deve ser uma lista de ids de pedido." }, 400);
  }
  const r = await chamar<{ apagados: number }>("api_excluir_pedidos", { chave, ids });
  if ("erro" in r) return resposta({ erro: r.erro }, r.status);
  return resposta(r.dados);
}

export async function POST(req: Request) {
  const chave = chaveDoPedido(req);
  if (!chave) return resposta({ erro: "Falta a chave de acesso (Authorization: Bearer ...)." }, 401);

  let f: FormData;
  try {
    f = await req.formData();
  } catch {
    return resposta({ erro: "Envie o PDF como formulário (multipart), no campo pdf." }, 400);
  }
  const arquivo = f.get("pdf");
  if (!(arquivo instanceof Blob) || arquivo.size === 0) return resposta({ erro: "Falta o PDF no campo pdf." }, 400);
  if (arquivo.size > 5 * 1024 * 1024) return resposta({ erro: "PDF maior que 5 MB." }, 400);
  const texto = (k: string) => {
    const v = f.get(k);
    return typeof v === "string" && v.trim() ? v.trim() : null;
  };
  const status = texto("status") ?? "aprovado";
  if (!STATUS.has(status)) return resposta({ erro: `Status inválido: ${status}. Use previa_enviada, aprovado ou lancado.` }, 400);
  const numero = texto("numero");
  if (numero && !/^\d{5,9}$/.test(numero)) return resposta({ erro: "Número do pedido deve ter só dígitos." }, 400);

  let p;
  try {
    p = lerPrevia(Buffer.from(await arquivo.arrayBuffer()));
  } catch {
    return resposta({ erro: "Não consegui abrir esse PDF." }, 400);
  }
  if (!p.itens.length) return resposta({ erro: "Não achei itens nesse PDF. Ele é a prévia ou o pedido do portal?" }, 400);

  const r = await chamar<ClienteApi[]>("api_clientes", { chave });
  if ("erro" in r) return resposta({ erro: r.erro }, r.status);
  const clientes = r.dados.map((c) => ({ ...c, desconto: Number(c.desconto) || 0 }));

  const achado = acharCliente(p, clientes);
  const desconto = descontoDaPrevia(p, achado?.desconto ?? 0);
  const { artigos, diferentes, siglas } = artigosDaPrevia(p, desconto);
  const filial = depositoDaPrevia(p, arquivo instanceof File ? arquivo.name : undefined, siglas);
  const itens = artigos.flatMap((a) =>
    a.cores.map((c) => ({ codigo: a.codigo, descricao: a.descricao, cor: c.cor, quantidade: c.quantidade, unidade: a.unidade, precoUnitario: a.preco })),
  );
  const prazo = p.prazo ?? achado?.prazo ?? null;
  const formaPagamento = texto("forma_pagamento") ?? achado?.forma_pagamento ?? (prazo && /^\d+(\/\d+)*$/.test(prazo) ? "Boleto" : null);
  const valorTotal = totalComDesconto(itens, desconto);

  const avisos: string[] = [];
  if (!achado) avisos.push(`Cliente "${p.cliente ?? "?"}" é novo no sistema: entra cadastrado com ${desconto}% de desconto.`);
  else if (desconto !== achado.desconto) avisos.push(`Preços do PDF dão ${desconto}% de desconto (cadastro do cliente: ${achado.desconto}%).`);
  if (!filial) avisos.push("Não identifiquei o depósito do pedido.");
  if (diferentes.length) avisos.push(`Preço diferente da tabela de hoje nos artigos ${diferentes.join(", ")}: usei o preço do PDF.`);
  if (p.total != null && Math.abs(p.total - valorTotal) > 0.05) avisos.push(`Total do PDF ${p.total.toFixed(2)} e do sistema ${valorTotal.toFixed(2)} não batem.`);

  const resumo = {
    cliente: achado ? { id: achado.id, empresa: achado.empresa, contato: achado.contato } : { empresa: p.cliente, cnpj: p.cnpj },
    filial,
    status,
    numero,
    prazo,
    formaPagamento,
    desconto,
    valorTotal,
    totalPdf: p.total,
    artigos: artigos.map((a) => ({ codigo: a.codigo, descricao: a.descricao, cores: a.cores.length, quantidade: a.cores.reduce((s, c) => s + c.quantidade, 0) })),
    avisos,
  };
  if (texto("simular") === "1") return resposta({ simulado: true, ...resumo });

  const obsCliente = [
    "Cadastrado pelo Claude a partir do PDF do portal.",
    p.codigoCliente ? `Cód. no portal: ${p.codigoCliente}` : null,
    [p.endereco, p.bairro].filter(Boolean).join(" - ") || null,
    [p.cidade, p.uf].filter(Boolean).join("/") || null,
    p.email,
  ].filter(Boolean).join("\n");

  const g = await chamar<{ pedido_id: string; cliente_id: string; cliente_novo: boolean; filial: string | null; status: string; alterado: boolean }>(
    "api_registrar_pedido",
    {
      chave,
      dados: {
        pedido_id: texto("pedido_id"),
        numero_fabrica: numero,
        cliente_id: achado?.id ?? null,
        novo_cliente: achado
          ? null
          : { empresa: p.cliente, cnpj: p.cnpj, telefone: p.telefone, prazo, forma_pagamento: formaPagamento, desconto, observacoes: obsCliente },
        filial,
        status,
        forma_pagamento: formaPagamento,
        prazo,
        desconto,
        valor_total: valorTotal,
        observacoes: texto("observacoes"),
        itens: itens.map((i) => ({
          codigo: i.codigo,
          descricao: i.descricao,
          cor: i.cor,
          quantidade: i.quantidade,
          unidade: i.unidade,
          preco_unitario: i.precoUnitario,
        })),
      },
    },
  );
  if ("erro" in g) return resposta({ erro: g.erro }, g.status);
  if (!g.dados.alterado) {
    return resposta({ ...resumo, pedidoId: g.dados.pedido_id, alterado: false, avisos: [...avisos, `Pedido já está ${g.dados.status}: não alterei.`] });
  }
  const link = new URL(`/pedidos/${g.dados.pedido_id}`, req.url).toString();
  return resposta({ ...resumo, pedidoId: g.dados.pedido_id, status: g.dados.status, alterado: true, link });
}
