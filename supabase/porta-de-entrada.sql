-- Porta de entrada do Claude: deixa o atendimento automático registrar pedidos e notas,
-- usando uma chave que o representante gera no sistema (tela "Acesso do Claude").
-- A chave só serve para estas funções: ler clientes, registrar pedido e marcar faturado.
-- Pode rodar mais de uma vez sem problema.

create table if not exists chaves_acesso (
  id uuid primary key default gen_random_uuid(),
  representante_id uuid not null default auth.uid() references representantes(id) on delete cascade,
  nome text not null default 'Claude',
  hash text not null unique,                -- a chave em si não fica guardada, só o "resumo" dela
  final text not null,                      -- últimos caracteres, para reconhecer a chave
  criada_em timestamptz not null default now(),
  usada_em timestamptz
);
alter table chaves_acesso enable row level security;
drop policy if exists "proprio" on chaves_acesso;
create policy "proprio" on chaves_acesso for all
  using (representante_id = auth.uid()) with check (representante_id = auth.uid());
grant select, insert, update, delete on chaves_acesso to authenticated;

-- Confere a chave e devolve de qual representante ela é.
create or replace function public.api_representante(chave text) returns uuid
language plpgsql security definer set search_path = public as $$
declare rep uuid;
begin
  update chaves_acesso set usada_em = now()
   where hash = encode(sha256(convert_to(coalesce(chave, ''), 'UTF8')), 'hex')
   returning representante_id into rep;
  if rep is null then
    raise exception 'chave invalida' using errcode = '28000';
  end if;
  return rep;
end $$;
revoke execute on function public.api_representante(text) from public, anon, authenticated;

-- Clientes do representante (para achar o cliente do PDF).
create or replace function public.api_clientes(chave text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare rep uuid := api_representante(chave);
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', id, 'empresa', empresa, 'contato', contato, 'cnpj', cnpj, 'desconto', desconto,
      'prazo', prazo, 'forma_pagamento', forma_pagamento))
    from clientes where representante_id = rep), '[]'::jsonb);
end $$;

-- Registra (ou atualiza) um pedido. Procura pelo id do pedido, depois pelo número do portal.
-- Pedido já faturado, entregue ou cancelado não é alterado. O status nunca volta para trás.
create or replace function public.api_registrar_pedido(chave text, dados jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  rep uuid := api_representante(chave);
  cli uuid := nullif(dados->>'cliente_id', '')::uuid;
  ped uuid := nullif(dados->>'pedido_id', '')::uuid;
  numero text := nullif(dados->>'numero_fabrica', '');
  fil uuid;
  st status_pedido := coalesce(nullif(dados->>'status', ''), 'aprovado')::status_pedido;
  st_antigo status_pedido;
  cli_antigo uuid;
  cliente_novo boolean := false;
  nc jsonb := dados->'novo_cliente';
begin
  if st in ('faturado', 'entregue', 'cancelado') then
    raise exception 'use marcar faturado para notas';
  end if;
  if ped is not null then
    select status, cliente_id into st_antigo, cli_antigo from pedidos where id = ped and representante_id = rep;
    if not found then raise exception 'pedido nao encontrado'; end if;
  elsif numero is not null then
    select id, status, cliente_id into ped, st_antigo, cli_antigo from pedidos
     where representante_id = rep and numero_fabrica = numero
     order by criado_em desc limit 1;
  end if;

  if cli is not null and not exists (select 1 from clientes where id = cli and representante_id = rep) then
    raise exception 'cliente nao encontrado';
  end if;
  if cli is null then
    cli := cli_antigo;
  end if;
  if cli is null then
    if nc is null or coalesce(nc->>'empresa', '') = '' then
      raise exception 'falta o cliente';
    end if;
    insert into clientes (representante_id, empresa, cnpj, telefone, prazo, forma_pagamento, desconto, observacoes)
    values (rep, nc->>'empresa', nc->>'cnpj', nc->>'telefone', nc->>'prazo', nc->>'forma_pagamento',
            coalesce((nc->>'desconto')::numeric, 0), nc->>'observacoes')
    returning id into cli;
    cliente_novo := true;
  end if;

  select f.id into fil from filiais f join fabricas fb on fb.id = f.fabrica_id
   where fb.representante_id = rep and f.nome = dados->>'filial' limit 1;

  if st_antigo in ('faturado', 'entregue', 'cancelado') then
    return jsonb_build_object('pedido_id', ped, 'cliente_id', cli, 'alterado', false, 'status', st_antigo);
  end if;
  if st_antigo is not null and st_antigo > st then
    st := st_antigo;
  end if;

  if ped is null then
    insert into pedidos (representante_id, cliente_id, filial_id, numero_fabrica, status, forma_pagamento,
                         prazo, desconto, valor_total, observacoes)
    values (rep, cli, fil, numero, st, nullif(dados->>'forma_pagamento', ''), nullif(dados->>'prazo', ''),
            coalesce((dados->>'desconto')::numeric, 0), coalesce((dados->>'valor_total')::numeric, 0),
            nullif(dados->>'observacoes', ''))
    returning id into ped;
  else
    update pedidos set
      cliente_id = cli,
      filial_id = coalesce(fil, filial_id),
      numero_fabrica = coalesce(numero, numero_fabrica),
      status = st,
      forma_pagamento = coalesce(nullif(dados->>'forma_pagamento', ''), forma_pagamento),
      prazo = coalesce(nullif(dados->>'prazo', ''), prazo),
      desconto = coalesce((dados->>'desconto')::numeric, desconto),
      valor_total = coalesce((dados->>'valor_total')::numeric, valor_total),
      observacoes = coalesce(nullif(dados->>'observacoes', ''), observacoes),
      atualizado_em = now()
    where id = ped;
    delete from itens_pedido where pedido_id = ped;
  end if;

  insert into itens_pedido (pedido_id, codigo, descricao, cor, quantidade, unidade, preco_unitario)
  select ped, i->>'codigo', i->>'descricao', nullif(i->>'cor', ''), (i->>'quantidade')::numeric,
         i->>'unidade', (i->>'preco_unitario')::numeric
    from jsonb_array_elements(coalesce(dados->'itens', '[]'::jsonb)) i;

  if st_antigo is distinct from st then
    insert into historico_status (pedido_id, status, nota) values (ped, st, 'Registrado pelo Claude');
  end if;

  return jsonb_build_object('pedido_id', ped, 'cliente_id', cli, 'cliente_novo', cliente_novo,
                            'filial', (select nome from filiais where id = fil), 'status', st, 'alterado', true);
end $$;

-- Marca como faturado o pedido com esse número do portal e guarda a nota.
create or replace function public.api_marcar_faturado(chave text, numero_pedido text, nota text,
  emitida date default null, valor numeric default null, transportadora text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  rep uuid := api_representante(chave);
  ped uuid;
  st_antigo status_pedido;
begin
  select id, status into ped, st_antigo from pedidos
   where representante_id = rep and numero_fabrica = numero_pedido
   order by criado_em desc limit 1;
  if ped is null then
    return jsonb_build_object('achou', false);
  end if;
  if not exists (select 1 from notas_fiscais where pedido_id = ped and numero = nota) then
    insert into notas_fiscais (pedido_id, numero, emitida_em, valor, transportadora)
    values (ped, nota, emitida, valor, transportadora);
  elsif valor is not null then
    -- A nota já existia: atualiza o valor final (comissão é sobre o valor da nota).
    update notas_fiscais set valor = api_marcar_faturado.valor
     where pedido_id = ped and numero = api_marcar_faturado.nota;
  end if;
  if st_antigo not in ('faturado', 'entregue', 'cancelado') then
    update pedidos set status = 'faturado', atualizado_em = now() where id = ped;
    insert into historico_status (pedido_id, status, nota) values (ped, 'faturado', 'Nota ' || nota || ' (pelo Claude)');
  end if;
  return jsonb_build_object('achou', true, 'pedido_id', ped, 'status_anterior', st_antigo);
end $$;

-- Nome da empresa sem acentos, pontos e espaços, para comparar cadastros.
create or replace function public.norm_empresa(t text) returns text
language sql immutable as $$
  select upper(regexp_replace(translate(coalesce(t, ''),
    'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇáàâãäéèêëíìîïóòôõöúùûüç',
    'AAAAAEEEEIIIIOOOOOUUUUCaaaaaeeeeiiiiooooouuuuc'), '[^A-Za-z0-9]', '', 'g'))
$$;

-- Importa pedidos da planilha de comissão (sem itens). Atualiza o pedido que já tem o mesmo número.
-- Cada linha: numero, status, valor, comissao (%), data (aaaa-mm-dd), empresa, contato, cliente_id, observacoes.
create or replace function public.api_importar_planilha(chave text, linhas jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  rep uuid := api_representante(chave);
  l jsonb;
  cli uuid;
  ped uuid;
  st status_pedido;
  st_antigo status_pedido;
  pct numeric;
  criados int := 0;
  atualizados int := 0;
  clientes_novos int := 0;
begin
  for l in select * from jsonb_array_elements(coalesce(linhas, '[]'::jsonb)) loop
    st := coalesce(nullif(l->>'status', ''), 'faturado')::status_pedido;
    pct := nullif(l->>'comissao', '')::numeric;
    cli := nullif(l->>'cliente_id', '')::uuid;
    if cli is not null and not exists (select 1 from clientes where id = cli and representante_id = rep) then
      raise exception 'cliente nao encontrado';
    end if;
    if cli is null then
      select id into cli from clientes
       where representante_id = rep and norm_empresa(empresa) = norm_empresa(l->>'empresa')
       order by criado_em limit 1;
    end if;
    if cli is null then
      insert into clientes (representante_id, empresa, contato, observacoes)
      values (rep, l->>'empresa', nullif(l->>'contato', ''), 'Cadastrado pelo Claude a partir da planilha de comissão.')
      returning id into cli;
      clientes_novos := clientes_novos + 1;
    end if;

    ped := null;
    st_antigo := null;
    select id, status into ped, st_antigo from pedidos
     where representante_id = rep and numero_fabrica = l->>'numero'
       and (comissao_percentual is null or comissao_percentual = pct)
     order by (comissao_percentual = pct) desc nulls last, criado_em
     limit 1;

    if ped is null then
      insert into pedidos (representante_id, cliente_id, numero_fabrica, status, valor_total, comissao_percentual,
                           observacoes, criado_em, atualizado_em)
      values (rep, cli, l->>'numero', st, coalesce((l->>'valor')::numeric, 0), pct, nullif(l->>'observacoes', ''),
              coalesce((l->>'data')::date::timestamptz + interval '12 hours', now()), now())
      returning id into ped;
      insert into historico_status (pedido_id, status, em, nota)
      values (ped, st, coalesce((l->>'data')::date::timestamptz + interval '12 hours', now()), 'Importado da planilha de comissão');
      criados := criados + 1;
    else
      if st_antigo <> 'cancelado' and st_antigo < st then
        update pedidos set status = st where id = ped;
        insert into historico_status (pedido_id, status, nota) values (ped, st, 'Atualizado pela planilha de comissão');
      end if;
      update pedidos set
        valor_total = coalesce((l->>'valor')::numeric, valor_total),
        comissao_percentual = coalesce(pct, comissao_percentual),
        observacoes = coalesce(observacoes, nullif(l->>'observacoes', '')),
        atualizado_em = now()
      where id = ped;
      atualizados := atualizados + 1;
    end if;
  end loop;
  return jsonb_build_object('criados', criados, 'atualizados', atualizados, 'clientes_novos', clientes_novos);
end $$;

-- Lista os pedidos (para conferir antes de apagar testes).
create or replace function public.api_listar_pedidos(chave text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare rep uuid := api_representante(chave);
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', p.id, 'numero', p.numero_fabrica, 'status', p.status, 'valor', p.valor_total,
      'comissao', p.comissao_percentual, 'cliente', coalesce(c.contato, c.empresa), 'empresa', c.empresa,
      'criado_em', p.criado_em, 'itens', (select count(*) from itens_pedido i where i.pedido_id = p.id),
      'observacoes', p.observacoes) order by p.criado_em)
    from pedidos p join clientes c on c.id = p.cliente_id
    where p.representante_id = rep), '[]'::jsonb);
end $$;

-- Apaga pedidos pelo id (itens, notas e histórico vão junto).
create or replace function public.api_excluir_pedidos(chave text, ids uuid[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare rep uuid := api_representante(chave); n int;
begin
  delete from pedidos where representante_id = rep and id = any(ids);
  get diagnostics n = row_count;
  return jsonb_build_object('apagados', n);
end $$;

grant execute on function public.api_clientes(text) to anon, authenticated;
grant execute on function public.api_registrar_pedido(text, jsonb) to anon, authenticated;
grant execute on function public.api_marcar_faturado(text, text, text, date, numeric, text) to anon, authenticated;
grant execute on function public.api_importar_planilha(text, jsonb) to anon, authenticated;
grant execute on function public.api_listar_pedidos(text) to anon, authenticated;
grant execute on function public.api_excluir_pedidos(text, uuid[]) to anon, authenticated;
