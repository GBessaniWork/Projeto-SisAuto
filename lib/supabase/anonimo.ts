import { createClient } from "@supabase/supabase-js";
import { supabaseChave, supabaseUrl } from "./config";

// Cliente do Supabase sem login: só serve para chamar as funções da porta de entrada,
// que conferem a chave de acesso antes de ler ou gravar qualquer coisa.
export function supabaseAnonimo() {
  const url = supabaseUrl();
  const chave = supabaseChave();
  if (!url || !chave) return null;
  return createClient(url, chave, { auth: { persistSession: false, autoRefreshToken: false } });
}
