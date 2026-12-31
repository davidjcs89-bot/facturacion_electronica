-- Datos de contacto de la empresa (Configuración › Emisor)
alter table emisor add column if not exists contacto jsonb;
