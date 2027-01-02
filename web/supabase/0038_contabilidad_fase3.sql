-- Contabilidad fase 3: retenciones que le hacen a la empresa y conciliación bancaria

-- Retenciones recibidas (las que los clientes le hacen a la empresa)
create table if not exists retencion_recibida (
  id serial primary key,
  id_emisor int not null,
  id_factura int,
  id_cliente int,
  ruc_agente varchar(13),
  nombre_agente varchar(300),
  numero varchar(20) not null,
  clave varchar(49),
  fecha date not null,
  renta numeric(14,2) not null default 0,
  iva numeric(14,2) not null default 0,
  detalle jsonb not null default '[]',
  origen varchar(10) not null,            -- clave | xml | manual
  anulada boolean not null default false,
  id_usuario int,
  fecha_creacion timestamptz not null default now()
);
create unique index if not exists ux_retencion_recibida_clave on retencion_recibida (id_emisor, clave) where clave is not null and not anulada;
create index if not exists ix_retencion_recibida on retencion_recibida (id_emisor, fecha);
create index if not exists ix_retencion_recibida_factura on retencion_recibida (id_factura);

-- Conciliación bancaria: cuentas, movimientos del estado de cuenta y su cruce
create table if not exists cuenta_bancaria (
  id serial primary key,
  id_emisor int not null,
  nombre varchar(100) not null,
  codigo_cuenta varchar(20) not null default '1010103',
  formato varchar(20) not null default 'auto',
  mapeo jsonb,
  activa boolean not null default true
);
create table if not exists extracto_mov (
  id serial primary key,
  id_emisor int not null,
  id_cuenta int not null references cuenta_bancaria(id),
  fecha date not null,
  detalle varchar(300) not null,
  valor numeric(14,2) not null,          -- positivo: entra; negativo: sale
  referencia varchar(60),
  huella varchar(80) not null,           -- evita cargar dos veces el mismo movimiento
  estado varchar(12) not null default 'pendiente',   -- pendiente | conciliado | ignorado
  origen varchar(20),                    -- cobro, factura, pago, pago_contado, gasto, retencion_recibida
  id_origen int,
  id_usuario int,
  fecha_carga timestamptz not null default now()
);
create unique index if not exists ux_extracto_huella on extracto_mov (id_cuenta, huella);
create index if not exists ix_extracto on extracto_mov (id_emisor, id_cuenta, fecha);

do $$ declare t text; begin
  foreach t in array array['retencion_recibida','cuenta_bancaria','extracto_mov'] loop
    execute format('alter table %I enable row level security', t);
    if not exists (select 1 from pg_policies where tablename = t and policyname = 'app_facturacion_todo') then
      execute format('create policy app_facturacion_todo on %I for all to app_facturacion using (true) with check (true)', t);
    end if;
    execute format('grant select, insert, update, delete on %I to app_facturacion', t);
    execute format('grant usage on sequence %I to app_facturacion', t || '_id_seq');
  end loop;
end $$;
