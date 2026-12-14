import Link from "next/link";
import { notFound } from "next/navigation";
import Status from "@/components/Status";
import { avancarStatus, cancelarPedido, salvarNota, salvarPercentual } from "@/lib/acoes/pedidos";
import { buscarPedido, listarClientes, modoDemo } from "@/lib/dados";
import { comissaoDoPedido, dataCurta, linkWhatsApp, percentualDoPedido, percentualPadrao, PORTAL_PEDIDOS, proximoPasso, reais } from "@/lib/regras";

function hojeBrasilia() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

function valorCampo(v: number | null) {
  return v == null ? "" : v.toFixed(2).replace(".", ",");
}
import { nomeStatus, PROXIMO_STATUS, type ItemPedido } from "@/lib/tipos";

export const dynamic = "force-dynamic";

function agruparPorArtigo(itens: ItemPedido[]) {
  const mapa = new Map<string, { chave: string; codigo: string; descricao: string | null; unidade: string; preco: number; qtd: number; cores: { cor: string | null; qtd: number }[] }>();
  for (const i of itens) {
    const chave = [i.codigo, i.descricao ?? "", i.unidade ?? "", i.precoUnitario].join("|");
    const g = mapa.get(chave) ?? { chave, codigo: i.codigo, descricao: i.descricao, unidade: i.unidade ?? "", preco: i.precoUnitario, qtd: 0, cores: [] };
    g.qtd += i.quantidade;
    g.cores.push({ cor: i.cor, qtd: i.quantidade });
    mapa.set(chave, g);
  }
  return [...mapa.values()];
}

const ACAO: Record<string, string> = {
  rascunho: "Marcar prévia como enviada",
  previa_enviada: "Cliente aprovou",
  aprovado: "Lançado no portal",
  lancado: "Faturado",
  faturado: "Entregue",
};

export default async function PaginaPedido({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [p, clientes] = await Promise.all([buscarPedido(id), listarClientes()]);
  if (!p) notFound();
  const c = clientes.find((x) => x.id === p.clienteId);
  const proximo = PROXIMO_STATUS[p.status];
  const editavel = !modoDemo() && ["rascunho", "previa_enviada", "aprovado"].includes(p.status);

  return (
    <>
      <Link href="/" className="voltar">← Pedidos</Link>
      <div className="cabecalho">
        <div>
          <h1>{c?.contato ?? c?.empresa ?? "Pedido"}</h1>
          <p className="sub" style={{ margin: "4px 0 0" }}>
            {c?.empresa}{p.numeroFabrica ? ` · Pedido ${p.numeroFabrica}` : ""} · {dataCurta(p.criadoEm)}
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {linkWhatsApp(c?.telefone) && <a href={linkWhatsApp(c?.telefone)!} target="_blank" rel="noopener" className="botao-sec">WhatsApp</a>}
          <a href={PORTAL_PEDIDOS} target="_blank" rel="noopener" className="botao-sec">Portal</a>
          {editavel && <Link href={`/pedidos/${p.id}/editar`} className="botao-sec">Editar</Link>}
        </div>
      </div>

      <section className="cartao">
        <div className="linha">
          <Status status={p.status} />
          <span className="valor" style={{ fontSize: 20 }}>{reais(p.valorTotal)}</span>
        </div>
        <div className="detalhe">{[p.filial, p.formaPagamento, p.prazo, p.desconto ? `${p.desconto}% desc.` : "Tabela cheia"].filter(Boolean).join(" · ")}</div>
        <div className="proximo" style={{ textAlign: "left" }}>{proximoPasso(p)}</div>
        {p.notaFiscal && <div className="detalhe">Nota fiscal {p.notaFiscal}</div>}
        {p.valorFaturado != null && (
          <div className="detalhe">Valor final da nota: <strong>{reais(p.valorFaturado)}</strong>{p.valorFaturado !== p.valorTotal ? ` (pedido: ${reais(p.valorTotal)})` : ""}</div>
        )}
      </section>

      {proximo && !modoDemo() && (
        <form action={avancarStatus} className="cartao">
          <input type="hidden" name="id" value={p.id} />
          <input type="hidden" name="status" value={p.status} />
          <h2>Próximo passo: {nomeStatus(proximo)}</h2>
          {p.status === "aprovado" && (
            <label className="campo">
              Número do pedido no portal (7 dígitos)
              <input name="numero_fabrica" inputMode="numeric" defaultValue={p.numeroFabrica ?? ""} />
            </label>
          )}
          {p.status === "lancado" && (
            <>
              <label className="campo">
                Número da nota fiscal
                <input name="nota" inputMode="numeric" />
              </label>
              <label className="campo">
                Valor final da nota (R$)
                <input name="valor" inputMode="decimal" placeholder={valorCampo(p.valorTotal)} />
              </label>
              <label className="campo">
                Data do faturamento
                <input name="emitida" type="date" defaultValue={hojeBrasilia()} />
              </label>
            </>
          )}
          <button type="submit" className="botao">{ACAO[p.status]}</button>
        </form>
      )}

      {!modoDemo() && (p.status === "faturado" || p.status === "entregue") && (
        <section className="cartao">
          <h2>Valor final da nota</h2>
          <p className="sub" style={{ margin: 0 }}>
            Os rolos mudam de metragem no faturamento. A comissão usa o valor da nota; se o pedido saiu em mais de uma nota, vale a soma. A comissão entra no mês da data da nota.
          </p>
          {p.notas.map((n) => (
            <form key={n.id} action={salvarNota} className="nota-linha">
              <input type="hidden" name="pedido_id" value={p.id} />
              <input type="hidden" name="nota_id" value={n.id} />
              <label className="campo">
                NF {n.numero}
                <input name="valor" inputMode="decimal" defaultValue={valorCampo(n.valor)} placeholder={valorCampo(p.valorTotal)} />
              </label>
              <label className="campo">
                Faturada em
                <input name="emitida" type="date" defaultValue={n.emitidaEm ?? ""} />
              </label>
              <button type="submit" className="botao">Salvar</button>
            </form>
          ))}
          <form action={salvarNota} className="nota-linha">
            <input type="hidden" name="pedido_id" value={p.id} />
            <label className="campo">
              {p.notas.length ? "Outra nota" : "Número da nota"}
              <input name="numero" inputMode="numeric" placeholder="Nº da NF" />
            </label>
            <label className="campo">
              Valor (R$)
              <input name="valor" inputMode="decimal" placeholder="0,00" />
            </label>
            <label className="campo">
              Faturada em
              <input name="emitida" type="date" defaultValue={hojeBrasilia()} />
            </label>
            <button type="submit" className="botao-sec">Adicionar</button>
          </form>
        </section>
      )}

      {!modoDemo() && p.status !== "cancelado" && (
        <section className="cartao">
          <h2>Comissão</h2>
          <p className="sub" style={{ margin: 0 }}>
            {percentualDoPedido(p).toLocaleString("pt-BR")}% = <strong>{reais(comissaoDoPedido(p) ?? 0)}</strong>.
            {" "}Regra: tabela cheia 1%, com desconto 0,65%{p.comissaoPercentual == null ? " (este pedido segue a regra)" : ""}.
          </p>
          <form action={salvarPercentual} className="nota-linha">
            <input type="hidden" name="pedido_id" value={p.id} />
            <label className="campo">
              % de comissão
              <input name="percentual" inputMode="decimal" defaultValue={p.comissaoPercentual == null ? "" : String(p.comissaoPercentual).replace(".", ",")} placeholder={String(percentualPadrao(p)).replace(".", ",")} />
            </label>
            <button type="submit" className="botao">Salvar</button>
          </form>
        </section>
      )}

      <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <h2>Itens</h2>
        {p.itens.length === 0 && <p className="sub" style={{ margin: 0 }}>Sem itens.</p>}
        {agruparPorArtigo(p.itens).map((g) => (
          <div key={g.chave} className="cartao">
            <div className="linha">
              <span className="nome">{g.descricao || `Código ${g.codigo}`}</span>
              <span className="valor">{reais(g.qtd * g.preco * (1 - p.desconto / 100))}</span>
            </div>
            <div className="detalhe">
              Cód. {g.codigo} · {String(g.qtd).replace(".", ",")} {g.unidade} × {reais(g.preco)}
            </div>
            <div className="tags">
              {g.cores.map((c, n) => (
                <span key={n} className="tag">{c.cor ? `Cor ${c.cor}` : "Sem cor"}: {String(c.qtd).replace(".", ",")}</span>
              ))}
            </div>
          </div>
        ))}
      </section>

      {p.observacoes && (
        <section className="cartao">
          <h2>Observações</h2>
          <p style={{ margin: 0 }}>{p.observacoes}</p>
        </section>
      )}

      {!modoDemo() && p.status !== "cancelado" && p.status !== "entregue" && (
        <form action={cancelarPedido}>
          <input type="hidden" name="id" value={p.id} />
          <button type="submit" className="botao-sec" style={{ color: "#8c1d1d" }}>Cancelar pedido</button>
        </form>
      )}
    </>
  );
}
