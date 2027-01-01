-- Compras por XML: recordar qué código del proveedor corresponde a qué artículo propio
create table if not exists producto_proveedor (
  id serial primary key,
  id_emisor int not null,
  ruc_proveedor varchar(20) not null,
  codigo_proveedor varchar(300) not null,
  id_producto int not null references producto(id) on delete cascade,
  fecha timestamptz not null default now(),
  unique (id_emisor, ruc_proveedor, codigo_proveedor)
);
alter table producto_proveedor enable row level security;
create policy app_facturacion_todo on producto_proveedor for all to app_facturacion using (true) with check (true);
grant select, insert, update, delete on producto_proveedor to app_facturacion;
grant usage on sequence producto_proveedor_id_seq to app_facturacion;

-- La línea de la compra guarda el artículo al que sumó stock (para anular aunque el código sea distinto o largo)
alter table detalle_compra add column if not exists id_producto int;

-- Notas de crédito: si al autorizarse devuelven los artículos a la bodega
alter table nota_credito add column if not exists devolver_stock boolean not null default false;
alter table nota_credito add column if not exists stock_devuelto boolean not null default false;

-- Índices para reportes y compras
create index if not exists ix_compra_emisor_fecha on compra (id_emisor, fecha desc);
create index if not exists ix_detalle_compra_compra on detalle_compra (id_compra);
create index if not exists ix_detalle_retencion_retencion on detalle_retencion (id_retencion);
create index if not exists ix_productos_x_bodega_producto on productos_x_bodega (id_producto, id_bodega);
