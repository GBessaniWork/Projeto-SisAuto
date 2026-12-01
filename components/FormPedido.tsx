"use client";

import { useMemo, useState, useTransition } from "react";
import { salvarPedido } from "@/lib/acoes/pedidos";
import { reais, totalComDesconto } from "@/lib/regras";
import type { Cliente, Filial, ItemPedido, PedidoDetalhe } from "@/lib/tipos";

const itemVazio = (): ItemPedido => ({ codigo: "", descricao: "", cor: "", quantidade: 1, unidade: "peça", precoUnitario: 0 });

function numero(v: string): number {
  const n = Number(v.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
}

export default function FormPedido({
  clientes,
  filiais,
  pedido,
  clienteInicial,
}: {
  clientes: Cliente[];
  filiais: Filial[];
  pedido?: PedidoDetalhe;
  clienteInicial?: string;
}) {
  const [clienteId, setClienteId] = useState(pedido?.clienteId ?? clienteInicial ?? "");
  const cliente = clientes.find((c) => c.id === clienteId);
  const [filialId, setFilialId] = useState(pedido?.filialId ?? filiais[0]?.id ?? "");
  const [desconto, setDesconto] = useState(String(pedido?.desconto ?? cliente?.desconto ?? 0));
  const [pagamento, setPagamento] = useState(pedido?.formaPagamento ?? cliente?.formaPagamento ?? "");
  const [prazo, setPrazo] = useState(pedido?.prazo ?? cliente?.prazo ?? "");
  const [obs, setObs] = useState(pedido?.observacoes ?? "");
  const [itens, setItens] = useState<ItemPedido[]>(pedido?.itens.length ? pedido.itens : [itemVazio()]);
  const [precos, setPrecos] = useState<string[]>(itens.map((i) => (i.precoUnitario ? String(i.precoUnitario).replace(".", ",") : "")));
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, iniciar] = useTransition();

  function escolherCliente(id: string) {
    setClienteId(id);
    const c = clientes.find((x) => x.id === id);
    if (c && !pedido) {
      setDesconto(String(c.desconto));
      setPagamento(c.formaPagamento ?? "");
      setPrazo(c.prazo ?? "");
    }
  }

  function mudarItem(i: number, campo: keyof ItemPedido, valor: string) {
    setItens((lista) => lista.map((it, n) => (n === i ? { ...it, [campo]: campo === "quantidade" ? numero(valor) : valor } : it)));
  }
  function mudarPreco(i: number, valor: string) {
    setPrecos((p) => p.map((x, n) => (n === i ? valor : x)));
    setItens((lista) => lista.map((it, n) => (n === i ? { ...it, precoUnitario: numero(valor) } : it)));
  }
  function adicionar() {
    setItens((l) => [...l, itemVazio()]);
    setPrecos((p) => [...p, ""]);
  }
  function remover(i: number) {
    setItens((l) => l.filter((_, n) => n !== i));
    setPrecos((p) => p.filter((_, n) => n !== i));
  }

  const desc = numero(desconto);
  const total = useMemo(() => totalComDesconto(itens, desc), [itens, desc]);
  const filial = filiais.find((f) => f.id === filialId);
  const minimo = desc > 0 ? filial?.minimoComDesconto ?? 6000 : filial?.minimoTabelaCheia ?? 3000;
  const falta = Math.max(0, minimo - total);

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    iniciar(async () => {
      const r = await salvarPedido({
        id: pedido?.id,
        clienteId,
        filialId: filialId || null,
        formaPagamento: pagamento,
        prazo,
        desconto: desc,
        observacoes: obs,
        itens,
      });
      if (r?.erro) setErro(r.erro);
    });
  }

  return (
    <form onSubmit={enviar} className="form">
      <section className="cartao">
        <label className="campo">
          Cliente
          <select value={clienteId} onChange={(e) => escolherCliente(e.target.value)} required>
            <option value="">Escolha…</option>
            {clientes.map((c) => (
              <option key={c.id} value={c.id}>{c.contato ? `${c.contato} · ${c.empresa}` : c.empresa}</option>
            ))}
          </select>
        </label>
        {cliente?.observacoes && <p className="sub" style={{ margin: 0 }}>{cliente.observacoes}</p>}
        <label className="campo">
          Filial
          <select value={filialId} onChange={(e) => setFilialId(e.target.value)}>
            {filiais.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
          </select>
        </label>
        <div className="duas">
          <label className="campo">
            Desconto (%)
            <input inputMode="decimal" value={desconto} onChange={(e) => setDesconto(e.target.value)} />
          </label>
          <label className="campo">
            Pagamento
            <select value={pagamento} onChange={(e) => setPagamento(e.target.value)}>
              <option value="">—</option>
              <option>Boleto</option>
              <option>Cartão</option>
            </select>
          </label>
        </div>
        <label className="campo">
          Prazo
          <input value={prazo} onChange={(e) => setPrazo(e.target.value)} placeholder="30/60/90/120/150" />
        </label>
      </section>

      <h2>Itens</h2>
      {itens.map((it, i) => (
        <section key={i} className="cartao">
          <div className="duas">
            <label className="campo">
              Código
              <input value={it.codigo} onChange={(e) => mudarItem(i, "codigo", e.target.value)} inputMode="numeric" required />
            </label>
            <label className="campo">
              Cor
              <input value={it.cor ?? ""} onChange={(e) => mudarItem(i, "cor", e.target.value)} inputMode="numeric" />
            </label>
          </div>
          <label className="campo">
            Artigo
            <input value={it.descricao ?? ""} onChange={(e) => mudarItem(i, "descricao", e.target.value)} placeholder="Ex.: Felpudo Premium" />
          </label>
          <div className="duas">
            <label className="campo">
              Quantidade
              <input inputMode="decimal" value={String(it.quantidade).replace(".", ",")} onChange={(e) => mudarItem(i, "quantidade", e.target.value)} />
            </label>
            <label className="campo">
              Unidade
              <select value={it.unidade ?? "peça"} onChange={(e) => mudarItem(i, "unidade", e.target.value)}>
                <option>peça</option>
                <option>kg</option>
                <option>m</option>
              </select>
            </label>
          </div>
          <label className="campo">
            Preço de tabela (R$ por unidade)
            <input inputMode="decimal" value={precos[i] ?? ""} onChange={(e) => mudarPreco(i, e.target.value)} placeholder="0,00" />
          </label>
          <div className="linha">
            <span className="detalhe">Subtotal: {reais(it.quantidade * it.precoUnitario * (1 - desc / 100))}</span>
            {itens.length > 1 && (
              <button type="button" className="botao-sec" onClick={() => remover(i)}>Remover</button>
            )}
          </div>
        </section>
      ))}
      <button type="button" className="botao-sec" onClick={adicionar}>+ Adicionar item</button>

      <label className="campo">
        Observações
        <textarea value={obs} onChange={(e) => setObs(e.target.value)} rows={3} />
      </label>

      <div className="rodape-form">
        <div>
          <div className="valor" style={{ fontSize: 20 }}>{reais(total)}</div>
          <div className="detalhe">
            {falta > 0 ? `Faltam ${reais(falta)} para o mínimo de ${reais(minimo)}` : `Mínimo de ${reais(minimo)} atingido`}
          </div>
        </div>
        <button type="submit" className="botao" disabled={salvando}>{salvando ? "Salvando…" : "Salvar pedido"}</button>
      </div>
      {erro && <p className="aviso" style={{ margin: 0 }}>{erro}</p>}
    </form>
  );
}
