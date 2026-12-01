import Link from "next/link";
import AvisoDemo from "@/components/AvisoDemo";
import Status from "@/components/Status";
import { listarClientes, listarPedidos } from "@/lib/dados";
import { comissaoDoPedido, dataCurta, reais } from "@/lib/regras";

export const dynamic = "force-dynamic";

// Só entram na comissão pedidos já lançados no portal.
const CONTA = new Set(["lancado", "faturado", "entregue"]);

const NOMES_MES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
function nomeMes(m: string) {
  const [a, n] = m.split("-");
  return `${NOMES_MES[Number(n) - 1]} ${a}`;
}

// Um mês por vez, como as abas da planilha. Padrão: o mês mais recente com pedidos.
export default async function PaginaComissao({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const { mes: pedido } = await searchParams;
  const [pedidos, clientes] = await Promise.all([listarPedidos(), listarClientes()]);
  const cliente = new Map(clientes.map((c) => [c.id, c]));
  const todos = pedidos.filter((p) => CONTA.has(p.status));
  const meses = [...new Set(todos.map((p) => p.criadoEm.slice(0, 7)))].sort().reverse();
  const mes = pedido && meses.includes(pedido) ? pedido : meses[0];
  const lancados = todos.filter((p) => p.criadoEm.slice(0, 7) === mes);
  const vendido = lancados.reduce((s, p) => s + p.valorTotal, 0);
  const comissoes = lancados.map(comissaoDoPedido);
  const semPercentual = comissoes.some((c) => c === null);
  const total = comissoes.reduce<number>((s, c) => s + (c ?? 0), 0);

  return (
    <>
      <div>
        <h1>Comissão</h1>
        <p className="sub" style={{ margin: "4px 0 0" }}>Pedidos lançados no portal, no lugar da planilha</p>
      </div>
      <AvisoDemo />

      {meses.length > 1 && (
        <nav className="filtros" aria-label="Escolher o mês">
          {meses.map((m) => (
            <Link key={m} className="filtro" href={`/comissao?mes=${m}`} aria-current={m === mes ? "true" : undefined}>
              {nomeMes(m)}
            </Link>
          ))}
        </nav>
      )}

      <div className="numeros">
        <div className="numero"><span>Vendido</span><strong>{reais(vendido)}</strong></div>
        <div className="numero"><span>Comissão</span><strong>{reais(total)}</strong></div>
        <div className="numero"><span>Pedidos</span><strong>{lancados.length}</strong></div>
      </div>
      {semPercentual && (
        <p className="sub" style={{ margin: 0 }}>
          Alguns pedidos deste mês estão sem percentual de comissão e não entram no total.
        </p>
      )}

      <div className="lista">
        {lancados.map((p) => {
          const c = cliente.get(p.clienteId);
          const com = comissaoDoPedido(p);
          return (
            <article key={p.id} className="cartao">
              <div className="linha">
                <span className="nome">{c?.contato ?? c?.empresa}</span>
                <span className="valor">{com === null ? "—" : reais(com)}</span>
              </div>
              <div className="detalhe">
                {p.numeroFabrica ? `Pedido ${p.numeroFabrica} · ` : ""}{dataCurta(p.criadoEm)} · {reais(p.valorTotal)}
                {p.comissaoPercentual != null ? ` · ${p.comissaoPercentual}%` : ""}
              </div>
              <Status status={p.status} />
            </article>
          );
        })}
      </div>
    </>
  );
}
