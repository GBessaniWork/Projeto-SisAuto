import { listarClientes, listarPedidos } from "./dados";
import { comissaoDoPedido, valorFinal } from "./regras";
import type { Cliente, Pedido } from "./tipos";

// Só entram na comissão pedidos já lançados no portal.
const CONTA = new Set(["lancado", "faturado", "entregue"]);

const NOMES_MES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export function nomeMes(m: string) {
  const [a, n] = m.split("-");
  return `${NOMES_MES[Number(n) - 1]} ${a}`;
}

// Mês de hoje no horário de Brasília (AAAA-MM).
export function mesAtual(agora = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit" }).format(agora).slice(0, 7);
}

// A comissão cai no mês em que o pedido FATUROU (data da nota).
// Pedido lançado e ainda não faturado fica no mês atual: se virar o mês sem faturar, passa para o seguinte.
// Faturado sem data de nota (registro antigo): usa o mês do pedido.
export function mesDaComissao(p: Pedido, atual = mesAtual()): string {
  if (p.faturadoEm) return p.faturadoEm.slice(0, 7);
  const doPedido = p.criadoEm.slice(0, 7);
  if (p.status === "lancado") return doPedido > atual ? doPedido : atual;
  return doPedido;
}

export type LinhaComissao = { pedido: Pedido; cliente: Cliente | undefined; comissao: number | null };

export type ComissaoDoMes = {
  meses: string[];
  mes: string | undefined;
  linhas: LinhaComissao[];
  vendido: number;
  total: number;
  semPercentual: boolean;
};

// Um mês por vez. Padrão: o mês mais recente com comissão.
export async function comissaoDoMes(pedido?: string): Promise<ComissaoDoMes> {
  const [pedidos, clientes] = await Promise.all([listarPedidos(), listarClientes()]);
  const cliente = new Map(clientes.map((c) => [c.id, c]));
  const todos = pedidos.filter((p) => CONTA.has(p.status));
  const atual = mesAtual();
  const mesDe = new Map(todos.map((p) => [p.id, mesDaComissao(p, atual)]));
  const meses = [...new Set(mesDe.values())].sort().reverse();
  const mes = pedido && meses.includes(pedido) ? pedido : meses[0];
  const linhas = todos
    .filter((p) => mesDe.get(p.id) === mes)
    .map((p) => ({ pedido: p, cliente: cliente.get(p.clienteId), comissao: comissaoDoPedido(p) }));
  return {
    meses,
    mes,
    linhas,
    vendido: linhas.reduce((s, l) => s + valorFinal(l.pedido), 0),
    total: linhas.reduce((s, l) => s + (l.comissao ?? 0), 0),
    semPercentual: linhas.some((l) => l.comissao === null),
  };
}
