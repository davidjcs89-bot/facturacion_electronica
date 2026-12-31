-- Último ingreso de cada usuario (lista de usuarios del administrador)
alter table usuario add column if not exists ultimo_ingreso timestamptz;
