import { NextResponse } from "next/server";
import { supabaseAnonimo } from "./supabase/anonimo";

// Respostas da porta de entrada. Aceita chamadas de qualquer site (ex.: aba do portal da Euro),
// porque quem decide o acesso é a chave, não o login do navegador.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
};

export function resposta(corpo: unknown, status = 200) {
  return NextResponse.json(corpo, { status, headers: CORS });
}

export function preflight() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

export function chaveDoPedido(req: Request): string | null {
  const h = req.headers.get("authorization") ?? "";
  const m = h.match(/^Bearer\s+(\S+)$/i);
  return m ? m[1] : null;
}

// Chama uma função do banco e traduz os erros para mensagens simples.
export async function chamar<T>(funcao: string, args: Record<string, unknown>): Promise<{ dados: T } | { erro: string; status: number }> {
  const db = supabaseAnonimo();
  if (!db) return { erro: "Sistema sem banco configurado.", status: 503 };
  const { data, error } = await db.rpc(funcao, args);
  if (error) {
    if (/chave invalida/.test(error.message)) return { erro: "Chave de acesso inválida ou apagada.", status: 401 };
    if (/could not find the function|does not exist/i.test(error.message)) {
      return { erro: "Falta rodar supabase/porta-de-entrada.sql no banco (veja a tela Acesso do Claude).", status: 503 };
    }
    return { erro: error.message, status: 400 };
  }
  return { dados: data as T };
}
