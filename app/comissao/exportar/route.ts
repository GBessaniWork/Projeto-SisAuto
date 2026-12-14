import ExcelJS from "exceljs";
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { comissaoDoMes, nomeMes, type ComissaoDoMes } from "@/lib/comissao";
import { dataCurta, percentualDoPedido, reais } from "@/lib/regras";
import { nomeStatus } from "@/lib/tipos";

export const dynamic = "force-dynamic";

// GET /comissao/exportar?mes=2026-12&formato=pdf|xlsx: baixa a comissão do mês.
// Fica atrás do login (middleware), como a tela de comissão.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const formato = url.searchParams.get("formato") === "xlsx" ? "xlsx" : "pdf";
  const dados = await comissaoDoMes(url.searchParams.get("mes") ?? undefined);
  const nome = `comissao-${dados.mes ?? "sem-pedidos"}.${formato}`;

  const corpo = formato === "xlsx" ? await planilha(dados) : await pdf(dados);
  return new Response(corpo, {
    headers: {
      "Content-Type":
        formato === "xlsx"
          ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          : "application/pdf",
      "Content-Disposition": `attachment; filename="${nome}"`,
      "Cache-Control": "no-store",
    },
  });
}

function titulo(d: ComissaoDoMes) {
  return d.mes ? `Comissão de ${nomeMes(d.mes)}` : "Comissão";
}

// Tira o espaço especial que o toLocaleString põe depois do "R$".
function dinheiro(v: number) {
  return reais(v).replace(/\s/g, " ");
}

async function planilha(d: ComissaoDoMes): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(d.mes ? nomeMes(d.mes) : "Comissão");
  ws.columns = [
    { header: "Faturado em", key: "data", width: 12 },
    { header: "Pedido", key: "pedido", width: 11 },
    { header: "Cliente", key: "contato", width: 18 },
    { header: "Empresa", key: "empresa", width: 34 },
    { header: "Filial", key: "filial", width: 12 },
    { header: "Status", key: "status", width: 18 },
    { header: "NF", key: "nf", width: 10 },
    { header: "Valor pedido", key: "valor", width: 14 },
    { header: "Valor nota", key: "nota", width: 14 },
    { header: "% Comissão", key: "pct", width: 12 },
    { header: "Comissão", key: "comissao", width: 14 },
  ];
  const moeda = '"R$" #,##0.00';
  for (const { pedido: p, cliente: c, comissao } of d.linhas) {
    ws.addRow({
      data: p.faturadoEm ? new Date(`${p.faturadoEm}T12:00:00`) : "não faturado",
      pedido: p.numeroFabrica ?? "",
      contato: c?.contato ?? "",
      empresa: c?.empresa ?? "",
      filial: p.filial ?? "",
      status: nomeStatus(p.status),
      nf: p.notaFiscal ?? "",
      valor: p.valorTotal,
      nota: p.valorFaturado,
      pct: percentualDoPedido(p) / 100,
      comissao,
    });
  }
  const total = ws.addRow({ empresa: "Total (valor final)", nota: d.vendido, comissao: d.total });
  total.font = { bold: true };
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: "frozen", ySplit: 1 }];
  ws.getColumn("data").numFmt = "dd/mm/yyyy";
  ws.getColumn("valor").numFmt = moeda;
  ws.getColumn("nota").numFmt = moeda;
  ws.getColumn("comissao").numFmt = moeda;
  ws.getColumn("pct").numFmt = "0.00%";
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

// Corta o texto para caber na coluna.
function caber(t: string, fonte: PDFFont, tam: number, largura: number) {
  if (fonte.widthOfTextAtSize(t, tam) <= largura) return t;
  while (t.length > 1 && fonte.widthOfTextAtSize(`${t}…`, tam) > largura) t = t.slice(0, -1);
  return `${t}…`;
}

async function pdf(d: ComissaoDoMes): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(titulo(d));
  const fonte = await doc.embedFont(StandardFonts.Helvetica);
  const negrito = await doc.embedFont(StandardFonts.HelveticaBold);
  const cinza = rgb(0.4, 0.4, 0.37);
  const linhaCor = rgb(0.88, 0.88, 0.85);

  // A4 deitado, para caber todas as colunas.
  const L = 841.89, A = 595.28, M = 36;
  const cols: { nome: string; w: number; dir?: boolean }[] = [
    { nome: "Faturado", w: 62 },
    { nome: "Pedido", w: 58 },
    { nome: "Cliente", w: 100 },
    { nome: "Empresa", w: 132 },
    { nome: "Filial", w: 56 },
    { nome: "Status", w: 88 },
    { nome: "NF", w: 48 },
    { nome: "Valor pedido", w: 76, dir: true },
    { nome: "Valor nota", w: 76, dir: true },
    { nome: "%", w: 34, dir: true },
    { nome: "Comissão", w: 68, dir: true },
  ];
  const tam = 9;

  let pag = doc.addPage([L, A]);
  let y = A - M;

  const escrever = (txt: string[], f: PDFFont) => {
    let x = M;
    cols.forEach((c, i) => {
      const t = caber(txt[i] ?? "", f, tam, c.w - 6);
      const tx = c.dir ? x + c.w - 6 - f.widthOfTextAtSize(t, tam) : x;
      pag.drawText(t, { x: tx, y, size: tam, font: f });
      x += c.w;
    });
  };
  const cabecalho = () => {
    escrever(cols.map((c) => c.nome), negrito);
    y -= 6;
    pag.drawLine({ start: { x: M, y }, end: { x: L - M, y }, thickness: 0.8, color: cinza });
    y -= 14;
  };

  pag.drawText(titulo(d), { x: M, y: y - 6, size: 18, font: negrito });
  y -= 34;
  const resumo = `Valor final ${dinheiro(d.vendido)}   ·   Comissão ${dinheiro(d.total)}   ·   ${d.linhas.length} pedido${d.linhas.length === 1 ? "" : "s"}`;
  pag.drawText(resumo, { x: M, y, size: 11, font: fonte });
  y -= 16;
  if (d.semPercentual) {
    pag.drawText("Alguns pedidos estão sem percentual de comissão e não entram no total.", { x: M, y, size: 9, font: fonte, color: cinza });
    y -= 14;
  }
  pag.drawText("Comissão no mês do faturamento, sobre o valor da nota; pedido a faturar entra pelo valor do pedido.", { x: M, y, size: 9, font: fonte, color: cinza });
  y -= 14;
  y -= 10;
  cabecalho();

  for (const { pedido: p, cliente: c, comissao } of d.linhas) {
    if (y < M + 30) {
      pag = doc.addPage([L, A]);
      y = A - M;
      cabecalho();
    }
    escrever(
      [
        p.faturadoEm ? dataCurta(p.faturadoEm) : "a faturar",
        p.numeroFabrica ?? "",
        c?.contato ?? "",
        c?.empresa ?? "",
        p.filial ?? "",
        nomeStatus(p.status),
        p.notaFiscal ?? "",
        dinheiro(p.valorTotal),
        p.valorFaturado == null ? "—" : dinheiro(p.valorFaturado),
        `${percentualDoPedido(p).toLocaleString("pt-BR")}%`,
        comissao == null ? "—" : dinheiro(comissao),
      ],
      fonte,
    );
    y -= 6;
    pag.drawLine({ start: { x: M, y }, end: { x: L - M, y }, thickness: 0.4, color: linhaCor });
    y -= 13;
  }

  if (y < M + 20) {
    pag = doc.addPage([L, A]);
    y = A - M;
  }
  escrever(["", "", "", "Total (valor final)", "", "", "", "", dinheiro(d.vendido), "", dinheiro(d.total)], negrito);

  const paginas = doc.getPages();
  paginas.forEach((pg, i) =>
    pg.drawText(`Página ${i + 1} de ${paginas.length}`, { x: L - M - 70, y: M - 16, size: 8, font: fonte, color: cinza }),
  );
  return doc.save();
}
