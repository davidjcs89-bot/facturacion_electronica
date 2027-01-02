-- Contabilidad: activación por el administrador y plan de cuentas de la Superintendencia de Compañías
-- Estado de contabilidad por empresa: 0 sin contabilidad, 1 solicitada, 2 activa, 3 rechazada
alter table emisor add column if not exists cont_estado smallint not null default 0;
alter table emisor add column if not exists cont_comentario varchar(300);
alter table emisor add column if not exists cont_motivo varchar(300);
alter table emisor add column if not exists cont_fecha timestamptz;

-- Plan de cuentas: las de la Superintendencia (id_emisor null) y las subcuentas propias de cada empresa
create table if not exists plan_cuenta (
  id serial primary key,
  id_emisor int,
  codigo varchar(20) not null,
  nombre varchar(200) not null,
  signo char(1) not null default 'P',
  fecha_creacion timestamptz not null default now()
);
create unique index if not exists ux_plan_cuenta on plan_cuenta (coalesce(id_emisor, 0), codigo);

-- Cuenta contable por categoría de gasto (la del sistema por defecto y la que elija cada empresa)
alter table categoria_gasto add column if not exists codigo_cuenta varchar(20);
create table if not exists categoria_cuenta (
  id_emisor int not null,
  id_categoria int not null references categoria_gasto(id),
  codigo varchar(20) not null,
  primary key (id_emisor, id_categoria)
);

do $$ declare t text; begin
  foreach t in array array['plan_cuenta','categoria_cuenta'] loop
    execute format('alter table %I enable row level security', t);
    if not exists (select 1 from pg_policies where tablename = t and policyname = 'app_facturacion_todo') then
      execute format('create policy app_facturacion_todo on %I for all to app_facturacion using (true) with check (true)', t);
    end if;
    execute format('grant select, insert, update, delete on %I to app_facturacion', t);
  end loop;
  execute 'grant usage on sequence plan_cuenta_id_seq to app_facturacion';
end $$;

-- El plan oficial de la Superintendencia (594 cuentas) lo carga la app la primera vez (src/lib/planScvs.ts)

update categoria_gasto set codigo_cuenta = v.c from (values
  ('Arriendo','5020209'),('Sueldos','5020201'),('Servicios básicos','5020218'),('Transporte','5020215'),
  ('Publicidad','5020211'),('Honorarios','5020205'),('Mantenimiento','5020208'),('Otros','5020229')) v(n, c)
where categoria_gasto.id_emisor is null and lower(categoria_gasto.nombre) = lower(v.n) and categoria_gasto.codigo_cuenta is null;

-- Por ahora solo DIVAD CLOSET CIA. LTDA. (emisor 14) tiene contabilidad
update emisor set cont_estado = 2, cont_fecha = now() where id = 14 and cont_estado <> 2;
