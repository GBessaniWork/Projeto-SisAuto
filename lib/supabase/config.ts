// Lê a configuração do Supabase tolerando erros comuns ao colar os valores:
// espaços, barra no final ou o endereço copiado com "/rest/v1" no fim.
export function supabaseUrl(): string | undefined {
  const bruto = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!bruto) return undefined;
  return bruto.replace(/\/(rest|auth)\/v1\/?$/, "").replace(/\/+$/, "");
}

export function supabaseChave(): string | undefined {
  return process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || undefined;
}
