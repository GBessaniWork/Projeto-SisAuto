# SisAuto

Sistema para representantes comerciais: atendimento no WhatsApp, pedidos com regras por cliente, acompanhamento de notas e comissão.

## Fases
1. **Painel de clientes, pedidos e comissão** (em construção)
2. Notas, romaneios e boletos automáticos
3. WhatsApp oficial (API do WhatsApp Business)
4. Preparar para outros representantes e fábricas

## Tecnologia (Fase 1)
- Next.js (painel web, funciona no celular e no computador)
- Supabase (banco de dados Postgres + login)
- Hospedagem na Vercel

O modelo de dados está em `supabase/schema.sql`.

## Como rodar
```
npm install
npm run dev
```
Abra http://localhost:3000. Sem o arquivo `.env.local` o painel abre em modo demonstração.
Para usar dados reais:
1. Crie um projeto no Supabase e rode `supabase/schema.sql` no SQL Editor.
2. Ligue o Supabase ao projeto da Vercel (ou preencha `.env.local` a partir de `.env.example`).
3. Abra o painel, crie sua conta e, em Clientes, toque em "Importar meus clientes".

Com o Supabase ligado, o painel pede login e cada representante só vê os próprios dados (Row Level Security).

O painel é pensado primeiro para o celular e pode ser instalado na tela inicial ("Adicionar à tela de início").

## Porta de entrada do Claude

O atendimento automático registra pedidos e notas pelo endereço do sistema, com uma chave gerada na tela **Acesso do Claude** (link no fim da tela de Pedidos).

1. Rode `supabase/porta-de-entrada.sql` uma vez no SQL Editor do Supabase (a tela mostra o botão para copiar).
2. Gere a chave na tela e passe para o Claude. No banco fica só o sha256 dela; apagar a chave corta o acesso.

- `POST /api/pedidos` (multipart: `pdf`, `status`, `numero`, `pedido_id`, `simular=1`): lê o PDF do portal e cria ou atualiza o pedido. Cliente novo é cadastrado com os dados do PDF.
- `POST /api/pedidos/faturado` (JSON: `pedido`, `nota`, `emitida`, `valor`, `transportadora`): marca o pedido como faturado e guarda a nota.

- `POST /api/importar` (JSON `linhas`): importa pedidos da planilha de comissão (número, status, valor, %, mês, empresa). Pedido com o mesmo número é atualizado.
- `GET /api/pedidos` lista os pedidos; `DELETE /api/pedidos` (JSON `ids`) apaga pedidos.

As rotas usam `Authorization: Bearer <chave>` e só chamam funções do banco que conferem a chave. O status nunca volta para trás, e pedido faturado não é alterado.
