-- Documentos legales (términos y privacidad) y aceptación de cada usuario
create table if not exists documento_legal (id serial primary key, tipo varchar(20) not null check (tipo in ('terminos','privacidad')), version int not null, resumen text, texto text not null, vigente_desde date not null, publicado boolean not null default false, por varchar(100) not null, fecha timestamptz not null default now(), fecha_publicacion timestamptz, unique (tipo, version));
create table if not exists aceptacion_legal (id_usuario int not null, id_documento int not null references documento_legal(id), fecha timestamptz not null default now(), ip varchar(64), navegador varchar(300), primary key (id_usuario, id_documento));
alter table documento_legal enable row level security; alter table aceptacion_legal enable row level security;
create policy app_facturacion_todo on documento_legal for all to app_facturacion using (true) with check (true);
create policy app_facturacion_todo on aceptacion_legal for all to app_facturacion using (true) with check (true);
grant select, insert, update, delete on documento_legal to app_facturacion; grant select, insert on aceptacion_legal to app_facturacion;
grant usage on sequence documento_legal_id_seq to app_facturacion;
