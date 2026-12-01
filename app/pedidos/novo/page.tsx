import Link from "next/link";
import FormPedido from "@/components/FormPedido";
import { listarClientes, listarFiliais, modoDemo } from "@/lib/dados";

export const dynamic = "force-dynamic";

export default async function NovoPedido({ searchParams }: { searchParams: Promise<{ cliente?: string }> }) {
  const { cliente } = await searchParams;
  if (modoDemo()) {
    return (
      <>
        <Link href="/" className="voltar">← Pedidos</Link>
        <p className="aviso">Para lançar pedidos, ligue o Supabase e entre com sua conta.</p>
      </>
    );
  }
  const [clientes, filiais] = await Promise.all([listarClientes(), listarFiliais()]);
  return (
    <>
      <Link href="/" className="voltar">← Pedidos</Link>
      <h1>Novo pedido</h1>
      {clientes.length === 0 ? (
        <p className="aviso">Cadastre ou importe seus clientes primeiro, em <Link href="/clientes">Clientes</Link>.</p>
      ) : (
        <FormPedido clientes={clientes} filiais={filiais} clienteInicial={cliente} />
      )}
    </>
  );
}
