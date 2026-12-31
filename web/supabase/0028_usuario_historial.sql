-- Historial de cambios de cada usuario
create table if not exists usuario_historial (id serial primary key, id_usuario int not null, campo varchar(30) not null, antes text, despues text, motivo varchar(150), por varchar(100) not null, avisado boolean not null default false, fecha timestamptz not null default now());
create index if not exists usuario_historial_usuario on usuario_historial (id_usuario, fecha desc);
alter table usuario_historial enable row level security;
create policy app_facturacion_todo on usuario_historial for all to app_facturacion using (true) with check (true);
grant select, insert on usuario_historial to app_facturacion;
grant usage on sequence usuario_historial_id_seq to app_facturacion;
