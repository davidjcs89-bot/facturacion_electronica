-- Contabilidad fase 2: asientos contables y calificación tributaria para retenciones

-- Empresa: agente de retención y fecha desde la que se generan asientos automáticos
alter table emisor add column if not exists agente_retencion boolean not null default false;
alter table emisor add column if not exists cont_desde date;

-- Asientos (automáticos y manuales) y sus líneas
create table if not exists asiento (
  id serial primary key,
  id_emisor int not null,
  numero int not null,
  fecha date not null,
  tipo varchar(10) not null default 'auto',      -- auto | manual
  origen varchar(20) not null,                   -- factura, nota_credito, compra, pago_contado, retencion, gasto, cobro, pago, manual
  id_origen int,
  clase varchar(20),                             -- manuales: Ajuste, Apertura, Depreciación, Provisión, Cierre
  concepto varchar(300) not null,
  huella numeric(14,2),                          -- valor del documento al generar (si cambia, se regenera)
  id_usuario int,
  fecha_creacion timestamptz not null default now()
);
create unique index if not exists ux_asiento_origen on asiento (id_emisor, origen, id_origen) where tipo = 'auto';
create index if not exists ix_asiento_fecha on asiento (id_emisor, fecha);
create table if not exists asiento_linea (
  id serial primary key,
  id_asiento int not null references asiento(id) on delete cascade,
  codigo varchar(20) not null,
  debe numeric(14,2) not null default 0,
  haber numeric(14,2) not null default 0,
  detalle varchar(200)
);
create index if not exists ix_asiento_linea on asiento_linea (id_asiento);
create index if not exists ix_asiento_linea_codigo on asiento_linea (codigo);

-- Cuenta que usa cada tipo de movimiento automático (si no hay fila, se usa la del sistema)
create table if not exists cuenta_auto (
  id_emisor int not null,
  clave varchar(30) not null,
  codigo varchar(20) not null,
  primary key (id_emisor, clave)
);

-- Calificación tributaria por RUC (catastros del SRI y XML de compras) y correcciones manuales por empresa
create table if not exists sri_contribuyente (
  ruc varchar(13) primary key,
  razon_social varchar(300),
  gran_contribuyente boolean not null default false,
  contribuyente_especial boolean not null default false,
  agente_retencion boolean not null default false,
  rimpe boolean not null default false,
  fuente_gc varchar(120),
  fuente_ce varchar(120),
  fuente_ar varchar(120),
  fuente_rimpe varchar(120),
  actualizado timestamptz not null default now()
);
create table if not exists contacto_calificacion (
  id_emisor int not null,
  ruc varchar(13) not null,
  gran_contribuyente boolean,
  contribuyente_especial boolean,
  agente_retencion boolean,
  rimpe boolean,
  id_usuario int,
  fecha timestamptz not null default now(),
  primary key (id_emisor, ruc)
);
create table if not exists catastro_carga (
  id serial primary key,
  tipo varchar(30) not null,
  archivo varchar(200),
  total int not null,
  nuevos int not null,
  salen int not null,
  id_usuario int,
  fecha timestamptz not null default now()
);

-- Compras: qué se decidió sobre la retención
alter table compra add column if not exists ret_decision varchar(20);
alter table compra add column if not exists id_retencion int;

do $$ declare t text; begin
  foreach t in array array['asiento','asiento_linea','cuenta_auto','sri_contribuyente','contacto_calificacion','catastro_carga'] loop
    execute format('alter table %I enable row level security', t);
    if not exists (select 1 from pg_policies where tablename = t and policyname = 'app_facturacion_todo') then
      execute format('create policy app_facturacion_todo on %I for all to app_facturacion using (true) with check (true)', t);
    end if;
    execute format('grant select, insert, update, delete on %I to app_facturacion', t);
  end loop;
  foreach t in array array['asiento_id_seq','asiento_linea_id_seq','catastro_carga_id_seq'] loop
    execute format('grant usage on sequence %I to app_facturacion', t);
  end loop;
end $$;

-- Divad Closet: asientos automáticos desde el 01/01/2026
update emisor set cont_desde = '2026-01-01' where id = 14;
