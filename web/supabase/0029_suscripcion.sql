-- Suscripción: pagos, avisos enviados y configuración
create table if not exists pago_suscripcion (id serial primary key, id_emisor int not null, estado varchar(12) not null default 'registrado', plan varchar(40), meses int, valor numeric(10,2), medio varchar(30), referencia varchar(80), fecha_pago date, hasta_antes date, hasta_nuevo date, por varchar(100) not null, fecha timestamptz not null default now());
create index if not exists pago_suscripcion_emisor on pago_suscripcion (id_emisor, fecha desc);
create table if not exists aviso_suscripcion (id_emisor int not null, fecha_hasta date not null, dias int not null, fecha timestamptz not null default now(), primary key (id_emisor, fecha_hasta, dias));
alter table pago_suscripcion enable row level security; alter table aviso_suscripcion enable row level security;
create policy app_facturacion_todo on pago_suscripcion for all to app_facturacion using (true) with check (true);
create policy app_facturacion_todo on aviso_suscripcion for all to app_facturacion using (true) with check (true);
grant select, insert, update on pago_suscripcion to app_facturacion; grant select, insert on aviso_suscripcion to app_facturacion;
grant usage on sequence pago_suscripcion_id_seq to app_facturacion;
