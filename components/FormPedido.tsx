"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { salvarPedido } from "@/lib/acoes/pedidos";
import { reais, totalComDesconto } from "@/lib/regras";
import { CATALOGO, artigoPorCodigo, artigoPorNome, nomeFilialTabela, ondeFica, textoFaixa, type ArtigoCatalogo } from "@/lib/catalogo";
import type { Cliente, Filial, ItemPedido, PedidoDetalhe } from "@/lib/tipos";

type Cor = { cor: string; qtd: string };
type Artigo = { codigo: string; descricao: string; unidade: string; preco: string; cores: Cor[] };

const corVazia = (): Cor => ({ cor: "", qtd: "" });
const artigoVazio = (): Artigo => ({ codigo: "", descricao: "", unidade: "peça", preco: "", cores: [corVazia()] });

// Junta as linhas salvas (uma por cor) de volta em artigos.
function agrupar(itens: ItemPedido[]): Artigo[] {
  const mapa = new Map<string, Artigo>();
  for (const i of itens) {
    const chave = [i.codigo, i.descricao ?? "", i.unidade ?? "", i.precoUnitario].join("|");
    if (!mapa.has(chave)) {
      mapa.set(chave, {
        codigo: i.codigo,
        descricao: i.descricao ?? "",
        unidade: i.unidade ?? "peça",
        preco: i.precoUnitario ? String(i.precoUnitario).replace(".", ",") : "",
        cores: [],
      });
    }
    mapa.get(chave)!.cores.push({ cor: i.cor ?? "", qtd: String(i.quantidade).replace(".", ",") });
  }
  return [...mapa.values()];
}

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
  const [artigos, setArtigos] = useState<Artigo[]>(pedido?.itens.length ? agrupar(pedido.itens) : [artigoVazio()]);
  const [erro, setErro] = useState<string | null>(null);
  // Campo que deve receber o cursor depois de criar uma cor ou um artigo novo.
  const [focar, setFocar] = useState<string | null>(null);
  useEffect(() => {
    if (!focar) return;
    const el = document.querySelector<HTMLInputElement>(`[data-foco="${focar}"]`);
    el?.focus();
    setFocar(null);
  }, [focar, artigos]);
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

  function mudarArtigo(i: number, campo: "codigo" | "descricao" | "unidade" | "preco", valor: string) {
    // Código ou nome da tabela da Euro preenchem o resto sozinhos.
    const achado: ArtigoCatalogo | undefined =
      campo === "codigo" ? artigoPorCodigo(valor) : campo === "descricao" ? artigoPorNome(valor) : undefined;
    setArtigos((l) =>
      l.map((a, n) => {
        if (n !== i) return a;
        const novo = { ...a, [campo]: valor };
        if (achado) {
          novo.codigo = achado.codigo;
          novo.descricao = achado.descricao;
          novo.unidade = achado.unidade;
          if (achado.preco != null) novo.preco = achado.preco.toFixed(2).replace(".", ",");
        }
        return novo;
      }),
    );
  }
  function mudarCor(i: number, j: number, campo: keyof Cor, valor: string) {
    setArtigos((l) =>
      l.map((a, n) => (n === i ? { ...a, cores: a.cores.map((c, m) => (m === j ? { ...c, [campo]: valor } : c)) } : a)),
    );
  }
  function adicionarCor(i: number) {
    setFocar(`cor-${i}-${artigos[i].cores.length}`);
    setArtigos((l) => l.map((a, n) => (n === i ? { ...a, cores: [...a.cores, corVazia()] } : a)));
  }
  function removerCor(i: number, j: number) {
    setArtigos((l) => l.map((a, n) => (n === i ? { ...a, cores: a.cores.filter((_, m) => m !== j) } : a)));
  }
  function adicionarArtigo() {
    setFocar(`codigo-${artigos.length}`);
    setArtigos((l) => [...l, artigoVazio()]);
  }
  function removerArtigo(i: number) {
    setArtigos((l) => l.filter((_, n) => n !== i));
  }

  // Cada cor vira uma linha do pedido.
  const itens: ItemPedido[] = useMemo(
    () =>
      artigos.flatMap((a) =>
        a.cores
          .filter((c) => numero(c.qtd) > 0)
          .map((c) => ({
            codigo: a.codigo,
            descricao: a.descricao,
            cor: c.cor,
            quantidade: numero(c.qtd),
            unidade: a.unidade,
            precoUnitario: numero(a.preco),
          })),
      ),
    [artigos],
  );

  const desc = numero(desconto);
  const total = useMemo(() => totalComDesconto(itens, desc), [itens, desc]);
  const filial = filiais.find((f) => f.id === filialId);
  const minimo = desc > 0 ? filial?.minimoComDesconto ?? 6000 : filial?.minimoTabelaCheia ?? 3000;
  const falta = Math.max(0, minimo - total);
  // Na busca de artigos, só aparecem os que existem na filial escolhida.
  const catalogoFilial = useMemo(
    () =>
      filial
        ? CATALOGO.filter((c) => c.filiais.length === 0 || c.filiais.some((f) => nomeFilialTabela(f) === filial.nome))
        : CATALOGO,
    [filial],
  );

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
      <datalist id="catalogo-codigos">
        {catalogoFilial.map((c) => <option key={c.codigo} value={c.codigo} label={c.descricao} />)}
      </datalist>
      <datalist id="catalogo-nomes">
        {catalogoFilial.map((c) => <option key={c.codigo} value={c.descricao} />)}
      </datalist>
      {artigos.map((a, i) => {
        const qtdArtigo = a.cores.reduce((t, c) => t + numero(c.qtd), 0);
        const daTabela = artigoPorCodigo(a.codigo);
        const foraDaFilial =
          daTabela && filial && daTabela.filiais.length > 0 && !daTabela.filiais.some((f) => nomeFilialTabela(f) === filial.nome);
        return (
          <section key={i} className="cartao">
            <div className="duas">
              <label className="campo">
                Código do artigo
                <input value={a.codigo} onChange={(e) => mudarArtigo(i, "codigo", e.target.value)} list="catalogo-codigos" data-foco={`codigo-${i}`} inputMode="numeric" autoComplete="off" required />
              </label>
              <label className="campo">
                Unidade
                <select value={a.unidade} onChange={(e) => mudarArtigo(i, "unidade", e.target.value)}>
                  <option>peça</option>
                  <option>kg</option>
                  <option>m</option>
                </select>
              </label>
            </div>
            <label className="campo">
              Artigo
              <input value={a.descricao} onChange={(e) => mudarArtigo(i, "descricao", e.target.value)} list="catalogo-nomes" autoComplete="off" placeholder="Digite o código ou o nome" />
            </label>
            {daTabela && (
              <div className="detalhe">
                Tabela: {daTabela.preco != null ? `${reais(daTabela.preco)}/${daTabela.unidade}` : "—"} · fica em {ondeFica(daTabela)}
                {daTabela.faixas.map((f, k) => (
                  <div key={k}>{textoFaixa(f, daTabela.unidade)}: {f.preco != null ? reais(f.preco) : "—"}</div>
                ))}
              </div>
            )}
            {foraDaFilial && (
              <p className="aviso" style={{ margin: 0 }}>
                Este artigo fica em {ondeFica(daTabela)}, não na {filial!.nome}. Itens de filiais diferentes vão em pedidos separados.
              </p>
            )}
            <div className="duas">
              <label className="campo">
                Preço de tabela (R$/{a.unidade})
                <input inputMode="decimal" value={a.preco} onChange={(e) => mudarArtigo(i, "preco", e.target.value)} placeholder="0,00" />
              </label>
              <label className="campo">
                {desc > 0 ? `Cliente, com ${desconto}%` : "Cliente (tabela cheia)"}
                <input
                  value={a.preco ? reais(numero(a.preco) * (1 - desc / 100)).replace("R$", "").trim() : ""}
                  readOnly
                  tabIndex={-1}
                  className="so-leitura"
                  aria-label="Preço para o cliente"
                />
              </label>
            </div>

            <div className="cores">
              <div className="cores-titulo">
                <span>Cor</span>
                <span>Qtd. ({a.unidade})</span>
                <span />
              </div>
              {a.cores.map((c, j) => (
                <div key={j} className="cor-linha">
                  <input
                    aria-label="Cor"
                    data-foco={`cor-${i}-${j}`}
                    value={c.cor}
                    onChange={(e) => mudarCor(i, j, "cor", e.target.value)}
                    onKeyDown={(e) => {
                      // Enter na cor vai para a quantidade.
                      if (e.key === "Enter") {
                        e.preventDefault();
                        setFocar(`qtd-${i}-${j}`);
                      }
                    }}
                    inputMode="numeric"
                    enterKeyHint="next"
                    placeholder="Nº"
                  />
                  <input
                    aria-label="Quantidade"
                    data-foco={`qtd-${i}-${j}`}
                    value={c.qtd}
                    onChange={(e) => mudarCor(i, j, "qtd", e.target.value)}
                    onKeyDown={(e) => {
                      // Enter na quantidade abre a próxima cor em vez de salvar o pedido.
                      if (e.key === "Enter") {
                        e.preventDefault();
                        if (j === a.cores.length - 1) adicionarCor(i);
                        else setFocar(`cor-${i}-${j + 1}`);
                      }
                    }}
                    inputMode="decimal"
                    enterKeyHint="next"
                    placeholder="0"
                  />
                  {a.cores.length > 1 ? (
                    <button type="button" className="botao-x" aria-label="Remover cor" onClick={() => removerCor(i, j)}>×</button>
                  ) : (
                    <span />
                  )}
                </div>
              ))}
              <button type="button" className="botao-sec" onClick={() => adicionarCor(i)}>+ Cor</button>
            </div>

            <div className="linha">
              <span className="detalhe">
                {a.cores.filter((c) => numero(c.qtd) > 0).length} cor(es) · {String(qtdArtigo).replace(".", ",")} {a.unidade} ·{" "}
                {reais(qtdArtigo * numero(a.preco) * (1 - desc / 100))}
              </span>
              {artigos.length > 1 && (
                <button type="button" className="botao-sec" onClick={() => removerArtigo(i)}>Remover artigo</button>
              )}
            </div>
          </section>
        );
      })}
      <button type="button" className="botao-sec" onClick={adicionarArtigo}>+ Adicionar artigo</button>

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
