-- Modo demostración: una empresa SIN firma electrónica puede conocer el sistema con topes,
-- para que nadie pueda llenar la base (robots o mala intención). Al cargar la firma, los topes desaparecen.
create table if not exists uso_demo (id bigserial primary key, id_emisor int not null, fecha timestamptz not null default now());
create index if not exists uso_demo_emisor on uso_demo (id_emisor, fecha);
alter table uso_demo enable row level security;
drop policy if exists app_facturacion_todo on uso_demo;
create policy app_facturacion_todo on uso_demo for all to app_facturacion using (true) with check (true);
grant select, insert, delete on uso_demo to app_facturacion;
grant usage on sequence uso_demo_id_seq to app_facturacion;

-- Tope por tabla (args: columna del emisor, máximo, nombre para el mensaje) + máximo 120 guardados por hora
create or replace function demo_limite() returns trigger language plpgsql security definer set search_path = public as $$
declare
  emi int := (to_jsonb(new) ->> tg_argv[0])::int;
  maximo int := tg_argv[1]::int;
  n int;
begin
  if emi is null or exists (select 1 from firma_emisor f where f.id_emisor = emi) then return new; end if;
  execute format('select count(*) from %I where %I = $1', tg_table_name, tg_argv[0]) into n using emi;
  if n >= maximo then
    raise exception 'Modo demostración: llegó al límite de % %. Cargue su firma electrónica (Configuración › Emisor y firma) para seguir sin límites.', maximo, tg_argv[2];
  end if;
  delete from uso_demo where id_emisor = emi and fecha < now() - interval '1 day';
  insert into uso_demo (id_emisor) values (emi);
  if (select count(*) from uso_demo where id_emisor = emi and fecha > now() - interval '1 hour') > 120 then
    raise exception 'Modo demostración: demasiadas acciones seguidas. Por seguridad puede guardar hasta 120 veces por hora; intente en unos minutos.';
  end if;
  return new;
end $$;

-- Líneas de una factura en modo demostración: máximo 30
create or replace function demo_limite_lineas() returns trigger language plpgsql security definer set search_path = public as $$
declare emi int; n int;
begin
  select f.id_emisor into emi from factura f where f.id = new.id_factura;
  if emi is null or exists (select 1 from firma_emisor x where x.id_emisor = emi) then return new; end if;
  select count(*) into n from detalle_factura where id_factura = new.id_factura;
  if n >= 30 then raise exception 'Modo demostración: máximo 30 artículos por factura. Cargue su firma electrónica para seguir sin límites.'; end if;
  return new;
end $$;

drop trigger if exists demo_limite on clientes;        create trigger demo_limite before insert on clientes        for each row execute function demo_limite('id_emisor', '50', 'contactos');
drop trigger if exists demo_limite on producto;        create trigger demo_limite before insert on producto        for each row execute function demo_limite('id_emisor', '50', 'artículos');
drop trigger if exists demo_limite on factura;         create trigger demo_limite before insert on factura         for each row execute function demo_limite('id_emisor', '20', 'facturas');
drop trigger if exists demo_limite on nota_credito;    create trigger demo_limite before insert on nota_credito    for each row execute function demo_limite('id_emisor', '10', 'notas de crédito');
drop trigger if exists demo_limite on proforma;        create trigger demo_limite before insert on proforma        for each row execute function demo_limite('id_emisor', '10', 'proformas');
drop trigger if exists demo_limite on pedido;          create trigger demo_limite before insert on pedido          for each row execute function demo_limite('id_emisor', '10', 'pedidos');
drop trigger if exists demo_limite on compra;          create trigger demo_limite before insert on compra          for each row execute function demo_limite('id_emisor', '20', 'compras');
drop trigger if exists demo_limite_lineas on detalle_factura; create trigger demo_limite_lineas before insert on detalle_factura for each row execute function demo_limite_lineas();
