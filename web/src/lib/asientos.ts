import 'server-only';
import { sql } from './db';

/**
 * Asientos contables automáticos.
 * - Se generan "a pedido" (al abrir el diario, mayor, balance o estados): se crean los que faltan y se
 *   rehacen los que ya no corresponden (documento anulado o con otro valor). Todo en una transacción con
 *   candado por empresa, así dos pantallas abiertas a la vez no duplican nada.
 * - El costo de ventas usa el costo guardado de cada artículo al generar; si se corrigen costos,
 *   «Reprocesar» vuelve a generar los asientos automáticos del periodo.
 */

export const CUENTAS_AUTO: { clave: string; texto: string; codigo: string }[] = [
  { clave: 'ventas_bienes', texto: 'Ventas de bienes', codigo: '40101' },
  { clave: 'ventas_servicios', texto: 'Ventas de servicios', codigo: '40102' },
  { clave: 'devoluciones', texto: 'Devoluciones (notas de crédito)', codigo: '40113' },
  { clave: 'clientes', texto: 'Clientes (cuentas por cobrar)', codigo: '10102050201' },
  { clave: 'iva_ventas', texto: 'IVA en ventas (por pagar)', codigo: '2010701' },
  { clave: 'iva_compras', texto: 'IVA en compras (crédito tributario)', codigo: '1010501' },
  { clave: 'ret_renta_pagar', texto: 'Retenciones de renta que hice (por pagar al SRI)', codigo: '2010701' },
  { clave: 'ret_iva_pagar', texto: 'Retenciones de IVA que hice (por pagar al SRI)', codigo: '2010701' },
  { clave: 'inventario', texto: 'Inventario de mercadería', codigo: '1010306' },
  { clave: 'costo_ventas', texto: 'Costo de ventas', codigo: '50101' },
  { clave: 'proveedores', texto: 'Proveedores (cuentas por pagar)', codigo: '201030102' },
  { clave: 'caja', texto: 'Efectivo (caja)', codigo: '1010101' },
  { clave: 'bancos', texto: 'Transferencias, tarjetas y cheques (bancos)', codigo: '1010103' },
  { clave: 'propinas', texto: 'Propinas por pagar', codigo: '2010707' },
  { clave: 'ret_renta_recibida', texto: 'Retenciones de renta que me hicieron (crédito tributario)', codigo: '1010502' },
  { clave: 'ret_iva_recibida', texto: 'Retenciones de IVA que me hicieron (crédito tributario)', codigo: '1010501' },
];
type Claves = Record<string, string>;

export async function cuentasAuto(e: number): Promise<Claves> {
  const propias = await sql<{ clave: string; codigo: string }[]>`select clave, codigo from cuenta_auto where id_emisor = ${e}`;
  const m: Claves = Object.fromEntries(CUENTAS_AUTO.map((c) => [c.clave, c.codigo]));
  for (const p of propias) m[p.clave] = p.codigo;
  return m;
}

type Linea = { codigo: string; debe: number; haber: number; detalle?: string };
type Nuevo = { fecha: string; origen: string; id_origen: number; concepto: string; huella: number; lineas: Linea[] };
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const porForma = (c: Claves, forma: string) => (forma === 'Efectivo' ? c.caja : forma === 'Por pagar' ? c.proveedores : c.bancos);

/** Desde qué fecha lleva asientos la empresa (null = no lleva) */
export async function desdeContable(e: number) {
  const [r] = await sql<{ d: string | null }[]>`select to_char(cont_desde, 'YYYY-MM-DD') d from emisor where id = ${e} and cont_estado = 2`;
  return r?.d ?? null;
}

/** Crea los asientos automáticos que faltan y rehace los desactualizados. Devuelve cuántos creó. */
export async function sincronizar(e: number): Promise<number> {
  const desde = await desdeContable(e);
  if (!desde) return 0;
  const c = await cuentasAuto(e);
  return sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(${770000 + e})`;
    // 1) Quitar los que ya no corresponden (anulados, de pruebas o con otro valor)
    await tx`delete from asiento a where a.id_emisor = ${e} and a.tipo = 'auto' and (
      (a.origen = 'factura' and not exists (select 1 from factura f where f.id = a.id_origen and f.id_emisor = ${e} and f.estado = 6 and f.total = a.huella and f.fecha_emision >= ${desde}::date))
      or (a.origen = 'nota_credito' and not exists (select 1 from nota_credito n where n.id = a.id_origen and n.id_emisor = ${e} and n.estado = 6 and n.total = a.huella and n.fecha_emision >= ${desde}::date))
      or (a.origen = 'compra' and not exists (select 1 from compra x where x.id = a.id_origen and x.id_emisor = ${e} and x.estado <> 8 and x.total = a.huella and x.fecha >= ${desde}::date))
      or (a.origen = 'retencion' and not exists (select 1 from retencion r where r.id = a.id_origen and r.id_emisor = ${e} and r.estado = 6 and r.fecha_emision >= ${desde}::date
            and (select coalesce(sum(valor_retenido), 0) from detalle_retencion d where d.id_retencion = r.id) = a.huella))
      or (a.origen = 'gasto' and not exists (select 1 from gasto g where g.id = a.id_origen and g.id_emisor = ${e} and not g.anulado and g.valor = a.huella and g.fecha >= ${desde}::date))
      or (a.origen = 'cobro' and not exists (select 1 from cobro x where x.id = a.id_origen and x.id_emisor = ${e} and x.valor = a.huella and x.fecha >= ${desde}::date))
      or (a.origen = 'pago' and not exists (select 1 from pago x where x.id = a.id_origen and x.id_emisor = ${e} and x.valor = a.huella and x.fecha >= ${desde}::date))
      or (a.origen = 'retencion_recibida' and not exists (select 1 from retencion_recibida x where x.id = a.id_origen and x.id_emisor = ${e} and not x.anulada
            and x.renta + x.iva = a.huella and x.fecha >= ${desde}::date))
      or (a.origen = 'pago_contado' and not exists (select 1 from compra x where x.id = a.id_origen and x.id_emisor = ${e} and x.estado <> 8 and not x.por_pagar and x.fecha >= ${desde}::date))
    )`;
    const nuevos: Nuevo[] = [];
    const falta = (origen: string, alias: string) =>
      tx`not exists (select 1 from asiento a where a.id_emisor = ${e} and a.tipo = 'auto' and a.origen = ${origen} and a.id_origen = ${tx(alias)}.id)`;

    // 2) Facturas autorizadas: cobro según forma de pago (plazo = crédito), ventas, IVA y costo de ventas
    const facturas = await tx<{ id: number; fecha: string; numero: string; cliente: string | null; total: number; sub: number; propina: number;
      caja: number; credito: number; banco: number; servicios: number; costo: number }[]>`
      select f.id, to_char(f.fecha_emision, 'YYYY-MM-DD') fecha, f.numero, c.nombre_cliente cliente, f.total::float total,
        f.subtotal_sin_impuestos::float sub, coalesce(f.propina, 0)::float propina,
        coalesce((select sum(d.valor) from detalle_pago_factura d join formas_de_pago fp on fp.id = d.id_form_pago
          where d.id_factura = f.id and coalesce(d.plazo, 0) = 0 and fp.codigo = '01'), 0)::float caja,
        coalesce((select sum(d.valor) from detalle_pago_factura d where d.id_factura = f.id and coalesce(d.plazo, 0) > 0), 0)::float credito,
        coalesce((select sum(d.valor) from detalle_pago_factura d join formas_de_pago fp on fp.id = d.id_form_pago
          where d.id_factura = f.id and coalesce(d.plazo, 0) = 0 and fp.codigo <> '01'), 0)::float banco,
        coalesce((select sum(d.sub_total) from detalle_factura d join producto p on p.id = d.id_producto where d.id_factura = f.id and p.tipo_producto = 2), 0)::float servicios,
        coalesce((select sum(d.cantidad * coalesce(p.costo_producto, 0)) from detalle_factura d join producto p on p.id = d.id_producto
          where d.id_factura = f.id and p.tipo_producto <> 2), 0)::float costo
      from factura f left join clientes c on c.id = f.id_cliente
      where f.id_emisor = ${e} and f.estado = 6 and f.fecha_emision >= ${desde}::date and substr(coalesce(f.clave_de_acceso, ''), 24, 1) <> '1' and ${falta('factura', 'f')}`;
    for (const f of facturas) {
      const iva = r2(f.total - f.sub - f.propina);
      const banco = r2(f.total - f.caja - f.credito); // lo que no es efectivo ni crédito (incluye facturas sin forma de pago)
      const serv = Math.min(r2(f.servicios), f.sub);
      const l: Linea[] = [
        { codigo: c.caja, debe: f.caja, haber: 0 }, { codigo: c.clientes, debe: f.credito, haber: 0 }, { codigo: c.bancos, debe: banco, haber: 0 },
        { codigo: c.ventas_bienes, debe: 0, haber: r2(f.sub - serv) }, { codigo: c.ventas_servicios, debe: 0, haber: serv },
        { codigo: c.iva_ventas, debe: 0, haber: iva }, { codigo: c.propinas, debe: 0, haber: f.propina },
        { codigo: c.costo_ventas, debe: r2(f.costo), haber: 0, detalle: 'Costo de ventas' }, { codigo: c.inventario, debe: 0, haber: r2(f.costo), detalle: 'Costo de ventas' },
      ];
      nuevos.push({ fecha: f.fecha, origen: 'factura', id_origen: f.id, concepto: `Factura ${f.numero} ${f.cliente ?? ''}`.trim(), huella: f.total, lineas: l });
    }

    // 3) Notas de crédito autorizadas: devolución, IVA y, si regresó mercadería, el costo
    const notas = await tx<{ id: number; fecha: string; numero: string; cliente: string | null; total: number; sub: number; costo: number }[]>`
      select n.id, to_char(n.fecha_emision, 'YYYY-MM-DD') fecha, n.numero, c.nombre_cliente cliente, n.total::float total, n.sumtota_sin_impuesto::float sub,
        case when n.devolver_stock then coalesce((select sum(d.cantidad * coalesce(p.costo_producto, 0)) from detalle_nota_credito d join producto p on p.id = d.id_producto
          where d.id_nota_credito = n.id and p.tipo_producto <> 2), 0) else 0 end::float costo
      from nota_credito n left join clientes c on c.id = n.id_cliente
      where n.id_emisor = ${e} and n.estado = 6 and n.fecha_emision >= ${desde}::date and substr(coalesce(n.clave_acceso, ''), 24, 1) <> '1' and ${falta('nota_credito', 'n')}`;
    for (const n of notas) {
      nuevos.push({ fecha: n.fecha, origen: 'nota_credito', id_origen: n.id, concepto: `Nota de crédito ${n.numero} ${n.cliente ?? ''}`.trim(), huella: n.total, lineas: [
        { codigo: c.devoluciones, debe: n.sub, haber: 0 }, { codigo: c.iva_ventas, debe: r2(n.total - n.sub), haber: 0 }, { codigo: c.clientes, debe: 0, haber: n.total },
        { codigo: c.inventario, debe: r2(n.costo), haber: 0, detalle: 'Mercadería devuelta' }, { codigo: c.costo_ventas, debe: 0, haber: r2(n.costo), detalle: 'Mercadería devuelta' },
      ] });
    }

    // 4) Compras: inventario, IVA pagado y proveedor; si no quedó «por pagar», se paga el mismo día (menos lo retenido)
    const compras = await tx<{ id: number; fecha: string; numero: string; proveedor: string | null; total: number; sub: number; iva: number; por_pagar: boolean; retenido: number }[]>`
      select x.id, to_char(x.fecha, 'YYYY-MM-DD') fecha, x.numero, p.nombre_cliente proveedor, x.total::float total, x.total_sin_impuestos::float sub,
        coalesce(x.total_iva, x.total - x.total_sin_impuestos)::float iva, x.por_pagar,
        coalesce((select sum(d.valor_retenido) from detalle_retencion d join retencion r on r.id = d.id_retencion join clientes rc on rc.id = r.id_cliente
          where r.id_emisor = ${e} and r.estado = 6 and d.numero_documento_ret = regexp_replace(x.numero, '\\D', '', 'g') and rc.identificacion = p.identificacion), 0)::float retenido
      from compra x left join clientes p on p.id = x.id_cliente
      where x.id_emisor = ${e} and x.estado <> 8 and x.fecha >= ${desde}::date`;
    const yaCompra = new Set((await tx<{ id_origen: number }[]>`select id_origen from asiento where id_emisor = ${e} and tipo = 'auto' and origen = 'compra'`).map((r) => r.id_origen));
    const yaContado = new Map((await tx<{ id_origen: number; huella: number }[]>`select id_origen, huella::float huella from asiento where id_emisor = ${e} and tipo = 'auto' and origen = 'pago_contado'`).map((r) => [r.id_origen, r.huella]));
    for (const x of compras) {
      const txt = `Compra ${x.numero} ${x.proveedor ?? ''}`.trim();
      if (!yaCompra.has(x.id)) nuevos.push({ fecha: x.fecha, origen: 'compra', id_origen: x.id, concepto: txt, huella: x.total, lineas: [
        { codigo: c.inventario, debe: x.sub, haber: 0 }, { codigo: c.iva_compras, debe: r2(x.total - x.sub), haber: 0 }, { codigo: c.proveedores, debe: 0, haber: x.total },
      ] });
      if (!x.por_pagar) {
        const neto = r2(x.total - x.retenido);
        const ya = yaContado.get(x.id);
        if (ya !== undefined && Math.abs(ya - neto) >= 0.005) await tx`delete from asiento where id_emisor = ${e} and tipo = 'auto' and origen = 'pago_contado' and id_origen = ${x.id}`;
        if ((ya === undefined || Math.abs(ya - neto) >= 0.005) && neto > 0) nuevos.push({ fecha: x.fecha, origen: 'pago_contado', id_origen: x.id, concepto: `Pago de contado · ${txt}`, huella: neto, lineas: [
          { codigo: c.proveedores, debe: neto, haber: 0 }, { codigo: c.bancos, debe: 0, haber: neto },
        ] });
      }
    }

    // 5) Retenciones emitidas: se descuentan al proveedor y quedan por pagar al SRI
    const rets = await tx<{ id: number; fecha: string; numero: string; sujeto: string | null; renta: number; iva: number }[]>`
      select r.id, to_char(r.fecha_emision, 'YYYY-MM-DD') fecha, r.numero, c.nombre_cliente sujeto,
        coalesce((select sum(valor_retenido) from detalle_retencion d where d.id_retencion = r.id and d.id_impuesto = 2), 0)::float renta,
        coalesce((select sum(valor_retenido) from detalle_retencion d where d.id_retencion = r.id and d.id_impuesto <> 2), 0)::float iva
      from retencion r left join clientes c on c.id = r.id_cliente
      where r.id_emisor = ${e} and r.estado = 6 and r.fecha_emision >= ${desde}::date and substr(coalesce(r.clave_acceso, ''), 24, 1) <> '1' and ${falta('retencion', 'r')}`;
    for (const r of rets) {
      const t = r2(r.renta + r.iva);
      if (t <= 0) continue;
      nuevos.push({ fecha: r.fecha, origen: 'retencion', id_origen: r.id, concepto: `Retención ${r.numero} ${r.sujeto ?? ''}`.trim(), huella: t, lineas: [
        { codigo: c.proveedores, debe: t, haber: 0 }, { codigo: c.ret_renta_pagar, debe: 0, haber: r.renta, detalle: 'Renta' }, { codigo: c.ret_iva_pagar, debe: 0, haber: r.iva, detalle: 'IVA' },
      ] });
    }

    // 6) Gastos sin factura, cobros y pagos
    const gastos = await tx<{ id: number; fecha: string; detalle: string; valor: number; forma: string; cuenta: string | null; categoria: string }[]>`
      select g.id, to_char(g.fecha, 'YYYY-MM-DD') fecha, g.detalle, g.valor::float valor, g.forma_pago forma, coalesce(cc.codigo, k.codigo_cuenta) cuenta, k.nombre categoria
      from gasto g join categoria_gasto k on k.id = g.id_categoria
      left join categoria_cuenta cc on cc.id_emisor = ${e} and cc.id_categoria = k.id
      where g.id_emisor = ${e} and not g.anulado and g.fecha >= ${desde}::date and ${falta('gasto', 'g')}`;
    for (const g of gastos) nuevos.push({ fecha: g.fecha, origen: 'gasto', id_origen: g.id, concepto: `${g.categoria}: ${g.detalle}`, huella: g.valor, lineas: [
      { codigo: g.cuenta || '5020229', debe: g.valor, haber: 0 }, { codigo: porForma(c, g.forma), debe: 0, haber: g.valor },
    ] });
    const cobros = await tx<{ id: number; fecha: string; numero: string; valor: number; forma: string }[]>`
      select x.id, to_char(x.fecha, 'YYYY-MM-DD') fecha, f.numero, x.valor::float valor, x.forma
      from cobro x join factura f on f.id = x.id_factura where x.id_emisor = ${e} and x.fecha >= ${desde}::date and ${falta('cobro', 'x')}`;
    for (const x of cobros) nuevos.push({ fecha: x.fecha, origen: 'cobro', id_origen: x.id, concepto: `Cobro factura ${x.numero}`, huella: x.valor, lineas: [
      { codigo: porForma(c, x.forma), debe: x.valor, haber: 0 }, { codigo: c.clientes, debe: 0, haber: x.valor },
    ] });
    const pagos = await tx<{ id: number; fecha: string; detalle: string; valor: number; forma: string }[]>`
      select x.id, to_char(x.fecha, 'YYYY-MM-DD') fecha, coalesce('compra ' || k.numero, 'gasto ' || g.detalle) detalle, x.valor::float valor, x.forma
      from pago x left join compra k on k.id = x.id_compra left join gasto g on g.id = x.id_gasto
      where x.id_emisor = ${e} and x.fecha >= ${desde}::date and ${falta('pago', 'x')}`;
    for (const x of pagos) nuevos.push({ fecha: x.fecha, origen: 'pago', id_origen: x.id, concepto: `Pago ${x.detalle}`, huella: x.valor, lineas: [
      { codigo: c.proveedores, debe: x.valor, haber: 0 }, { codigo: porForma(c, x.forma), debe: 0, haber: x.valor },
    ] });

    // 7) Retenciones que me hicieron: crédito tributario; baja al cliente (crédito) o corrige lo que entró al banco/caja (contado)
    const recibidas = await tx<{ id: number; fecha: string; numero: string; agente: string | null; renta: number; iva: number; credito: number; caja: number }[]>`
      select x.id, to_char(x.fecha, 'YYYY-MM-DD') fecha, x.numero, coalesce(c.nombre_cliente, x.nombre_agente) agente, x.renta::float renta, x.iva::float iva,
        coalesce((select sum(d.valor) from detalle_pago_factura d where d.id_factura = x.id_factura and coalesce(d.plazo, 0) > 0), 0)::float credito,
        coalesce((select sum(d.valor) from detalle_pago_factura d join formas_de_pago fp on fp.id = d.id_form_pago
          where d.id_factura = x.id_factura and coalesce(d.plazo, 0) = 0 and fp.codigo = '01'), 0)::float caja
      from retencion_recibida x left join clientes c on c.id = x.id_cliente
      where x.id_emisor = ${e} and not x.anulada and x.fecha >= ${desde}::date and ${falta('retencion_recibida', 'x')}`;
    for (const x of recibidas) {
      const t = r2(x.renta + x.iva);
      const contra = x.credito > 0 ? c.clientes : x.caja > 0 ? c.caja : c.bancos;
      nuevos.push({ fecha: x.fecha, origen: 'retencion_recibida', id_origen: x.id, concepto: `Retención recibida ${x.numero} ${x.agente ?? ''}`.trim(), huella: t, lineas: [
        { codigo: c.ret_renta_recibida, debe: x.renta, haber: 0, detalle: 'Renta' }, { codigo: c.ret_iva_recibida, debe: x.iva, haber: 0, detalle: 'IVA' }, { codigo: contra, debe: 0, haber: t },
      ] });
    }

    if (!nuevos.length) return 0;
    nuevos.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.id_origen - b.id_origen);
    const [m] = await tx<{ n: number }[]>`select coalesce(max(numero), 0)::int n from asiento where id_emisor = ${e}`;
    let num = m.n;
    for (const a of nuevos) {
      const lineas = a.lineas.map((l) => ({ ...l, debe: r2(l.debe), haber: r2(l.haber) })).filter((l) => l.debe > 0 || l.haber > 0);
      const d = r2(lineas.reduce((s, l) => s + l.debe, 0)), h = r2(lineas.reduce((s, l) => s + l.haber, 0));
      if (!lineas.length || Math.abs(d - h) >= 0.005) continue; // nunca se guarda un asiento descuadrado
      const [cab] = await tx<{ id: number }[]>`
        insert into asiento (id_emisor, numero, fecha, tipo, origen, id_origen, concepto, huella)
        values (${e}, ${++num}, ${a.fecha}::date, 'auto', ${a.origen}, ${a.id_origen}, ${a.concepto.slice(0, 300)}, ${a.huella}) returning id`;
      await tx`insert into asiento_linea (id_asiento, codigo, debe, haber, detalle)
        select ${cab.id}, * from unnest(${lineas.map((l) => l.codigo)}::text[], ${lineas.map((l) => l.debe)}::numeric[], ${lineas.map((l) => l.haber)}::numeric[], ${lineas.map((l) => l.detalle ?? null)}::text[])`;
    }
    return num - m.n;
  });
}

/** Borra los asientos automáticos del periodo y los vuelve a generar (p. ej. después de corregir costos) */
export async function reprocesar(e: number, desde: string, hasta: string) {
  await sql`delete from asiento where id_emisor = ${e} and tipo = 'auto' and fecha between ${desde}::date and ${hasta}::date`;
  const n = await sincronizar(e);
  // Numeración por fecha para que el diario quede en orden
  await sql`update asiento a set numero = x.n from (select id, row_number() over (order by fecha, tipo, id) n from asiento where id_emisor = ${e}) x
    where a.id = x.id and a.id_emisor = ${e} and a.numero <> x.n`;
  return n;
}

/** Avisos que afectan al costo de ventas */
export async function alertasCosto(e: number) {
  const desde = await desdeContable(e);
  if (!desde) return { sinCosto: 0, negativos: 0 };
  const [r] = await sql<{ sin_costo: number; negativos: number }[]>`
    select (select count(distinct d.id_producto) from detalle_factura d join factura f on f.id = d.id_factura join producto p on p.id = d.id_producto
        where f.id_emisor = ${e} and f.estado = 6 and f.fecha_emision >= ${desde}::date and p.tipo_producto <> 2 and coalesce(p.costo_producto, 0) = 0)::int sin_costo,
      (select count(distinct x.id_producto) from productos_x_bodega x join producto p on p.id = x.id_producto
        where p.id_emisor = ${e} and p.tipo_producto <> 2 and x.stock < 0)::int negativos`;
  return { sinCosto: r.sin_costo, negativos: r.negativos };
}

export async function articulosSinCosto(e: number) {
  const desde = (await desdeContable(e)) ?? '2100-01-01';
  return sql<{ id: number; codigo: string; nombre: string; vendidos: number }[]>`
    select p.id, p.codigo, p.nombre, sum(d.cantidad)::int vendidos
    from detalle_factura d join factura f on f.id = d.id_factura join producto p on p.id = d.id_producto
    where f.id_emisor = ${e} and f.estado = 6 and f.fecha_emision >= ${desde}::date and p.tipo_producto <> 2 and coalesce(p.costo_producto, 0) = 0
    group by p.id, p.codigo, p.nombre order by vendidos desc limit 200`;
}
