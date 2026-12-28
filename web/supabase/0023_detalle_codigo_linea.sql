-- Código propio de la línea (estilo del Excel) cuando se factura con el artículo genérico REFERENCIA
alter table detalle_factura add column if not exists codigo_linea varchar(25);
