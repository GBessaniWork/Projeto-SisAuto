export const dynamic = "force-dynamic";

import Link from "next/link";
import FormCliente from "@/components/FormCliente";
import { modoDemo } from "@/lib/dados";

export default function NovoCliente() {
  return (
    <>
      <Link href="/clientes" className="voltar">← Clientes</Link>
      <h1>Novo cliente</h1>
      {modoDemo() ? <p className="aviso">Para cadastrar clientes, ligue o Supabase e entre com sua conta.</p> : <FormCliente />}
    </>
  );
}
