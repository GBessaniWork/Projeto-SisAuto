import type { Pedido } from "./tipos";

// Mínimo por filial na Eurotextil: tabela cheia R$ 3.000, com desconto R$ 6.000.
export const MINIMO_TABELA_CHEIA = 3000;
export const MINIMO_COM_DESCONTO = 6000;

export function minimoDoPedido(p: Pedido): number {
  return p.desconto > 0 ? MINIMO_COM_DESCONTO : MINIMO_TABELA_CHEIA;
}

export function faltaParaMinimo(p: Pedido): number {
  return Math.max(0, minimoDoPedido(p) - p.valorTotal);
}

export function proximoPasso(p: Pedido): string {
  switch (p.status) {
    case "rascunho":
      return "Terminar de montar os itens";
    case "previa_enviada": {
      const falta = faltaParaMinimo(p);
      return falta > 0
        ? `Faltam ${reais(falta)} para o mínimo`
        : "Aguardando aprovação do cliente";
    }
    case "aprovado":
      return "Lançar no portal";
    case "lancado":
      return "Aguardando faturamento";
    case "faturado":
      return p.notaFiscal ? `NF ${p.notaFiscal} emitida` : "Faturado";
    case "entregue":
      return "Concluído";
    case "cancelado":
      return "Cancelado";
  }
}

// A comissão é sobre o valor final da nota (os rolos variam de metragem no faturamento).
// Enquanto não tem nota com valor, vale o valor do pedido.
export function valorFinal(p: Pedido): number {
  return p.valorFaturado ?? p.valorTotal;
}

// Regra do usuário (10/12/2026): tabela cheia = 1%; com desconto = 0,65%.
export const COMISSAO_TABELA_CHEIA = 1;
export const COMISSAO_COM_DESCONTO = 0.65;

export function percentualPadrao(p: Pick<Pedido, "desconto">): number {
  return p.desconto > 0 ? COMISSAO_COM_DESCONTO : COMISSAO_TABELA_CHEIA;
}

// % de comissão do pedido: o que foi informado; se não foi, a regra (tabela cheia 1%, com desconto 0,65%).
export function percentualDoPedido(p: Pedido): number {
  return p.comissaoPercentual ?? percentualPadrao(p);
}

export function comissaoDoPedido(p: Pedido): number | null {
  return Math.round(valorFinal(p) * percentualDoPedido(p)) / 100;
}

export function reais(v: number): string {
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function dataCurta(iso: string): string {
  const [a, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
}

// Total do pedido: soma de quantidade × preço de tabela, menos o desconto do pedido.
export function totalComDesconto(
  itens: { quantidade: number; precoUnitario: number }[],
  desconto: number,
): number {
  // Como no portal: o preço unitário com desconto é arredondado nos centavos antes de multiplicar.
  const total = itens.reduce((s, i) => s + i.quantidade * precoComDesconto(i.precoUnitario, desconto), 0);
  return Math.round(total * 100) / 100;
}

export function precoComDesconto(precoTabela: number, desconto: number): number {
  return Math.round(precoTabela * (1 - desconto / 100) * 100 + 1e-9) / 100;
}

// Link que abre a conversa do cliente no WhatsApp (celular ou WhatsApp Web).
export function linkWhatsApp(telefone: string | null | undefined): string | null {
  let n = (telefone ?? "").replace(/\D/g, "").replace(/^0+/, "");
  if (n.length === 10 || n.length === 11) n = `55${n}`;
  if (n.length < 12 || n.length > 13) return null;
  return `https://wa.me/${n}`;
}

export const PORTAL_PEDIDOS = "https://portal.eurotextil.com.br/#/pedidos";
