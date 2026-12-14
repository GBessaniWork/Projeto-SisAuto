import Link from "next/link";
import AvisoDemo from "@/components/AvisoDemo";
import Status from "@/components/Status";
import { comissaoDoMes, nomeMes } from "@/lib/comissao";
import { dataCurta, percentualDoPedido, reais, valorFinal } from "@/lib/regras";

export const dynamic = "force-dynamic";

export default async function PaginaComissao({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const { mes: pedido } = await searchParams;
  const { meses, mes, linhas, vendido, total, semPercentual } = await comissaoDoMes(pedido);

  return (
    <>
      <div>
        <h1>Comissão</h1>
        <p className="sub" style={{ margin: "4px 0 0" }}>Cada pedido entra no mês em que faturou, pelo valor final da nota. Lançado e ainda não faturado fica no mês atual e passa para o seguinte se não faturar.</p>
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

      {mes && (
        <div className="exportar">
          <a className="botao-sec" href={`/comissao/exportar?mes=${mes}&formato=pdf`} download>Baixar PDF</a>
          <a className="botao-sec" href={`/comissao/exportar?mes=${mes}&formato=xlsx`} download>Baixar Excel</a>
        </div>
      )}

      <div className="numeros">
        <div className="numero"><span>Vendido</span><strong>{reais(vendido)}</strong></div>
        <div className="numero"><span>Comissão</span><strong>{reais(total)}</strong></div>
        <div className="numero"><span>Pedidos</span><strong>{linhas.length}</strong></div>
      </div>
      {semPercentual && (
        <p className="sub" style={{ margin: 0 }}>
          Alguns pedidos deste mês estão sem percentual de comissão e não entram no total.
        </p>
      )}

      <div className="lista">
        {linhas.map(({ pedido: p, cliente: c, comissao: com }) => {
          return (
            <article key={p.id} className="cartao">
              <div className="linha">
                <span className="nome">{c?.contato ?? c?.empresa}</span>
                <span className="valor">{com === null ? "—" : reais(com)}</span>
              </div>
              <div className="detalhe">
                {p.numeroFabrica ? `Pedido ${p.numeroFabrica} · ` : ""}
                {p.faturadoEm ? `faturado ${dataCurta(p.faturadoEm)}` : p.status === "lancado" ? "aguardando faturar" : dataCurta(p.criadoEm)} · {reais(valorFinal(p))}
                {` · ${percentualDoPedido(p).toLocaleString("pt-BR")}%`}
              </div>
              {p.valorFaturado != null && p.valorFaturado !== p.valorTotal && (
                <div className="detalhe">Valor da nota (pedido era {reais(p.valorTotal)})</div>
              )}
              {p.valorFaturado == null && (p.status === "faturado" || p.status === "entregue") && (
                <Link className="detalhe aviso-link" href={`/pedidos/${p.id}`}>Falta o valor final da nota: toque para informar</Link>
              )}
              <Status status={p.status} />
            </article>
          );
        })}
      </div>
    </>
  );
}
