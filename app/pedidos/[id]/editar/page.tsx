import Link from "next/link";
import { notFound } from "next/navigation";
import FormPedido from "@/components/FormPedido";
import { buscarPedido, listarClientes, listarFiliais } from "@/lib/dados";

export const dynamic = "force-dynamic";

export default async function EditarPedido({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [pedido, clientes, filiais] = await Promise.all([buscarPedido(id), listarClientes(), listarFiliais()]);
  if (!pedido) notFound();
  return (
    <>
      <Link href={`/pedidos/${id}`} className="voltar">← Pedido</Link>
      <h1>Editar pedido</h1>
      <FormPedido clientes={clientes} filiais={filiais} pedido={pedido} />
    </>
  );
}
