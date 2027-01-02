-- RUC de empresas borradas por la limpieza: si se registran otra vez, entran sin días de prueba gratis
create table if not exists ruc_borrado (ruc varchar(13) primary key, razon_social text, fecha timestamptz not null default now());
alter table ruc_borrado enable row level security;
create policy app_facturacion_todo on ruc_borrado for all to app_facturacion using (true) with check (true);
grant select, insert on ruc_borrado to app_facturacion;

-- Los RUC válidos de la limpieza del 01/01/2027 (tomados del log)
insert into ruc_borrado (ruc, razon_social)
select m[1], trim(m[2]) from log l, regexp_matches(l.mensaje, '\d+ (\d{13}) ([^;]+);', 'g') m
where l.mensaje like 'Limpieza (manual%'
on conflict do nothing;

-- La limpieza nocturna (lib/limpieza.ts) guarda el RUC antes de borrar cada emisor
