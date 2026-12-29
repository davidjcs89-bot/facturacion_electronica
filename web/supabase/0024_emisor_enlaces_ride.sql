-- Redes y página web al pie del PDF de las facturas
alter table emisor add column if not exists enlaces_ride jsonb;
