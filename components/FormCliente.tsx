import BotaoEnviar from "./BotaoEnviar";
import { salvarCliente } from "@/lib/acoes/clientes";
import type { Cliente } from "@/lib/tipos";

export default function FormCliente({ cliente }: { cliente?: Cliente & { telefone?: string | null; cnpj?: string | null } }) {
  return (
    <form action={salvarCliente} className="form">
      {cliente && <input type="hidden" name="id" value={cliente.id} />}
      <section className="cartao">
        <label className="campo">
          Empresa (razão social usada no portal)
          <input name="empresa" required defaultValue={cliente?.empresa ?? ""} />
        </label>
        <label className="campo">
          Contato (nome no WhatsApp)
          <input name="contato" defaultValue={cliente?.contato ?? ""} />
        </label>
        <div className="duas">
          <label className="campo">
            Telefone
            <input name="telefone" type="tel" inputMode="tel" defaultValue={cliente?.telefone ?? ""} />
          </label>
          <label className="campo">
            CNPJ
            <input name="cnpj" inputMode="numeric" defaultValue={cliente?.cnpj ?? ""} />
          </label>
        </div>
      </section>
      <section className="cartao">
        <h2>Regras</h2>
        <div className="duas">
          <label className="campo">
            Desconto (%)
            <input name="desconto" inputMode="decimal" defaultValue={String(cliente?.desconto ?? 0).replace(".", ",")} />
          </label>
          <label className="campo">
            Pagamento
            <select name="forma_pagamento" defaultValue={cliente?.formaPagamento ?? ""}>
              <option value="">—</option>
              <option>Boleto</option>
              <option>Cartão</option>
            </select>
          </label>
        </div>
        <label className="campo">
          Prazo
          <input name="prazo" placeholder="30/60/90/120/150" defaultValue={cliente?.prazo ?? ""} />
        </label>
        <label className="campo">
          Observações
          <textarea name="observacoes" rows={3} defaultValue={cliente?.observacoes ?? ""} />
        </label>
      </section>
      <section className="cartao">
        <label className="campo">
          Lista de desejos (um artigo por linha)
          <textarea name="desejos" rows={5} defaultValue={cliente?.desejos.join("\n") ?? ""} />
        </label>
      </section>
      <BotaoEnviar texto="Salvar cliente" enviando="Salvando…" />
    </form>
  );
}
