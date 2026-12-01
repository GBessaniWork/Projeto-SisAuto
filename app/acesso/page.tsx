import { readFileSync } from "node:fs";
import path from "node:path";
import { headers } from "next/headers";
import Link from "next/link";
import CopiarTexto from "@/components/CopiarTexto";
import NovaChave from "@/components/NovaChave";
import { apagarChave } from "@/lib/acoes/chaves";
import { dataCurta } from "@/lib/regras";
import { supabaseServidor } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

function sqlDoBanco(): string {
  try {
    return readFileSync(path.join(process.cwd(), "supabase", "porta-de-entrada.sql"), "utf8");
  } catch {
    return "";
  }
}

// Acesso do Claude: chave para o atendimento automático registrar pedidos e notas no sistema.
export default async function PaginaAcesso() {
  const db = await supabaseServidor();
  const h = await headers();
  const site = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host") ?? ""}`;

  if (!db) {
    return (
      <>
        <h1>Acesso do Claude</h1>
        <p className="aviso">Entre com sua conta para gerar a chave.</p>
      </>
    );
  }

  const { data, error } = await db.from("chaves_acesso").select("id, final, criada_em, usada_em").order("criada_em");
  const faltaBanco = Boolean(error);
  const sql = faltaBanco ? sqlDoBanco() : "";

  return (
    <>
      <Link href="/" className="voltar">← Pedidos</Link>
      <div>
        <h1>Acesso do Claude</h1>
        <p className="sub" style={{ margin: "4px 0 0" }}>
          Com a chave, o atendimento automático registra aqui os pedidos confirmados e marca como faturado quando a nota sai.
          A chave só serve para isso: não lê nem apaga mais nada.
        </p>
      </div>

      {faltaBanco ? (
        <section className="cartao">
          <h2>Falta um passo no banco (uma vez só)</h2>
          <ol style={{ margin: 0, paddingLeft: 20, display: "flex", flexDirection: "column", gap: 6 }}>
            <li>Toque em &quot;Copiar comandos&quot; aqui embaixo.</li>
            <li>No Supabase, abra o projeto e vá em <b>SQL Editor</b>, depois em <b>New query</b>.</li>
            <li>Cole, toque em <b>Run</b> e espere aparecer &quot;Success&quot;.</li>
            <li>Volte aqui e atualize a página.</li>
          </ol>
          {sql ? <CopiarTexto texto={sql} rotulo="Copiar comandos" /> : <p className="aviso">Abra o arquivo supabase/porta-de-entrada.sql do projeto.</p>}
        </section>
      ) : (
        <>
          <section className="cartao">
            <h2>Chaves ativas</h2>
            {data?.length ? (
              data.map((c) => (
                <form key={c.id} action={apagarChave} className="linha" style={{ gap: 8 }}>
                  <input type="hidden" name="id" value={c.id} />
                  <span>
                    ••••{c.final} · criada {dataCurta(c.criada_em)}
                    <br />
                    <span className="sub">{c.usada_em ? `Último uso ${dataCurta(c.usada_em)}` : "Ainda não usada"}</span>
                  </span>
                  <button type="submit" className="botao-sec">Apagar</button>
                </form>
              ))
            ) : (
              <p className="sub" style={{ margin: 0 }}>Nenhuma chave ainda.</p>
            )}
          </section>
          <NovaChave />
          <p className="sub" style={{ margin: 0 }}>
            Se a chave vazar, apague e gere outra. Endereço do sistema para o Claude: {site}
          </p>
        </>
      )}
    </>
  );
}
