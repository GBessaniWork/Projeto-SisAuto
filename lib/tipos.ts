export type StatusPedido =
  | "rascunho"
  | "previa_enviada"
  | "aprovado"
  | "lancado"
  | "faturado"
  | "entregue"
  | "cancelado";

export const ETAPAS: { status: StatusPedido; nome: string }[] = [
  { status: "rascunho", nome: "Rascunho" },
  { status: "previa_enviada", nome: "Prévia enviada" },
  { status: "aprovado", nome: "Aprovado" },
  { status: "lancado", nome: "Lançado no portal" },
  { status: "faturado", nome: "Faturado" },
  { status: "entregue", nome: "Entregue" },
];

export function nomeStatus(s: StatusPedido): string {
  if (s === "cancelado") return "Cancelado";
  return ETAPAS.find((e) => e.status === s)?.nome ?? s;
}

export type Cliente = {
  id: string;
  empresa: string;
  contato: string | null;
  telefone?: string | null;
  cnpj?: string | null;
  desconto: number; // % sobre a tabela
  prazo: string | null;
  formaPagamento: string | null;
  observacoes: string | null;
  desejos: string[];
};

export type Pedido = {
  id: string;
  numeroFabrica: string | null;
  clienteId: string;
  filial: string | null;
  formaPagamento: string | null;
  prazo: string | null;
  desconto: number;
  valorTotal: number;
  status: StatusPedido;
  comissaoPercentual: number | null;
  criadoEm: string; // ISO
  notaFiscal: string | null;
  valorFaturado: number | null; // soma das notas com valor; null se nenhuma nota tem valor
  faturadoEm: string | null; // data (AAAA-MM-DD) da nota mais recente; decide o mês da comissão
};

export type Filial = {
  id: string;
  nome: string;
  minimoTabelaCheia: number | null;
  minimoComDesconto: number | null;
};

export type ItemPedido = {
  id?: string;
  codigo: string;
  descricao: string | null;
  cor: string | null;
  quantidade: number;
  unidade: string | null;
  precoUnitario: number; // preço de tabela, sem desconto
};

export type NotaFiscal = { id: string; numero: string; valor: number | null; emitidaEm: string | null };

export type PedidoDetalhe = Pedido & {
  notas: NotaFiscal[];
  filialId: string | null;
  observacoes: string | null;
  itens: ItemPedido[];
};

// Ordem do fluxo: cada status leva ao próximo.
export const PROXIMO_STATUS: Partial<Record<StatusPedido, StatusPedido>> = {
  rascunho: "previa_enviada",
  previa_enviada: "aprovado",
  aprovado: "lancado",
  lancado: "faturado",
  faturado: "entregue",
};
