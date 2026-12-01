import { inflateSync } from "node:zlib";

// Lê o PDF de pré-visualização (ou do pedido) gerado pelo portal da Eurotextil.
// O PDF é feito pelo JasperReports: cada texto vem como "x y Tm ... (texto)Tj".

export type LinhaPrevia = { codigo: string; descricao: string; unidade: string; cor: string; quantidade: number; valorUnitario: number };
export type Previa = {
  cliente: string | null; // razão social, sem o código do portal
  codigoCliente: string | null;
  prazo: string | null;
  deposito: "Matriz" | "Filial ES" | "Filial SC" | null; // de qual depósito da Euro é o pedido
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

export function linhasDoPdf(pdf: Buffer): Celula[][] {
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
// Valores vêm como "BRL 2.91" / "BRL 2,808.00" (prévia) ou "BRL 10,55" / "BRL 1.249,12" (pedido).
function brl(v: string): number {
  const t = v.replace("BRL", "").trim();
  if (/,\d{1,2}$/.test(t)) return Number(t.replace(/\./g, "").replace(",", ".")) || 0;
  return Number(t.replace(/,/g, "")) || 0;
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
    cliente: null, codigoCliente: null, prazo: null, deposito: null, cnpj: null, endereco: null, bairro: null,
    cidade: null, uf: null, telefone: null, email: null, itens: [], total: null,
  };
  let cabecalho = true; // dados do cliente vêm antes da tabela de itens
  let atual: { codigo: string; descricao: string; unidade: string } | null = null;
  let colunas: Record<string, number> | null = null;
  let descricaoPendente = "";
  const artigos = new Map<string, { codigo: string; descricao: string; unidade: string }>();

  const topo: string[] = []; // textos do topo (dados da Eurotextil), antes do cliente
  for (const l of linhas) {
    const textos = l.map((c) => c.texto);
    if (!previa.cliente && !textos.some((t) => t.startsWith("Razao Social"))) topo.push(...textos);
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
    const iTotal = textos.findIndex((t) => /^total pedido/i.test(t));
    if (iTotal >= 0) {
      const v = textos.slice(iTotal).find((t) => t.startsWith("BRL"));
      if (v) previa.total = brl(v);
      continue;
    }

    // Cabeçalho da tabela: guarda onde fica cada coluna.
    if (textos[0] === "Item" && textos.some((t) => t.startsWith("Descri"))) {
      colunas = {};
      for (const c of l) colunas[c.texto] = c.x;
      continue;
    }
    if (!colunas) continue;

    if (textos.some((t) => /^total item$/i.test(t))) {
      atual = null; // próximas linhas de descrição são do próximo artigo
      continue;
    }

    const xUn = colunas["UN"] ?? 280;
    const esquerda = l.filter((c) => c.x < xUn - 15);
    const direita = l.filter((c) => c.x >= xUn - 15);
    const codigo = esquerda.find((c) => c.x < 60 && /^\d+$/.test(c.texto));
    const descricao = esquerda.filter((c) => c !== codigo).map((c) => c.texto).join(" ");

    if (!direita.length) {
      // Linha só com texto: pedaço da descrição que quebrou de linha.
      if (atual) atual.descricao = `${atual.descricao} ${descricao}`.trim();
      else descricaoPendente = `${descricaoPendente} ${descricao}`.trim();
      continue;
    }
    if (codigo) {
      atual = { codigo: codigo.texto, descricao: `${descricaoPendente} ${descricao}`.trim(), unidade: "" };
      descricaoPendente = "";
      artigos.set(atual.codigo, atual);
    }
    if (!atual) continue;

    // Cada valor da direita vai para a coluna de cabeçalho mais próxima.
    const valor: Record<string, string> = {};
    const nomes = Object.keys(colunas).filter((n) => colunas![n] >= xUn - 15);
    for (const c of direita) {
      const nome = nomes.reduce((a, b) => (Math.abs(colunas![b] - c.x) < Math.abs(colunas![a] - c.x) ? b : a));
      valor[nome] = c.texto;
    }
    let cor = valor["Des/Cor"] ?? "";
    if (!cor && valor["Cor"] != null) cor = `${valor["Des"] ?? "0"}/${valor["Cor"]}`;
    const [des, numCor] = cor.includes("/") ? cor.split("/") : ["0", cor];
    const quantidade = valor["Qtd"] ? qtd(valor["Qtd"]) : 0;
    if (!quantidade) continue;
    if (valor["UN"]) atual.unidade = valor["UN"];
    const itemAtual = atual;
    previa.itens.push({
      codigo: itemAtual.codigo,
      descricao: itemAtual.descricao,
      unidade: itemAtual.unidade,
      cor: des === "0" ? numCor : `${des}/${numCor}`,
      quantidade,
      valorUnitario: valor["Vl Unit"] ? brl(valor["Vl Unit"]) : 0,
    });
  }
  // A descrição pode ter terminado numa linha depois das cores: atualiza todas as cores do artigo.
  for (const it of previa.itens) {
    const a = artigos.get(it.codigo);
    if (a) {
      it.descricao = a.descricao;
      it.unidade = a.unidade || it.unidade;
    }
  }
  previa.deposito = depositoDoTopo(topo.join(" "));
  return previa;
}

// O topo do PDF diz qual empresa da Euro emitiu: "1 - MATRIZ ESPÍRITO SANTO" no pedido,
// ou endereço e CNPJ na prévia (05.038.925/0001-45 = Matriz, em Vila Velha/ES).
export function depositoDoTopo(texto: string): Previa["deposito"] {
  const t = texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  if (/FILIAL\W+(SANTA CATARINA|SC)\b/.test(t)) return "Filial SC";
  if (/FILIAL\W+(ESPIRITO SANTO|ES)\b/.test(t)) return "Filial ES";
  if (/\bMATRIZ\b/.test(t) || t.includes("05.038.925/0001-45")) return "Matriz";
  if (t.includes("05.038.925/")) {
    if (/ - SC\b|\/SC\b| SC CEP|SANTA CATARINA/.test(t)) return "Filial SC";
    if (/ - ES\b|\/ES\b|ESPIRITO SANTO/.test(t)) return "Filial ES";
  }
  return null;
}
