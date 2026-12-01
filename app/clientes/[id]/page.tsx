import Link from "next/link";
import { notFound } from "next/navigation";
import BotaoExcluirCliente from "@/components/BotaoExcluirCliente";
import Status from "@/components/Status";
import { listarClientes, listarPedidos, modoDemo } from "@/lib/dados";
import { MINIMO_COM_DESCONTO, MINIMO_TABELA_CHEIA, linkWhatsApp, reais, dataCurta } from "@/lib/regras";

export const dynamic = "force-dynamic";

export default async function PaginaCliente({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [clientes, pedidos] = await Promise.all([listarClientes(), listarPedidos()]);
  const c = clientes.find((x) => x.id === id);
  if (!c) notFound();
  const dele = pedidos.filter((p) => p.clienteId === c.id);
  const minimo = c.desconto > 0 ? MINIMO_COM_DESCONTO : MINIMO_TABELA_CHEIA;
  const whats = linkWhatsApp(c.telefone);

  return (
    <>
      <Link href="/clientes" className="voltar">← Clientes</Link>
      <div className="cabecalho">
        <div>
          <h1>{c.contato ?? c.empresa}</h1>
          <p className="sub" style={{ margin: "4px 0 0" }}>{c.empresa}</p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {whats && <a href={whats} target="_blank" rel="noopener" className="botao-sec">WhatsApp</a>}
          {!modoDemo() && (
            <>
            <Link href={`/clientes/${c.id}/editar`} className="botao-sec">Editar</Link>
            <Link href={`/pedidos/novo?cliente=${c.id}`} className="botao">+ Pedido</Link>
            </>
          )}
        </div>
      </div>

      <div className="regras">
        <div className="numero"><span>Desconto</span><strong>{c.desconto > 0 ? `${c.desconto}%` : "Tabela cheia"}</strong></div>
        <div className="numero"><span>Mínimo por filial</span><strong>{reais(minimo)}</strong></div>
        <div className="numero" style={{ gridColumn: "1 / -1" }}><span>Pagamento</span><strong style={{ fontSize: 18 }}>{[c.formaPagamento, c.prazo].filter(Boolean).join(" ") || "—"}</strong></div>
      </div>

      {c.observacoes && (
        <section className="cartao">
          <h2>Observações</h2>
          <p style={{ margin: 0 }}>{c.observacoes}</p>
        </section>
      )}

      <section className="cartao">
        <h2>Lista de desejos</h2>
        {c.desejos.length ? (
          <div className="tags">{c.desejos.map((d) => <span key={d} className="tag">{d}</span>)}</div>
        ) : (
          <p className="sub" style={{ margin: 0 }}>Nenhum artigo ainda.</p>
        )}
      </section>

      <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <h2>Pedidos</h2>
        {dele.length ? (
          dele.map((p) => (
            <Link key={p.id} href={`/pedidos/${p.id}`} className="cartao">
              <div className="linha">
                <span>{dataCurta(p.criadoEm)}{p.numeroFabrica ? ` · ${p.numeroFabrica}` : ""}</span>
                <span className="valor">{reais(p.valorTotal)}</span>
              </div>
              <Status status={p.status} />
            </Link>
          ))
        ) : (
          <p className="sub" style={{ margin: 0 }}>Nenhum pedido ainda.</p>
        )}
      </section>

      {!modoDemo() && (
        <section style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
          <BotaoExcluirCliente id={c.id} nome={c.contato ? `${c.contato} (${c.empresa})` : c.empresa} />
        </section>
      )}
    </>
  );
}
