import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A tela Acesso do Claude mostra os comandos do banco que ficam neste arquivo.
  outputFileTracingIncludes: { "/acesso": ["./supabase/porta-de-entrada.sql"] },
};

export default nextConfig;
