-- Configuración general del sistema (p. ej. «cerrar todas las sesiones»)
create table if not exists config_sistema (clave varchar(60) primary key, valor jsonb not null, fecha timestamptz not null default now());
alter table config_sistema enable row level security;
create policy app_facturacion_todo on config_sistema for all to app_facturacion using (true) with check (true);
grant select, insert, update, delete on config_sistema to app_facturacion;
