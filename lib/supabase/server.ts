import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { supabaseChave, supabaseUrl } from "./config";

export function supabaseConfigurado(): boolean {
  return Boolean(supabaseUrl() && supabaseChave());
}

// Cliente do Supabase que usa o login de quem está acessando (cookies).
export async function supabaseServidor() {
  if (!supabaseConfigurado()) return null;
  const loja = await cookies();
  return createServerClient(
    supabaseUrl()!,
    supabaseChave()!,
    {
      cookies: {
        getAll: () => loja.getAll(),
        setAll: (lista) => {
          try {
            lista.forEach(({ name, value, options }) => loja.set(name, value, options));
          } catch {
            // Chamado de um Server Component: o middleware renova a sessão.
          }
        },
      },
    },
  );
}
