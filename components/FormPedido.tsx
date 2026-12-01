"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { salvarPedido } from "@/lib/acoes/pedidos";
import { importarPrevia } from "@/lib/acoes/previa";
import { cadastrarClienteDaPrevia } from "@/lib/acoes/clientes";
import type { Previa } from "@/lib/previa";
import { precoComDesconto, reais, totalComDesconto } from "@/lib/regras";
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
  clientes: clientesIniciais,
  filiais,
  pedido,
  clienteInicial,
}: {
  clientes: Cliente[];
  filiais: Filial[];
  pedido?: PedidoDetalhe;
  clienteInicial?: string;
}) {
  const [clientes, setClientes] = useState<Cliente[]>(clientesIniciais);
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

  const [importando, setImportando] = useState(false);
  const [resumoImport, setResumoImport] = useState<string[] | null>(null);
  // Cliente do PDF que ainda não está cadastrado (com o desconto calculado pelos preços).
  const [novoCliente, setNovoCliente] = useState<{ p: Previa; desconto: number } | null>(null);
  const [cadastrando, setCadastrando] = useState(false);

  async function cadastrarDoPdf() {
    if (!novoCliente) return;
    const { p, desconto: d } = novoCliente;
    setCadastrando(true);
    const obs = [
      p.codigoCliente ? `Cód. no portal: ${p.codigoCliente}` : null,
      [p.endereco, p.bairro].filter(Boolean).join(" - ") || null,
      [p.cidade, p.uf].filter(Boolean).join("/") || null,
      p.email,
    ].filter(Boolean).join("\n");
    const r = await cadastrarClienteDaPrevia({
      empresa: p.cliente ?? "",
      cnpj: p.cnpj,
      telefone: p.telefone,
      prazo: p.prazo,
      formaPagamento: pagamento || null,
      desconto: d,
      observacoes: obs || null,
    });
    setCadastrando(false);
    if ("erro" in r) {
      setResumoImport((a) => [...(a ?? []), r.erro]);
      return;
    }
    const c: Cliente = { ...r, cnpj: p.cnpj, telefone: p.telefone, desejos: [] };
    setClientes((l) => (l.some((x) => x.id === c.id) ? l : [...l, c].sort((a, b) => a.empresa.localeCompare(b.empresa))));
    setClienteId(c.id);
    setNovoCliente(null);
    setResumoImport((a) => [(a ?? [""])[0], `Cliente ${c.empresa} cadastrado com ${d}% de desconto e prazo ${p.prazo ?? "—"}.`]);
  }

  async function lerPdf(arquivo: File | undefined) {
    if (!arquivo) return;
    setImportando(true);
    setResumoImport(null);
    const f = new FormData();
    f.append("pdf", arquivo);
    const r = await importarPrevia(f);
    setImportando(false);
    if ("erro" in r) {
      setResumoImport([r.erro]);
      return;
    }
    aplicarPrevia(r, arquivo.name);
  }

  function aplicarPrevia(p: Previa, nomeArquivo?: string) {
    const avisos: string[] = [];
    // Cliente: compara a razão social do PDF com a empresa cadastrada.
    const limpar = (t: string) => t.normalize("NFD").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
    const alvo = p.cliente ? limpar(p.cliente) : "";
    const cnpj = p.cnpj ? limpar(p.cnpj) : "";
    const achado =
      (cnpj ? clientes.find((c) => c.cnpj && limpar(c.cnpj) === cnpj) : undefined) ??
      (alvo
        ? clientes.find((c) => limpar(c.empresa) === alvo) ??
          clientes.find((c) => limpar(c.empresa).includes(alvo) || alvo.includes(limpar(c.empresa)))
        : undefined);
    let d = numero(desconto);
    if (achado) {
      setClienteId(achado.id);
      d = achado.desconto;
      setPagamento(achado.formaPagamento ?? "");
    } else if (p.cliente) {
      avisos.push(`Cliente "${p.cliente}" não está cadastrado. Cadastre pelo botão abaixo ou escolha na lista.`);
    }
    if (p.prazo) {
      setPrazo(p.prazo);
      if (!achado?.formaPagamento && /^\d+(\/\d+)*$/.test(p.prazo)) setPagamento("Boleto");
    }

    // Desconto: confere se o preço do PDF bate com tabela menos o desconto do cliente.
    const bate = (dd: number) =>
      p.itens.every((i) => {
        const t = artigoPorCodigo(i.codigo)?.preco;
        return t == null || Math.abs(precoComDesconto(t, dd) - i.valorUnitario) <= 0.005;
      });
    if (!bate(d)) {
      const comTabela = p.itens.find((i) => artigoPorCodigo(i.codigo)?.preco);
      const t = comTabela ? artigoPorCodigo(comTabela.codigo)!.preco! : 0;
      const calc = t ? Math.round((1 - comTabela!.valorUnitario / t) * 100) : d;
      if (calc !== d && bate(calc)) d = calc;
    }
    setDesconto(String(d));

    // Artigos: um por código, com as cores embaixo.
    const novos: Artigo[] = [];
    const diferentes: string[] = [];
    const siglas = new Set<string>();
    for (const i of p.itens) {
      let a = novos.find((x) => x.codigo === i.codigo);
      if (!a) {
        const cat = artigoPorCodigo(i.codigo);
        const tabelaBate = cat?.preco != null && Math.abs(precoComDesconto(cat.preco, d) - i.valorUnitario) <= 0.005;
        // Sem tabela (ou preço especial): acha o preço de tabela que, com o desconto, dá o valor do PDF.
        const base = Math.round((i.valorUnitario / (1 - d / 100)) * 100) / 100;
        const preco = tabelaBate
          ? cat!.preco!
          : [0, -0.01, 0.01, -0.02, 0.02].map((x) => Math.round((base + x) * 100) / 100).find((v) => Math.abs(precoComDesconto(v, d) - i.valorUnitario) <= 0.005) ?? base;
        if (cat?.preco != null && !tabelaBate) diferentes.push(i.codigo);
        cat?.filiais.forEach((f) => siglas.add(f));
        a = {
          codigo: i.codigo,
          descricao: cat?.descricao ?? i.descricao,
          unidade: cat?.unidade ?? ({ MT: "m", KG: "kg", UN: "peça" } as Record<string, string>)[i.unidade] ?? "peça",
          preco: preco.toFixed(2).replace(".", ","),
          cores: [],
        };
        novos.push(a);
      }
      a.cores.push({ cor: i.cor, qtd: String(i.quantidade).replace(".", ",") });
    }
    setArtigos(novos);

    // Filial: se todos os artigos ficam numa filial só, já escolhe ela.
    // Depósito: o que está escrito no PDF; senão o nome do arquivo; senão a filial onde ficam todos os artigos.
    const nomeArq = (nomeArquivo ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
    const doArquivo = /MATRIZ/.test(nomeArq) ? "Matriz" : /\bSC\b/.test(nomeArq) ? "Filial SC" : /FILIAL ES|\bES\b/.test(nomeArq) ? "Filial ES" : null;
    const deposito = p.deposito ?? doArquivo ?? (siglas.size === 1 ? nomeFilialTabela([...siglas][0]) : null);
    const filialPdf = deposito ? filiais.find((x) => x.nome === deposito) : undefined;
    if (filialPdf) setFilialId(filialPdf.id);
    else avisos.push("Não identifiquei o depósito do pedido. Confira a filial.");

    const totalPdf = p.total ?? p.itens.reduce((t, i) => t + i.quantidade * i.valorUnitario, 0);
    avisos.unshift(
      `Importei ${novos.length} artigo(s) e ${p.itens.length} cor(es) do PDF${achado ? ` de ${achado.contato ?? achado.empresa}` : ""}${filialPdf ? `, ${filialPdf.nome}` : ""}, com ${d}% de desconto. Total no PDF: ${reais(totalPdf)}.`,
    );
    if (diferentes.length) avisos.push(`Preço diferente da tabela de hoje nos artigos ${diferentes.join(", ")}: usei o preço do PDF.`);
    setResumoImport(avisos);
    setNovoCliente(!achado && p.cliente ? { p, desconto: d } : null);
  }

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
      {!pedido && (
        <section className="cartao" style={{ gap: 8 }}>
          <label className="botao-sec" style={{ cursor: "pointer" }}>
            {importando ? "Lendo o PDF…" : "Importar PDF da prévia do portal"}
            <input
              type="file"
              accept="application/pdf,.pdf"
              style={{ display: "none" }}
              disabled={importando}
              onChange={(e) => {
                lerPdf(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
          {resumoImport ? (
            resumoImport.map((t, k) => (
              <p key={k} className={k === 0 ? "detalhe" : "aviso"} style={{ margin: 0 }}>{t}</p>
            ))
          ) : (
            <span className="detalhe">Preenche cliente, prazo, artigos, cores, quantidades e preços sozinho.</span>
          )}
          {novoCliente && (
            <button type="button" className="botao" onClick={cadastrarDoPdf} disabled={cadastrando}>
              {cadastrando ? "Cadastrando…" : `Cadastrar ${novoCliente.p.cliente}`}
            </button>
          )}
          {novoCliente && (
            <span className="detalhe">
              {[novoCliente.p.cnpj && `CNPJ ${novoCliente.p.cnpj}`, [novoCliente.p.cidade, novoCliente.p.uf].filter(Boolean).join("/"), novoCliente.p.telefone, `${novoCliente.desconto}% de desconto`].filter(Boolean).join(" · ")}
            </span>
          )}
        </section>
      )}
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
                  value={a.preco ? reais(precoComDesconto(numero(a.preco), desc)).replace("R$", "").trim() : ""}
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
                {reais(qtdArtigo * precoComDesconto(numero(a.preco), desc))}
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
