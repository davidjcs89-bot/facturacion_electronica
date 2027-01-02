import 'server-only';
import { sql } from './db';

/**
 * Contabilidad fase 1: registro de ingresos y gastos (RIMPE y no obligados).
 * Ingresos = base (sin IVA) de facturas autorizadas − notas de crédito autorizadas (sin pruebas).
 * Gastos = base de compras (no anuladas) + gastos registrados (no anulados).
 * Por cobrar = facturas autorizadas con plazo en la forma de pago, emitidas desde INICIO_COBROS, menos sus cobros.
 */
export const INICIO_COBROS = '2027-01-01';
export const FORMAS = ['Efectivo', 'Transferencia', 'Tarjeta', 'Cheque', 'Débito bancario', 'Otro'];

const sinPruebas = (col: string) => sql`substr(coalesce(${sql(col)}, ''), 24, 1) <> '1'`;

export type Resumen = {
  ingresos: number; iva_cobrado: number; compras: number; iva_pagado: number; gastos: number;
  por_categoria: { nombre: string; valor: number }[]; por_cobrar: number; n_cobrar: number; por_pagar: number; n_pagar: number;
};

export async function resumen(e: number, desde: string, hasta: string): Promise<Resumen> {
  const [r] = await sql<Omit<Resumen, 'por_categoria' | 'por_cobrar' | 'n_cobrar' | 'por_pagar' | 'n_pagar'>[]>`
    select
      ((select coalesce(sum(subtotal_sin_impuestos), 0) from factura f where id_emisor = ${e} and estado = 6 and ${sinPruebas('clave_de_acceso')}
          and fecha_emision >= ${desde}::date and fecha_emision < ${hasta}::date + 1)
       - (select coalesce(sum(sumtota_sin_impuesto), 0) from nota_credito n where id_emisor = ${e} and estado = 6 and ${sinPruebas('clave_acceso')}
          and fecha_emision >= ${desde}::date and fecha_emision < ${hasta}::date + 1))::float ingresos,
      ((select coalesce(sum(valor_iva), 0) from factura f where id_emisor = ${e} and estado = 6 and ${sinPruebas('clave_de_acceso')}
          and fecha_emision >= ${desde}::date and fecha_emision < ${hasta}::date + 1)
       - (select coalesce(sum(valor_iva), 0) from nota_credito n where id_emisor = ${e} and estado = 6 and ${sinPruebas('clave_acceso')}
          and fecha_emision >= ${desde}::date and fecha_emision < ${hasta}::date + 1))::float iva_cobrado,
      (select coalesce(sum(total_sin_impuestos), 0) from compra where id_emisor = ${e} and estado <> 8 and fecha >= ${desde}::date and fecha < ${hasta}::date + 1)::float compras,
      (select coalesce(sum(coalesce(total_iva, greatest(total - total_sin_impuestos, 0))), 0) from compra where id_emisor = ${e} and estado <> 8 and fecha >= ${desde}::date and fecha < ${hasta}::date + 1)::float iva_pagado,
      (select coalesce(sum(valor), 0) from gasto where id_emisor = ${e} and not anulado and fecha between ${desde}::date and ${hasta}::date)::float gastos`;
  const porCategoria = await sql<{ nombre: string; valor: number }[]>`
    select c.nombre, sum(g.valor)::float valor from gasto g join categoria_gasto c on c.id = g.id_categoria
    where g.id_emisor = ${e} and not g.anulado and g.fecha between ${desde}::date and ${hasta}::date
    group by c.nombre order by 2 desc`;
  const cobrar = await porCobrar(e);
  const pagar = await porPagar(e);
  return {
    ...r, por_categoria: r.compras ? [{ nombre: 'Compras con factura', valor: r.compras }, ...porCategoria] : porCategoria,
    por_cobrar: cobrar.reduce((a, x) => a + x.saldo, 0), n_cobrar: cobrar.length,
    por_pagar: pagar.reduce((a, x) => a + x.saldo, 0), n_pagar: pagar.length,
  };
}

export type Cobrar = { id: number; numero: string; cliente: string; fecha: string; credito: number; cobrado: number; saldo: number; vence: string; vencida: number };

export async function porCobrar(e: number): Promise<Cobrar[]> {
  return sql<Cobrar[]>`
    with f as (
      select f.id, f.numero, c.nombre_cliente cliente, f.fecha_emision::date fecha,
        sum(p.valor) filter (where coalesce(p.plazo, 0) > 0)::float credito,
        max(f.fecha_emision::date + case upper(coalesce(p.timpo, 'DIAS')) when 'MESES' then p.plazo * 30 when 'AÑOS' then p.plazo * 365 else p.plazo end)
          filter (where coalesce(p.plazo, 0) > 0) vence
      from factura f join detalle_pago_factura p on p.id_factura = f.id join clientes c on c.id = f.id_cliente
      where f.id_emisor = ${e} and f.estado = 6 and substr(coalesce(f.clave_de_acceso, ''), 24, 1) <> '1'
        and f.fecha_emision >= ${INICIO_COBROS}::date
      group by f.id, f.numero, c.nombre_cliente, f.fecha_emision)
    select f.id, f.numero, f.cliente, to_char(f.fecha, 'DD/MM/YYYY') fecha, f.credito,
      ((select coalesce(sum(valor), 0) from cobro where id_factura = f.id) + (select coalesce(sum(renta + iva), 0) from retencion_recibida r where r.id_factura = f.id and not r.anulada))::float cobrado,
      (f.credito - ((select coalesce(sum(valor), 0) from cobro where id_factura = f.id) + (select coalesce(sum(renta + iva), 0) from retencion_recibida r where r.id_factura = f.id and not r.anulada)))::float saldo,
      to_char(f.vence, 'DD/MM/YYYY') vence, greatest((current_date - f.vence), 0)::int vencida
    from f where f.credito > 0 and f.credito - ((select coalesce(sum(valor), 0) from cobro where id_factura = f.id) + (select coalesce(sum(renta + iva), 0) from retencion_recibida r where r.id_factura = f.id and not r.anulada)) > 0.004
    order by f.vence`;
}

export type Pagar = { tipo: 'compra' | 'gasto'; id: number; detalle: string; proveedor: string; fecha: string; total: number; pagado: number; saldo: number };

export async function porPagar(e: number): Promise<Pagar[]> {
  return sql<Pagar[]>`
    select * from (
      select 'compra' tipo, x.id, 'Compra ' || coalesce(x.numero, '') detalle, coalesce(c.nombre_cliente, '') proveedor, to_char(x.fecha, 'DD/MM/YYYY') fecha,
        x.total::float total, coalesce((select sum(valor) from pago where id_compra = x.id), 0)::float pagado,
        (x.total - coalesce((select sum(valor) from pago where id_compra = x.id), 0))::float saldo, x.fecha orden
      from compra x left join clientes c on c.id = x.id_cliente
      where x.id_emisor = ${e} and x.estado <> 8 and x.por_pagar
      union all
      select 'gasto', g.id, g.detalle, cg.nombre, to_char(g.fecha, 'DD/MM/YYYY'), g.valor::float,
        coalesce((select sum(valor) from pago where id_gasto = g.id), 0)::float,
        (g.valor - coalesce((select sum(valor) from pago where id_gasto = g.id), 0))::float, g.fecha
      from gasto g join categoria_gasto cg on cg.id = g.id_categoria
      where g.id_emisor = ${e} and not g.anulado and g.por_pagar
    ) t where saldo > 0.004 order by orden`;
}

export type MovGasto = { tipo: 'gasto' | 'compra'; id: number; fecha: string; detalle: string; categoria: string; forma: string; valor: number; por_pagar: boolean };

export async function listaGastos(e: number, desde: string, hasta: string): Promise<MovGasto[]> {
  return sql<MovGasto[]>`
    select * from (
      select 'gasto' tipo, g.id, to_char(g.fecha, 'DD/MM/YYYY') fecha, g.detalle, c.nombre categoria, g.forma_pago forma, g.valor::float valor, g.por_pagar, g.fecha o, g.id o2
      from gasto g join categoria_gasto c on c.id = g.id_categoria
      where g.id_emisor = ${e} and not g.anulado and g.fecha between ${desde}::date and ${hasta}::date
      union all
      select 'compra', x.id, to_char(x.fecha, 'DD/MM/YYYY'), coalesce(cl.nombre_cliente, 'Proveedor') || ' · ' || coalesce(x.numero, ''), 'Compra', 'Desde Compras',
        x.total_sin_impuestos::float, x.por_pagar, x.fecha::date, x.id
      from compra x left join clientes cl on cl.id = x.id_cliente
      where x.id_emisor = ${e} and x.estado <> 8 and x.fecha >= ${desde}::date and x.fecha < ${hasta}::date + 1
    ) t order by o desc, o2 desc limit 1000`;
}

export async function categorias(e: number) {
  return sql<{ id: number; nombre: string; propia: boolean }[]>`
    select id, nombre, id_emisor is not null propia from categoria_gasto
    where activa and (id_emisor is null or id_emisor = ${e}) order by orden, nombre`;
}

export async function anual(e: number, anio: number) {
  const filas = await sql<{ m: number; ingresos: number; gastos: number }[]>`
    with meses as (select generate_series(1, 12) m)
    select m.m,
      ((select coalesce(sum(subtotal_sin_impuestos), 0) from factura where id_emisor = ${e} and estado = 6 and substr(coalesce(clave_de_acceso, ''), 24, 1) <> '1'
          and fecha_emision >= make_date(${anio}::int, m.m, 1) and fecha_emision < make_date(${anio}::int, m.m, 1) + interval '1 month')
       - (select coalesce(sum(sumtota_sin_impuesto), 0) from nota_credito where id_emisor = ${e} and estado = 6 and substr(coalesce(clave_acceso, ''), 24, 1) <> '1'
          and fecha_emision >= make_date(${anio}::int, m.m, 1) and fecha_emision < make_date(${anio}::int, m.m, 1) + interval '1 month'))::float ingresos,
      ((select coalesce(sum(total_sin_impuestos), 0) from compra where id_emisor = ${e} and estado <> 8
          and fecha >= make_date(${anio}::int, m.m, 1) and fecha < make_date(${anio}::int, m.m, 1) + interval '1 month')
       + (select coalesce(sum(valor), 0) from gasto where id_emisor = ${e} and not anulado
          and fecha >= make_date(${anio}::int, m.m, 1) and fecha < make_date(${anio}::int, m.m, 1) + interval '1 month'))::float gastos
    from meses m order by m.m`;
  return filas;
}

/** Estado de contabilidad de la empresa: 0 sin, 1 solicitada, 2 activa, 3 rechazada */
export const CONT = { SIN: 0, SOLICITADA: 1, ACTIVA: 2, RECHAZADA: 3 } as const;
export async function estadoContabilidad(e: number) {
  const [r] = await sql<{ estado: number; comentario: string | null; motivo: string | null; fecha: string | null }[]>`
    select cont_estado estado, cont_comentario comentario, cont_motivo motivo, to_char(cont_fecha at time zone 'America/Guayaquil', 'DD/MM/YYYY HH24:MI') fecha
    from emisor where id = ${e}`;
  return r ?? { estado: 0, comentario: null, motivo: null, fecha: null };
}

export type Cuenta = { codigo: string; nombre: string; signo: string; propia: boolean };

/** Carga el plan oficial de la Superintendencia si aún no está en la base (una sola vez) */
export async function asegurarPlan() {
  const { PLAN_SCVS } = await import('./planScvs');
  const [r] = await sql<{ n: number }[]>`select count(*)::int n from plan_cuenta where id_emisor is null`;
  if (r.n >= PLAN_SCVS.length) return;
  await sql`insert into plan_cuenta (id_emisor, codigo, nombre, signo)
    select null, c, n, s from unnest(${PLAN_SCVS.map((x) => x[0])}::text[], ${PLAN_SCVS.map((x) => x[1])}::text[], ${PLAN_SCVS.map((x) => x[2])}::text[]) as v(c, n, s)
    where not exists (select 1 from plan_cuenta p where p.id_emisor is null and p.codigo = v.c)`;
}
/** Plan de la Superintendencia + subcuentas propias de la empresa, ordenado por código */
export async function planCuentas(e: number) {
  await asegurarPlan();
  return sql<Cuenta[]>`
    select codigo, nombre, signo, id_emisor is not null propia from plan_cuenta
    where id_emisor is null or id_emisor = ${e} order by codigo`;
}

/** Cuenta contable de cada categoría de gasto (la elegida por la empresa o la del sistema) */
export async function cuentasDeCategorias(e: number) {
  return sql<{ id: number; nombre: string; codigo: string | null; cuenta: string | null }[]>`
    select c.id, c.nombre, coalesce(cc.codigo, c.codigo_cuenta) codigo,
      (select nombre from plan_cuenta p where p.codigo = coalesce(cc.codigo, c.codigo_cuenta) and (p.id_emisor is null or p.id_emisor = ${e}) limit 1) cuenta
    from categoria_gasto c left join categoria_cuenta cc on cc.id_categoria = c.id and cc.id_emisor = ${e}
    where c.activa and (c.id_emisor is null or c.id_emisor = ${e}) order by c.orden, c.nombre`;
}
