-- Contabilidad fase 1: registro de ingresos y gastos

-- Compras: el IVA se guarda aparte y se puede marcar «por pagar»
alter table compra add column if not exists total_iva numeric(14,2);
alter table compra add column if not exists por_pagar boolean not null default false;
update compra c set total_iva = coalesce((select sum(i.valor) from impuestos_compra i where i.id_compra = c.id), greatest(coalesce(c.total,0) - coalesce(c.total_sin_impuestos,0), 0))
where total_iva is null;

-- Categorías de gastos: las del sistema (id_emisor null) y las propias de cada empresa
create table if not exists categoria_gasto (
  id serial primary key,
  id_emisor int,
  nombre varchar(60) not null,
  orden int not null default 100,
  activa boolean not null default true
);
create unique index if not exists ux_categoria_gasto on categoria_gasto (coalesce(id_emisor, 0), lower(nombre));
insert into categoria_gasto (id_emisor, nombre, orden)
select null, n, o from (values ('Arriendo',1),('Sueldos',2),('Servicios básicos',3),('Transporte',4),('Publicidad',5),('Honorarios',6),('Mantenimiento',7),('Otros',99)) v(n,o)
where not exists (select 1 from categoria_gasto where id_emisor is null and lower(nombre) = lower(v.n));

-- Gastos sin factura (o que se quieren clasificar)
create table if not exists gasto (
  id serial primary key,
  id_emisor int not null,
  fecha date not null,
  id_categoria int not null references categoria_gasto(id),
  detalle varchar(200) not null,
  valor numeric(14,2) not null check (valor > 0),
  forma_pago varchar(30) not null,
  por_pagar boolean not null default false,
  anulado boolean not null default false,
  id_usuario int,
  fecha_creacion timestamptz not null default now()
);
create index if not exists ix_gasto_emisor_fecha on gasto (id_emisor, fecha desc);

-- Cobros de facturas a crédito y pagos de compras / gastos por pagar
create table if not exists cobro (
  id serial primary key,
  id_emisor int not null,
  id_factura int not null,
  fecha date not null,
  valor numeric(14,2) not null check (valor > 0),
  forma varchar(30) not null,
  id_usuario int,
  fecha_creacion timestamptz not null default now()
);
create index if not exists ix_cobro_factura on cobro (id_factura);
create table if not exists pago (
  id serial primary key,
  id_emisor int not null,
  id_compra int,
  id_gasto int,
  fecha date not null,
  valor numeric(14,2) not null check (valor > 0),
  forma varchar(30) not null,
  id_usuario int,
  fecha_creacion timestamptz not null default now(),
  check ((id_compra is null) <> (id_gasto is null))
);
create index if not exists ix_pago_compra on pago (id_compra);
create index if not exists ix_pago_gasto on pago (id_gasto);

do $$ declare t text; begin
  foreach t in array array['categoria_gasto','gasto','cobro','pago'] loop
    execute format('alter table %I enable row level security', t);
    if not exists (select 1 from pg_policies where tablename = t and policyname = 'app_facturacion_todo') then
      execute format('create policy app_facturacion_todo on %I for all to app_facturacion using (true) with check (true)', t);
    end if;
    execute format('grant select, insert, update, delete on %I to app_facturacion', t);
    execute format('grant usage on sequence %I to app_facturacion', t || '_id_seq');
  end loop;
end $$;
