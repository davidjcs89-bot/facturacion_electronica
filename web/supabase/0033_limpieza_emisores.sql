-- Limpieza de emisores sin uso: borra definitivamente un emisor y TODO lo suyo.
-- Seguridad: se niega si el emisor tiene algún comprobante AUTORIZADO (estado 6) o pagos de suscripción,
-- o si es el emisor 1 (Consumidor final del sistema).
create or replace function borrar_emisor_sin_uso(p_id int) returns text
language plpgsql security definer set search_path = public as $$
declare
  fac int[]; nc int[]; nd int[]; ret int[]; gui int[]; liq int[]; pro int[]; ped int[]; com int[]; ing int[]; tra int[];
  prods int[]; clis int[]; bods int[]; ptos int[]; usus int[]; n int;
begin
  if p_id = 1 then raise exception 'El emisor 1 es del sistema'; end if;
  if exists (select 1 from factura where id_emisor = p_id and estado = 6)
    or exists (select 1 from nota_credito where id_emisor = p_id and estado = 6)
    or exists (select 1 from nota_debito where id_emisior = p_id and estado = 6)
    or exists (select 1 from retencion where id_emisor = p_id and estado = 6)
    or exists (select 1 from guia_remision where id_emisor = p_id and estado = 6)
    or exists (select 1 from liquidacion_compra where id_emisor = p_id and estado = 6)
    or exists (select 1 from pago_suscripcion where id_emisor = p_id) then
    raise exception 'El emisor % tiene comprobantes autorizados o pagos: no se borra', p_id;
  end if;

  select array_agg(id) into fac from factura where id_emisor = p_id;
  select array_agg(id) into nc from nota_credito where id_emisor = p_id;
  select array_agg(id) into nd from nota_debito where id_emisior = p_id;
  select array_agg(id) into ret from retencion where id_emisor = p_id;
  select array_agg(id) into gui from guia_remision where id_emisor = p_id;
  select array_agg(id) into liq from liquidacion_compra where id_emisor = p_id;
  select array_agg(id) into pro from proforma where id_emisor = p_id;
  select array_agg(id) into ped from pedido where id_emisor = p_id;
  select array_agg(id) into com from compra where id_emisor = p_id;
  select array_agg(id) into ing from ingresos_bodega where id_emisor = p_id;
  select array_agg(id) into tra from transferencia_inventario where id_emisor = p_id;
  select array_agg(id) into prods from producto where id_emisor = p_id;
  select array_agg(id) into clis from clientes where id_emisor = p_id;
  select array_agg(id) into bods from bodegas where id_emisor = p_id;
  select array_agg(id) into ptos from puntos_emisior where id_emisor = p_id;
  select array_agg(id) into usus from usuario where id_emisor = p_id;

  -- XML, cola y correos de sus comprobantes
  delete from documentos_electronicos where (id_tipo_comprobante = 1 and id_comprobante = any(fac)) or (id_tipo_comprobante = 2 and id_comprobante = any(liq))
    or (id_tipo_comprobante = 3 and id_comprobante = any(nc)) or (id_tipo_comprobante = 4 and id_comprobante = any(nd))
    or (id_tipo_comprobante = 5 and id_comprobante = any(gui)) or (id_tipo_comprobante = 6 and id_comprobante = any(ret));
  delete from cola_envio_comprobantes where (id_tipo_comprobante = 1 and id_comprobante = any(fac)) or (id_tipo_comprobante = 2 and id_comprobante = any(liq))
    or (id_tipo_comprobante = 3 and id_comprobante = any(nc)) or (id_tipo_comprobante = 4 and id_comprobante = any(nd))
    or (id_tipo_comprobante = 5 and id_comprobante = any(gui)) or (id_tipo_comprobante = 6 and id_comprobante = any(ret));
  delete from envio_correo where id_emisor = p_id;
  delete from impresion_comprobantes where id_emisor = p_id;

  -- Detalles de cada comprobante
  delete from detalle_pago_factura where id_factura = any(fac);
  delete from datos_adicionales_factura where id_factura = any(fac);
  delete from detalle_factura where id_factura = any(fac);
  delete from detalle_nota_credito where id_nota_credito = any(nc);
  delete from datos_adicionales_nota_credito where id_nota_credito = any(nc);
  delete from detalle_nota_debito where id_nota_debito = any(nd);
  delete from detalle_pago_nota_debito where id_nota_debito = any(nd);
  delete from datos_adicionales_nota_debito where id_nota_debito = any(nd);
  delete from detalle_retencion where id_retencion = any(ret);
  delete from datos_adicionales_retencion where id_retencion = any(ret);
  delete from detalles_guia_remision where id_destinatario in (select id from guia_remision_destinatario where id_guia = any(gui));
  delete from guia_remision_destinatario where id_guia = any(gui);
  delete from datos_adicionales_guia_remision where id_guia = any(gui);
  delete from detalle_liquidacion where id_liquidacion = any(liq);
  delete from detalle_pago_liquidacion where id_liquidacion = any(liq);
  delete from datos_adicionales_liquidacion where id_liquidacion = any(liq);
  delete from detalle_proforma where id_proforma = any(pro);
  delete from detalle_pedido where id_pedido = any(ped);
  delete from abonos_pedido where id_pedido = any(ped);
  delete from impuesto_detalle_compra where id_detalle in (select id from detalle_compra where id_compra = any(com));
  delete from detalle_compra where id_compra = any(com);
  delete from impuestos_compra where id_compra = any(com);
  delete from ingresos_bodega_detalle where id_ingreso = any(ing);
  delete from detalle_transferencia_inventario where id_transferencia = any(tra);

  -- Comprobantes y movimientos
  delete from factura where id_emisor = p_id;
  delete from nota_credito where id_emisor = p_id;
  delete from nota_debito where id_emisior = p_id;
  delete from retencion where id_emisor = p_id;
  delete from guia_remision where id_emisor = p_id;
  delete from liquidacion_compra where id_emisor = p_id;
  delete from proforma where id_emisor = p_id;
  delete from pedido where id_emisor = p_id;
  delete from compra where id_emisor = p_id;
  delete from ingresos_bodega where id_emisor = p_id;
  delete from transferencia_inventario where id_emisor = p_id;

  -- Catálogos
  delete from atributos_adicionales_producto where id_producto = any(prods);
  delete from productos_x_bodega where id_producto = any(prods) or id_bodega = any(bods);
  delete from producto_proveedor where id_emisor = p_id;
  delete from producto where id_emisor = p_id;
  delete from fichas_clientes where id_cliente = any(clis);
  delete from datos_adicionales_cliente where id_cliente = any(clis) or id_usuario = any(usus);
  delete from clientes where id_emisor = p_id;
  delete from atributos_fichas_clientes where id_emisor = p_id;
  delete from transportistas where id_emisor = p_id;
  delete from secuencias where id_punto_emision = any(ptos);
  delete from puntos_emisior where id_emisor = p_id;
  delete from bodegas where id_emisor = p_id;

  -- Usuarios
  delete from aceptacion_legal where id_usuario = any(usus);
  delete from codigos_seguridad where id_usuario = any(usus);
  delete from usuario_historial where id_usuario = any(usus);
  delete from usuario where id_emisor = p_id;

  -- Configuración del emisor
  delete from firma_emisor where id_emisor = p_id;
  delete from logo_emisor where id_emisor = p_id;
  delete from emisor_correo where id_emisor = p_id;
  delete from impresion_emisor where id_emisor = p_id;
  delete from emisor_habilitacion where id_emisor = p_id;
  delete from aviso_suscripcion where id_emisor = p_id;
  delete from uso_demo where id_emisor = p_id;
  delete from uso_voz where id_emisor = p_id;
  delete from emisor where id = p_id;
  get diagnostics n = row_count;
  return case when n = 1 then 'borrado' else 'no existía' end;
end $$;
revoke all on function borrar_emisor_sin_uso(int) from public;
grant execute on function borrar_emisor_sin_uso(int) to app_facturacion;

