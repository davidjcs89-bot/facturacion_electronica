import 'server-only';
import { sql } from './db';
import { hoyEcuadorISO } from './formato';

/**
 * Reportes del emisor. Solo comprobantes AUTORIZADOS (estado 6) y sin los de PRUEBAS
 * (carácter 24 de la clave de acceso = '1'). Las compras no tienen clave: se excluyen las anuladas (estado 8).
 * Todas las consultas filtran por id_emisor y rango de fechas (índices id_emisor + fecha).
 */

export const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Rango desde/hasta de los parámetros; por defecto el mes actual hasta hoy */
export function rango(p: Record<string, string | undefined>) {
  const hoy = hoyEcuadorISO();
  const desde = ISO.test(p.desde ?? '') ? p.desde! : hoy.slice(0, 8) + '01';
  const hasta = ISO.test(p.hasta ?? '') ? p.hasta! : hoy;
  return desde <= hasta ? { desde, hasta } : { desde: hasta, hasta: desde };
}

const ultimoDia = (a: number, m: number) => new Date(Date.UTC(a, m, 0)).getUTCDate(); // m: 1..12
const iso = (a: number, m: number, d: number) => `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

export type Periodo = { desde: string; hasta: string; titulo: string; corto: string };

/**
 * Periodo del mes elegido y el periodo con el que se compara.
 * Si el mes es el actual, se toman los mismos días en ambos (del 1 a hoy), para no comparar medio mes con uno completo.
 */
export function periodosResumen(mesParam: string | undefined, comp: 'anio' | 'mes') {
  const hoy = hoyEcuadorISO();
  const [ha, hm, hd] = hoy.split('-').map(Number);
  let a = ha, m = hm;
  if (/^\d{4}-\d{2}$/.test(mesParam ?? '')) {
    const [pa, pm] = mesParam!.split('-').map(Number);
    if (pm >= 1 && pm <= 12 && pa >= 2000 && (pa < ha || (pa === ha && pm <= hm))) { a = pa; m = pm; }
  }
  const esActual = a === ha && m === hm;
  const diaFin = esActual ? hd : ultimoDia(a, m);
  const [ca, cm] = comp === 'anio' ? [a - 1, m] : m === 1 ? [a - 1, 12] : [a, m - 1];
  const diaFinC = Math.min(diaFin === ultimoDia(a, m) && !esActual ? ultimoDia(ca, cm) : diaFin, ultimoDia(ca, cm));
  const actual: Periodo = { desde: iso(a, m, 1), hasta: iso(a, m, diaFin), titulo: `${MESES[m - 1]} ${a}`, corto: `${MESES_CORTOS[m - 1]}. ${a}` };
  const anterior: Periodo = { desde: iso(ca, cm, 1), hasta: iso(ca, cm, diaFinC), titulo: `${MESES[cm - 1]} ${ca}`, corto: `${MESES_CORTOS[cm - 1]}. ${ca}` };
  return { actual, anterior, esActual, diaFin, mes: iso(a, m, 1).slice(0, 7) };
}

export type Resumen = {
  fac_n: number; clientes: number; base_iva: number; base_cero: number; base_otros: number; iva: number; fac_total: number;
  nc_n: number; nc_base: number; nc_iva: number; nc_total: number;
  com_n: number; com_base: number; com_iva: number; com_total: number;
  ret_n: number; ret_renta: number; ret_iva: number;
};

export async function resumen(e: number, desde: string, hasta: string): Promise<Resumen> {
  const [r] = await sql<Resumen[]>`
    with
    f as (select * from factura where id_emisor = ${e} and estado = 6 and substr(coalesce(clave_de_acceso, ''), 24, 1) <> '1'
          and fecha_emision >= ${desde}::date and fecha_emision < ${hasta}::date + 1),
    n as (select * from nota_credito where id_emisor = ${e} and estado = 6 and substr(coalesce(clave_acceso, ''), 24, 1) <> '1'
          and fecha_emision >= ${desde}::date and fecha_emision < ${hasta}::date + 1),
    c as (select * from compra where id_emisor = ${e} and estado <> 8 and fecha >= ${desde}::date and fecha < ${hasta}::date + 1),
    r as (select r.id, d.id_impuesto, d.valor_retenido from retencion r join detalle_retencion d on d.id_retencion = r.id
          where r.id_emisor = ${e} and r.estado = 6 and substr(coalesce(r.clave_acceso, ''), 24, 1) <> '1'
            and r.fecha_emision >= ${desde}::date and r.fecha_emision < ${hasta}::date + 1)
    select
      (select count(*) from f)::int fac_n,
      (select count(distinct id_cliente) from f)::int clientes,
      (select coalesce(sum(subtotal_iva), 0) from f)::float base_iva,
      (select coalesce(sum(subtotal_iva_cero), 0) from f)::float base_cero,
      (select coalesce(sum(coalesce(subtotal_no_objeto_iva, 0) + coalesce(subtotal_excento_iva, 0)), 0) from f)::float base_otros,
      (select coalesce(sum(valor_iva), 0) from f)::float iva,
      (select coalesce(sum(total), 0) from f)::float fac_total,
      (select count(*) from n)::int nc_n,
      (select coalesce(sum(coalesce(subtotal_iva, 0) + coalesce(subtotal_iva_cero, 0) + coalesce(subtotal_no_objeto_iva, 0) + coalesce(subtotal_excento_iva, 0)), 0) from n)::float nc_base,
      (select coalesce(sum(valor_iva), 0) from n)::float nc_iva,
      (select coalesce(sum(total), 0) from n)::float nc_total,
      (select count(*) from c)::int com_n,
      (select coalesce(sum(total_sin_impuestos), 0) from c)::float com_base,
      (select coalesce(sum(greatest(coalesce(total, 0) - coalesce(total_sin_impuestos, 0), 0)), 0) from c)::float com_iva,
      (select coalesce(sum(total), 0) from c)::float com_total,
      (select count(distinct id) from r)::int ret_n,
      (select coalesce(sum(valor_retenido) filter (where id_impuesto = 2), 0) from r)::float ret_renta,
      (select coalesce(sum(valor_retenido) filter (where id_impuesto in (1, 3)), 0) from r)::float ret_iva`;
  return r;
}

/** Ventas netas (facturas − notas de crédito) por mes de dos años */
export async function ventasPorMes(e: number, anio: number, contra: number) {
  const filas = await sql<{ a: number; m: number; fac: number; nc: number; n: number }[]>`
    with f as (
      select extract(year from fecha_emision)::int a, extract(month from fecha_emision)::int m, sum(total)::float t, count(*)::int n
      from factura where id_emisor = ${e} and estado = 6 and substr(coalesce(clave_de_acceso, ''), 24, 1) <> '1'
        and ((fecha_emision >= make_date(${anio}::int, 1, 1) and fecha_emision < make_date(${anio}::int + 1, 1, 1))
          or (fecha_emision >= make_date(${contra}::int, 1, 1) and fecha_emision < make_date(${contra}::int + 1, 1, 1)))
      group by 1, 2),
    n as (
      select extract(year from fecha_emision)::int a, extract(month from fecha_emision)::int m, sum(total)::float t
      from nota_credito where id_emisor = ${e} and estado = 6 and substr(coalesce(clave_acceso, ''), 24, 1) <> '1'
        and ((fecha_emision >= make_date(${anio}::int, 1, 1) and fecha_emision < make_date(${anio}::int + 1, 1, 1))
          or (fecha_emision >= make_date(${contra}::int, 1, 1) and fecha_emision < make_date(${contra}::int + 1, 1, 1)))
      group by 1, 2)
    select coalesce(f.a, n.a) a, coalesce(f.m, n.m) m, coalesce(f.t, 0) fac, coalesce(n.t, 0) nc, coalesce(f.n, 0) n
    from f full join n on n.a = f.a and n.m = f.m`;
  const serie = (y: number) => Array.from({ length: 12 }, (_, i) => {
    const x = filas.find((r) => r.a === y && r.m === i + 1);
    return { neto: x ? x.fac - x.nc : 0, n: x?.n ?? 0 };
  });
  return { actual: serie(anio), contra: serie(contra) };
}

export async function aniosConVentas(e: number) {
  const [r] = await sql<{ min: number | null }[]>`
    select extract(year from min(fecha_emision))::int min from factura where id_emisor = ${e} and estado = 6`;
  const hasta = Number(hoyEcuadorISO().slice(0, 4));
  const desde = Math.min(r?.min ?? hasta, hasta);
  return Array.from({ length: hasta - desde + 1 }, (_, i) => hasta - i);
}

/* ---------- Listados ---------- */

export type FilaFactura = {
  id: number; fecha: string; numero: string; clave: string; fecha_aut: string | null; cliente: string; identificacion: string;
  correo: string | null; base_iva: number; base_cero: number; base_otros: number; iva: number; total: number; forma_pago: string | null;
};

export const TOPE_FILAS = 3000;

export async function listaFacturas(e: number, desde: string, hasta: string, q: string, formaPago: number) {
  return sql<FilaFactura[]>`
    select f.id, to_char(f.fecha_emision, 'DD/MM/YYYY') fecha, f.numero, f.clave_de_acceso clave,
      to_char(f.fecha_autorizacion, 'DD/MM/YYYY') fecha_aut, c.nombre_cliente cliente, c.identificacion, c.correo,
      coalesce(f.subtotal_iva, 0)::float base_iva, coalesce(f.subtotal_iva_cero, 0)::float base_cero,
      (coalesce(f.subtotal_no_objeto_iva, 0) + coalesce(f.subtotal_excento_iva, 0))::float base_otros,
      coalesce(f.valor_iva, 0)::float iva, coalesce(f.total, 0)::float total,
      (select string_agg(fp.descripcion_form_pago, ' | ' order by d.id) from detalle_pago_factura d
         join formas_de_pago fp on fp.id = d.id_form_pago where d.id_factura = f.id) forma_pago
    from factura f join clientes c on c.id = f.id_cliente
    where f.id_emisor = ${e} and f.estado = 6 and substr(coalesce(f.clave_de_acceso, ''), 24, 1) <> '1'
      and f.fecha_emision >= ${desde}::date and f.fecha_emision < ${hasta}::date + 1
      ${q ? sql`and (c.nombre_cliente ilike ${'%' + q + '%'} or c.identificacion like ${q + '%'} or f.numero like ${'%' + q + '%'})` : sql``}
      ${formaPago ? sql`and exists (select 1 from detalle_pago_factura d where d.id_factura = f.id and d.id_form_pago = ${formaPago})` : sql``}
    order by f.fecha_emision, f.numero
    limit ${TOPE_FILAS + 1}`;
}

export type FilaNC = {
  id: number; fecha: string; numero: string; clave: string; cliente: string; identificacion: string; factura: string | null;
  motivo: string | null; base: number; iva: number; total: number;
};

export async function listaNotasCredito(e: number, desde: string, hasta: string, q: string) {
  return sql<FilaNC[]>`
    select n.id, to_char(n.fecha_emision, 'DD/MM/YYYY') fecha, n.numero, n.clave_acceso clave, c.nombre_cliente cliente, c.identificacion,
      n.numero_fc_mod factura, n.motivo,
      (coalesce(n.subtotal_iva, 0) + coalesce(n.subtotal_iva_cero, 0) + coalesce(n.subtotal_no_objeto_iva, 0) + coalesce(n.subtotal_excento_iva, 0))::float base,
      coalesce(n.valor_iva, 0)::float iva, coalesce(n.total, 0)::float total
    from nota_credito n join clientes c on c.id = n.id_cliente
    where n.id_emisor = ${e} and n.estado = 6 and substr(coalesce(n.clave_acceso, ''), 24, 1) <> '1'
      and n.fecha_emision >= ${desde}::date and n.fecha_emision < ${hasta}::date + 1
      ${q ? sql`and (c.nombre_cliente ilike ${'%' + q + '%'} or c.identificacion like ${q + '%'} or n.numero like ${'%' + q + '%'} or n.numero_fc_mod like ${'%' + q + '%'})` : sql``}
    order by n.fecha_emision, n.numero
    limit ${TOPE_FILAS + 1}`;
}

export type FilaCompra = {
  id: number; fecha: string; numero: string; proveedor: string; identificacion: string; base: number; iva: number; total: number;
};

export async function listaCompras(e: number, desde: string, hasta: string, q: string) {
  return sql<FilaCompra[]>`
    select x.id, to_char(x.fecha, 'DD/MM/YYYY') fecha, x.numero, c.nombre_cliente proveedor, c.identificacion,
      coalesce(x.total_sin_impuestos, 0)::float base,
      greatest(coalesce(x.total, 0) - coalesce(x.total_sin_impuestos, 0), 0)::float iva, coalesce(x.total, 0)::float total
    from compra x join clientes c on c.id = x.id_cliente
    where x.id_emisor = ${e} and x.estado <> 8 and x.fecha >= ${desde}::date and x.fecha < ${hasta}::date + 1
      ${q ? sql`and (c.nombre_cliente ilike ${'%' + q + '%'} or c.identificacion like ${q + '%'} or x.numero like ${'%' + q + '%'})` : sql``}
    order by x.fecha, x.numero
    limit ${TOPE_FILAS + 1}`;
}

export type FilaRetencion = {
  id: number; fecha: string; numero: string; clave: string; proveedor: string; identificacion: string; documentos: string | null;
  base_renta: number; renta: number; base_iva: number; iva: number; total: number;
};

export async function listaRetenciones(e: number, desde: string, hasta: string, q: string) {
  return sql<FilaRetencion[]>`
    select r.id, to_char(r.fecha_emision, 'DD/MM/YYYY') fecha, r.numero, r.clave_acceso clave,
      coalesce(c.nombre_cliente, '') proveedor, coalesce(c.identificacion, '') identificacion,
      (select string_agg(distinct d.numero_documento_ret, ', ') from detalle_retencion d where d.id_retencion = r.id) documentos,
      coalesce((select sum(base_imponible) from detalle_retencion d where d.id_retencion = r.id and d.id_impuesto = 2), 0)::float base_renta,
      coalesce((select sum(valor_retenido) from detalle_retencion d where d.id_retencion = r.id and d.id_impuesto = 2), 0)::float renta,
      coalesce((select sum(base_imponible) from detalle_retencion d where d.id_retencion = r.id and d.id_impuesto in (1, 3)), 0)::float base_iva,
      coalesce((select sum(valor_retenido) from detalle_retencion d where d.id_retencion = r.id and d.id_impuesto in (1, 3)), 0)::float iva,
      coalesce((select sum(valor_retenido) from detalle_retencion d where d.id_retencion = r.id), 0)::float total
    from retencion r left join clientes c on c.id = r.id_cliente
    where r.id_emisor = ${e} and r.estado = 6 and substr(coalesce(r.clave_acceso, ''), 24, 1) <> '1'
      and r.fecha_emision >= ${desde}::date and r.fecha_emision < ${hasta}::date + 1
      ${q ? sql`and (c.nombre_cliente ilike ${'%' + q + '%'} or c.identificacion like ${q + '%'} or r.numero like ${'%' + q + '%'})` : sql``}
    order by r.fecha_emision, r.numero
    limit ${TOPE_FILAS + 1}`;
}

/* ---------- CSV (Excel en español: separador ';' y coma decimal) ---------- */

export type Columna<T> = [keyof T, string, boolean?];

export function csv<T extends Record<string, unknown>>(columnas: Columna<T>[], filas: T[], nombre: string) {
  const celda = (v: unknown, num?: boolean) => {
    if (v == null) return '';
    if (num) return Number(v).toFixed(2).replace('.', ',');
    const s = String(v);
    const t = /^\d{11,}$/.test(s) ? `="${s}"` : s;
    return `"${t.replace(/"/g, '""')}"`;
  };
  const lineas = [columnas.map((c) => `"${c[1]}"`).join(';'), ...filas.map((f) => columnas.map(([k, , n]) => celda(f[k], n)).join(';'))];
  return new Response('\ufeff' + lineas.join('\r\n'), {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${nombre}.csv"` },
  });
}

/** Variación en % (null si no hay base para comparar) */
export function variacion(a: number, b: number) {
  if (!b) return null;
  return Math.round(((a - b) / Math.abs(b)) * 100);
}
