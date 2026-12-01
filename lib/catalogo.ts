import dados from "./catalogo-eurotextil.json";

export type Faixa = { minimo: number | null; cores: string; preco: number | null };
export type ArtigoCatalogo = {
  codigo: string;
  descricao: string;
  unidade: string;
  preco: number | null;
  ipi: number | null;
  filiais: string[];
  faixas: Faixa[];
};

export const CATALOGO: ArtigoCatalogo[] = dados.artigos as ArtigoCatalogo[];
export const TABELA_ATUALIZADA_EM: string = dados.atualizadaEm;

// Na tabela da Euro: ES = Matriz, FL = Filial ES, SC = Filial SC.
const FILIAL: Record<string, string> = { ES: "Matriz", FL: "Filial ES", SC: "Filial SC" };
export function nomeFilialTabela(sigla: string): string {
  return FILIAL[sigla] ?? sigla;
}
export function ondeFica(a: ArtigoCatalogo): string {
  return a.filiais.length ? a.filiais.map(nomeFilialTabela).join(", ") : "—";
}

const porCodigo = new Map(CATALOGO.map((a) => [a.codigo, a]));
const porNome = new Map(CATALOGO.map((a) => [a.descricao.toUpperCase(), a]));

export function artigoPorCodigo(codigo: string): ArtigoCatalogo | undefined {
  return porCodigo.get(codigo.trim());
}
export function artigoPorNome(nome: string): ArtigoCatalogo | undefined {
  return porNome.get(nome.trim().toUpperCase());
}

function semAcento(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
}

// Busca por código ou por pedaços do nome, em qualquer ordem ("felpudo premium", "3886", "oxford 3,00").
export function buscarArtigos(termo: string): ArtigoCatalogo[] {
  const partes = semAcento(termo).split(/\s+/).filter(Boolean);
  if (!partes.length) return CATALOGO;
  return CATALOGO.filter((a) => {
    const texto = `${a.codigo} ${semAcento(a.descricao)}`;
    return partes.every((p) => texto.includes(p));
  });
}

export function textoFaixa(f: Faixa, unidade: string): string {
  const partes = [];
  if (f.minimo && f.minimo > 1) partes.push(`a partir de ${f.minimo.toLocaleString("pt-BR")} ${unidade}`);
  if (f.cores && f.cores !== "-") partes.push(`cor ${f.cores}`);
  return partes.join(", ");
}
