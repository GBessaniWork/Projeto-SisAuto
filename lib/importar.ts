import { artigoPorCodigo, nomeFilialTabela } from "./catalogo";
import type { Previa } from "./previa";
import { precoComDesconto } from "./regras";

// Regras para transformar o PDF do portal em pedido. Usadas na tela do pedido e na porta de entrada do Claude.

type ClienteParaAchar = { id: string; empresa: string; cnpj?: string | null };

const limpar = (t: string) => t.normalize("NFD").replace(/[^A-Za-z0-9]/g, "").toUpperCase();

// Acha o cliente pela razão social: igual, ou um nome contido no outro.
export function acharPorNome<C extends ClienteParaAchar>(nome: string | null | undefined, clientes: C[]): C | undefined {
  const alvo = nome ? limpar(nome) : "";
  if (!alvo) return undefined;
  return (
    clientes.find((c) => limpar(c.empresa) === alvo) ??
    clientes.find((c) => limpar(c.empresa).includes(alvo) || alvo.includes(limpar(c.empresa)))
  );
}

// Acha o cliente do PDF: primeiro pelo CNPJ, depois pela razão social.
export function acharCliente<C extends ClienteParaAchar>(p: Previa, clientes: C[]): C | undefined {
  const cnpj = p.cnpj ? limpar(p.cnpj) : "";
  return (cnpj ? clientes.find((c) => c.cnpj && limpar(c.cnpj) === cnpj) : undefined) ?? acharPorNome(p.cliente, clientes);
}

// Confere se o preço do PDF bate com tabela menos o desconto; se não bater, calcula o desconto pelos preços.
export function descontoDaPrevia(p: Previa, desconto: number): number {
  const bate = (dd: number) =>
    p.itens.every((i) => {
      const t = artigoPorCodigo(i.codigo)?.preco;
      return t == null || Math.abs(precoComDesconto(t, dd) - i.valorUnitario) <= 0.005;
    });
  if (bate(desconto)) return desconto;
  const comTabela = p.itens.find((i) => artigoPorCodigo(i.codigo)?.preco);
  const t = comTabela ? artigoPorCodigo(comTabela.codigo)!.preco! : 0;
  const calc = t ? Math.round((1 - comTabela!.valorUnitario / t) * 100) : desconto;
  return calc !== desconto && bate(calc) ? calc : desconto;
}

export type ArtigoDaPrevia = {
  codigo: string;
  descricao: string;
  unidade: string;
  preco: number; // preço de tabela, sem desconto
  cores: { cor: string; quantidade: number }[];
};

// Um artigo por código, com as cores embaixo. "diferentes" = artigos com preço diferente da tabela de hoje.
export function artigosDaPrevia(p: Previa, desconto: number) {
  const artigos: ArtigoDaPrevia[] = [];
  const diferentes: string[] = [];
  const siglas = new Set<string>();
  for (const i of p.itens) {
    let a = artigos.find((x) => x.codigo === i.codigo);
    if (!a) {
      const cat = artigoPorCodigo(i.codigo);
      const tabelaBate = cat?.preco != null && Math.abs(precoComDesconto(cat.preco, desconto) - i.valorUnitario) <= 0.005;
      // Sem tabela (ou preço especial): acha o preço de tabela que, com o desconto, dá o valor do PDF.
      const base = Math.round((i.valorUnitario / (1 - desconto / 100)) * 100) / 100;
      const preco = tabelaBate
        ? cat!.preco!
        : [0, -0.01, 0.01, -0.02, 0.02]
            .map((x) => Math.round((base + x) * 100) / 100)
            .find((v) => Math.abs(precoComDesconto(v, desconto) - i.valorUnitario) <= 0.005) ?? base;
      if (cat?.preco != null && !tabelaBate) diferentes.push(i.codigo);
      cat?.filiais.forEach((f) => siglas.add(f));
      a = {
        codigo: i.codigo,
        descricao: cat?.descricao ?? i.descricao,
        unidade: cat?.unidade ?? ({ MT: "m", KG: "kg", UN: "peça" } as Record<string, string>)[i.unidade] ?? "peça",
        preco,
        cores: [],
      };
      artigos.push(a);
    }
    a.cores.push({ cor: i.cor, quantidade: i.quantidade });
  }
  return { artigos, diferentes, siglas };
}

// Depósito: o que está escrito no PDF; senão o nome do arquivo; senão a filial onde ficam todos os artigos.
export function depositoDaPrevia(p: Previa, nomeArquivo: string | undefined, siglas: Set<string>): string | null {
  const nomeArq = (nomeArquivo ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
  const doArquivo = /MATRIZ/.test(nomeArq) ? "Matriz" : /\bSC\b/.test(nomeArq) ? "Filial SC" : /FILIAL ES|\bES\b/.test(nomeArq) ? "Filial ES" : null;
  return p.deposito ?? doArquivo ?? (siglas.size === 1 ? nomeFilialTabela([...siglas][0]) : null);
}
