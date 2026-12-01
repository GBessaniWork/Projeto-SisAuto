import { inflateSync } from "node:zlib";

// Lê o PDF de pré-visualização (ou do pedido) gerado pelo portal da Eurotextil.
// O PDF é feito pelo JasperReports: cada texto vem como "x y Tm ... (texto)Tj".

export type LinhaPrevia = { codigo: string; descricao: string; unidade: string; cor: string; quantidade: number; valorUnitario: number };
export type Previa = {
  cliente: string | null; // razão social, sem o código do portal
  codigoCliente: string | null;
  prazo: string | null;
  cnpj: string | null;
  endereco: string | null;
  bairro: string | null;
  cidade: string | null;
  uf: string | null;
  telefone: string | null;
  email: string | null;
  itens: LinhaPrevia[];
  total: number | null;
};

type Celula = { x: number; texto: string };

function textoPdf(s: string): string {
  return s
    .replace(/\\([0-7]{1,3})/g, (_, o) => String.fromCharCode(parseInt(o, 8)))
    .replace(/\\(.)/g, "$1");
}

function linhasDoPdf(pdf: Buffer): Celula[][] {
  const bin = pdf.toString("latin1");
  const linhas: Celula[][] = [];
  let pos = 0;
  while (true) {
    const ini = bin.indexOf("stream", pos);
    if (ini < 0) break;
    if (bin.slice(ini - 3, ini) === "end") {
      pos = ini + 6;
      continue;
    }
    let s = ini + 6;
    if (bin[s] === "\r") s++;
    if (bin[s] === "\n") s++;
    const fim = bin.indexOf("endstream", s);
    if (fim < 0) break;
    pos = fim + 9;
    let conteudo: string;
    try {
      conteudo = inflateSync(pdf.subarray(s, fim)).toString("latin1");
    } catch {
      continue;
    }
    if (!conteudo.includes("Tj")) continue;
    const celulas: (Celula & { y: number })[] = [];
    const re = /1 0 0 1 ([\d.]+) ([\d.]+) Tm[\s\S]*?\(((?:\\.|[^\\)])*)\)Tj/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(conteudo))) {
      const t = textoPdf(m[3]).trim();
      if (t) celulas.push({ x: Number(m[1]), y: Number(m[2]), texto: t });
    }
    // Junta na mesma linha os textos com alturas parecidas (rótulo e valor diferem ~2 pontos).
    celulas.sort((a, b) => b.y - a.y);
    let linha: Celula[] = [];
    let yLinha = Infinity;
    for (const c of celulas) {
      if (yLinha - c.y > 3) {
        if (linha.length) linhas.push(linha.sort((a, b) => a.x - b.x));
        linha = [];
        yLinha = c.y;
      }
      linha.push({ x: c.x, texto: c.texto });
    }
    if (linha.length) linhas.push(linha.sort((a, b) => a.x - b.x));
  }
  return linhas;
}

// "50,00" ou "1.250,00" (quantidade) / "BRL 2,808.00" (valores em formato americano)
function qtd(v: string): number {
  return Number(v.replace(/\./g, "").replace(",", ".")) || 0;
}
function brl(v: string): number {
  return Number(v.replace("BRL", "").trim().replace(/,/g, "")) || 0;
}

function depoisDe(linha: Celula[], rotulo: string): string | null {
  const i = linha.findIndex((c) => c.texto.startsWith(rotulo));
  if (i < 0) return null;
  const resto = linha[i].texto.slice(rotulo.length).trim();
  if (resto) return resto;
  const prox = linha[i + 1];
  return prox && !prox.texto.endsWith(":") ? prox.texto : null;
}

export function lerPrevia(pdf: Buffer): Previa {
  const linhas = linhasDoPdf(pdf);
  const previa: Previa = {
    cliente: null, codigoCliente: null, prazo: null, cnpj: null, endereco: null, bairro: null,
    cidade: null, uf: null, telefone: null, email: null, itens: [], total: null,
  };
  let cabecalho = true; // dados do cliente vêm antes da tabela de itens
  let atual: { codigo: string; descricao: string; unidade: string } | null = null;

  for (const l of linhas) {
    const textos = l.map((c) => c.texto);
    if (textos[0] === "Item") cabecalho = false;
    if (cabecalho && previa.cliente) {
      const campos: [keyof Previa, string][] = [
        ["endereco", "Endereco:"], ["bairro", "Bairro:"], ["cidade", "Cidade:"], ["uf", "UF:"],
        ["telefone", "Tel:"], ["cnpj", "CNPJ:"], ["email", "Email:"],
      ];
      for (const [campo, rotulo] of campos) {
        const v = depoisDe(l, rotulo);
        if (v && previa[campo] == null) (previa as Record<string, unknown>)[campo] = v.replace(/\s+/g, " ").trim();
      }
    }
    const razao = depoisDe(l, "Razao Social:");
    if (razao && !previa.cliente) {
      const m = razao.match(/^(\d+)\s*-\s*(.+)$/);
      previa.codigoCliente = m ? m[1] : null;
      previa.cliente = (m ? m[2] : razao).trim();
      continue;
    }
    const prazo = depoisDe(l, "Cond. Pagto.:");
    if (prazo && !previa.prazo) {
      previa.prazo = prazo;
      continue;
    }
    const iTotal = textos.findIndex((t) => t.startsWith("Total Pedido"));
    if (iTotal >= 0) {
      const v = textos.slice(iTotal).find((t) => t.startsWith("BRL"));
      if (v) previa.total = brl(v);
      continue;
    }
    if (textos.some((t) => t === "Total Item")) continue;

    // Linha de cor: "0/302" "50,00" "BRL 2.91" "BRL 145.50"
    const iCor = textos.findIndex((t) => /^\d+\/\d+$/.test(t));
    if (iCor < 0) continue;
    if (/^\d+$/.test(textos[0]) && iCor >= 2) {
      // Primeira cor do artigo: vem com código, descrição e unidade na frente.
      atual = { codigo: textos[0], descricao: textos.slice(1, iCor - 1).join(" "), unidade: textos[iCor - 1] };
    }
    if (!atual) continue;
    const [des, cor] = textos[iCor].split("/");
    const valores = textos.slice(iCor + 1);
    const quantidade = valores[0] ? qtd(valores[0]) : 0;
    const unit = valores.find((t) => t.startsWith("BRL"));
    previa.itens.push({
      codigo: atual.codigo,
      descricao: atual.descricao,
      unidade: atual.unidade,
      cor: des === "0" ? cor : `${des}/${cor}`,
      quantidade,
      valorUnitario: unit ? brl(unit) : 0,
    });
  }
  return previa;
}
