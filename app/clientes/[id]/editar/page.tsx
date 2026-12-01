import Link from "next/link";
import { notFound } from "next/navigation";
import FormCliente from "@/components/FormCliente";
import { listarClientes } from "@/lib/dados";

export const dynamic = "force-dynamic";

export default async function EditarCliente({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = (await listarClientes()).find((x) => x.id === id);
  if (!c) notFound();
  return (
    <>
      <Link href={`/clientes/${id}`} className="voltar">← {c.contato ?? c.empresa}</Link>
      <h1>Editar cliente</h1>
      <FormCliente cliente={c} />
    </>
  );
}
