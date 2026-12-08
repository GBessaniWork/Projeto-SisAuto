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

export type LinhaComissao = { pedido: Pedido; cliente: Cliente | undefined; comissao: number | null };

export type ComissaoDoMes = {
  meses: string[];
  mes: string | undefined;
  linhas: LinhaComissao[];
  vendido: number;
  total: number;
  semPercentual: boolean;
};

// Um mês por vez, como as abas da planilha. Padrão: o mês mais recente com pedidos.
export async function comissaoDoMes(pedido?: string): Promise<ComissaoDoMes> {
  const [pedidos, clientes] = await Promise.all([listarPedidos(), listarClientes()]);
  const cliente = new Map(clientes.map((c) => [c.id, c]));
  const todos = pedidos.filter((p) => CONTA.has(p.status));
  const meses = [...new Set(todos.map((p) => p.criadoEm.slice(0, 7)))].sort().reverse();
  const mes = pedido && meses.includes(pedido) ? pedido : meses[0];
  const linhas = todos
    .filter((p) => p.criadoEm.slice(0, 7) === mes)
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
