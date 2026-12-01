import ListaArtigos from "@/components/ListaArtigos";
import { TABELA_ATUALIZADA_EM } from "@/lib/catalogo";

export default function PaginaArtigos() {
  return (
    <>
      <div className="cabecalho">
        <div>
          <h1>Artigos</h1>
          <p className="sub" style={{ margin: "4px 0 0" }}>
            Tabela de preços da Eurotextil{TABELA_ATUALIZADA_EM ? ` de ${TABELA_ATUALIZADA_EM}` : ""}
          </p>
        </div>
      </div>
      <ListaArtigos />
    </>
  );
}
