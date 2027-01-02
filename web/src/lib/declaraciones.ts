import 'server-only';
import { sql } from './db';

/** Periodo: mensual «2026-12» o semestral «2026-S1» / «2026-S2» */
export function rangoPeriodo(p: string): { desde: string; hasta: string; texto: string } | null {
  const MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  let m = /^(\d{4})-(\d{2})$/.exec(p);
  if (m) {
    const a = Number(m[1]), n = Number(m[2]);
    if (n < 1 || n > 12) return null;
    const fin = new Date(Date.UTC(a, n, 0)).getUTCDate();
    return { desde: `${m[1]}-${m[2]}-01`, hasta: `${m[1]}-${m[2]}-${fin}`, texto: `${MES[n - 1]} ${a}` };
  }
  m = /^(\d{4})-S([12])$/.exec(p);
  if (m) return m[2] === '1' ? { desde: `${m[1]}-01-01`, hasta: `${m[1]}-06-30`, texto: `primer semestre ${m[1]}` } : { desde: `${m[1]}-07-01`, hasta: `${m[1]}-12-31`, texto: `segundo semestre ${m[1]}` };
  return null;
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
// Códigos de porcentaje de IVA del SRI: 0 = 0 %, 6 = no objeto, 7 = exento; el resto son tarifas distintas de cero
const CERO = ['0'], NO_OBJETO = ['6', '7'];

export type Casillero = { c: string; texto: string; bruto?: number; neto?: number; impuesto?: number; enlace?: { href: string; texto: string }; total?: boolean; seccion?: string };

/**
 * Borrador de la declaración de IVA con los casilleros del formulario del SRI.
 * Ventas: facturas autorizadas (bruto) menos notas de crédito del periodo (neto). Compras: compras registradas con su IVA.
 * 605/606 (saldos del periodo anterior) los ingresa la persona.
 */
export async function declaracionIva(e: number, desde: string, hasta: string, saldoAdq: number, saldoRet: number) {
  const [v] = await sql<{ n: number; grav: number; cero: number; noobj: number; iva: number; pruebas: number }[]>`
    select count(*) filter (where substr(coalesce(clave_de_acceso, ''), 24, 1) <> '1')::int n,
      coalesce(sum(subtotal_iva) filter (where substr(coalesce(clave_de_acceso, ''), 24, 1) <> '1'), 0)::float grav,
      coalesce(sum(subtotal_iva_cero) filter (where substr(coalesce(clave_de_acceso, ''), 24, 1) <> '1'), 0)::float cero,
      coalesce(sum(coalesce(subtotal_no_objeto_iva, 0) + coalesce(subtotal_excento_iva, 0)) filter (where substr(coalesce(clave_de_acceso, ''), 24, 1) <> '1'), 0)::float noobj,
      coalesce(sum(valor_iva) filter (where substr(coalesce(clave_de_acceso, ''), 24, 1) <> '1'), 0)::float iva,
      count(*) filter (where not substr(coalesce(clave_de_acceso, ''), 24, 1) <> '1')::int pruebas
    from factura where id_emisor = ${e} and estado = 6 and fecha_emision >= ${desde}::date and fecha_emision < ${hasta}::date + 1`;
  const [nc] = await sql<{ n: number; grav: number; cero: number; noobj: number; iva: number }[]>`
    select count(*)::int n, coalesce(sum(subtotal_iva), 0)::float grav, coalesce(sum(subtotal_iva_cero), 0)::float cero,
      coalesce(sum(coalesce(subtotal_no_objeto_iva, 0) + coalesce(subtotal_excento_iva, 0)), 0)::float noobj, coalesce(sum(valor_iva), 0)::float iva
    from nota_credito where id_emisor = ${e} and estado = 6 and substr(coalesce(clave_acceso, ''), 24, 1) <> '1' and fecha_emision >= ${desde}::date and fecha_emision < ${hasta}::date + 1`;
  const [co] = await sql<{ n: number; grav: number; iva: number; cero: number; noobj: number; sin: number }[]>`
    select count(distinct x.id)::int n,
      coalesce(sum(i.base_imponible) filter (where i.codigo = '2' and i.codigo_porcentaje <> all(${[...CERO, ...NO_OBJETO]})), 0)::float grav,
      coalesce(sum(i.valor) filter (where i.codigo = '2' and i.codigo_porcentaje <> all(${[...CERO, ...NO_OBJETO]})), 0)::float iva,
      coalesce(sum(i.base_imponible) filter (where i.codigo = '2' and i.codigo_porcentaje = any(${CERO})), 0)::float cero,
      coalesce(sum(i.base_imponible) filter (where i.codigo = '2' and i.codigo_porcentaje = any(${NO_OBJETO})), 0)::float noobj,
      (select count(*) from compra y where y.id_emisor = ${e} and y.estado <> 8 and y.fecha >= ${desde}::date and y.fecha < ${hasta}::date + 1
         and not exists (select 1 from impuestos_compra z where z.id_compra = y.id))::int sin
    from compra x left join impuestos_compra i on i.id_compra = x.id
    where x.id_emisor = ${e} and x.estado <> 8 and x.fecha >= ${desde}::date and x.fecha < ${hasta}::date + 1`;
  const [rr] = await sql<{ n: number; iva: number }[]>`
    select count(*)::int n, coalesce(sum(iva), 0)::float iva from retencion_recibida where id_emisor = ${e} and not anulada and fecha between ${desde}::date and ${hasta}::date`;
  const agente = await sql<{ pct: number; valor: number; n: number }[]>`
    select d.porcentaje_retencion::float pct, sum(d.valor_retenido)::float valor, count(distinct r.id)::int n
    from detalle_retencion d join retencion r on r.id = d.id_retencion
    where r.id_emisor = ${e} and r.estado = 6 and substr(coalesce(r.clave_acceso, ''), 24, 1) <> '1' and d.id_impuesto = 1
      and r.fecha_emision >= ${desde}::date and r.fecha_emision < ${hasta}::date + 1 group by 1`;

  const vGravN = r2(v.grav - nc.grav), vCeroN = r2(v.cero - nc.cero), vNoN = r2(v.noobj - nc.noobj), ivaN = r2(v.iva - nc.iva);
  const totalNeto = r2(vGravN + vCeroN + vNoN);
  const factor = totalNeto > 0 ? Math.min(1, Math.max(0, vGravN / totalNeto)) : 1;
  const c564 = r2(co.iva * factor);
  const c601 = r2(Math.max(0, ivaN - c564)), c602 = r2(Math.max(0, c564 - ivaN));
  const credAdq = r2(c602 + saldoAdq), usaAdq = Math.min(c601, credAdq);
  const resto = r2(c601 - usaAdq), c615 = r2(credAdq - usaAdq);
  const retTot = r2(saldoRet + rr.iva), usaRet = Math.min(resto, retTot);
  const c620 = r2(resto - usaRet), c617 = r2(retTot - usaRet);
  const porPct = (p: number) => r2(agente.filter((a) => Math.round(a.pct) === p).reduce((s, a) => s + a.valor, 0));
  const ret = { 721: porPct(10), 723: porPct(20), 725: porPct(30), 727: porPct(50), 729: porPct(70), 731: porPct(100) };
  const c799 = r2(Object.values(ret).reduce((s, x) => s + x, 0));
  const q = `desde=${desde}&hasta=${hasta}`;
  const filas: Casillero[] = [
    { c: '', texto: 'Ventas', seccion: 'Ventas' },
    { c: '401', texto: 'Ventas locales gravadas con tarifa diferente de 0 % (sin activos fijos)', bruto: v.grav, neto: vGravN, impuesto: ivaN, enlace: { href: `/reportes/facturas?${q}`, texto: `${v.n} facturas${nc.n ? ` · ${nc.n} notas de crédito` : ''}` } },
    { c: '403', texto: 'Ventas locales tarifa 0 % que no dan derecho a crédito tributario', bruto: v.cero, neto: vCeroN },
    { c: '431', texto: 'Ventas no objeto o exentas de IVA', bruto: v.noobj, neto: vNoN },
    { c: '409', texto: 'Total ventas y otras operaciones', bruto: r2(v.grav + v.cero + v.noobj), neto: totalNeto, impuesto: ivaN, total: true },
    { c: '', texto: 'Compras', seccion: 'Compras' },
    { c: '500', texto: 'Compras locales gravadas con tarifa diferente de 0 % con derecho a crédito (sin activos fijos)', bruto: co.grav, neto: co.grav, impuesto: co.iva, enlace: { href: `/reportes/compras?${q}`, texto: `${co.n} compras` } },
    { c: '507', texto: 'Compras con tarifa 0 %', bruto: co.cero, neto: co.cero },
    { c: '531', texto: 'Compras no objeto o exentas de IVA', bruto: co.noobj, neto: co.noobj },
    { c: '509', texto: 'Total compras', bruto: r2(co.grav + co.cero + co.noobj), neto: r2(co.grav + co.cero + co.noobj), impuesto: co.iva, total: true },
    { c: '563', texto: `Factor de proporcionalidad para crédito tributario (${(factor * 100).toFixed(2)} %)` },
    { c: '564', texto: 'Crédito tributario aplicable en este periodo', impuesto: c564 },
    { c: '', texto: 'Liquidación', seccion: 'Liquidación' },
    { c: '601', texto: 'Impuesto causado', impuesto: c601 },
    { c: '602', texto: 'Crédito tributario aplicable en este periodo', impuesto: c602 },
    { c: '605', texto: 'Saldo de crédito del periodo anterior por adquisiciones (ingresado a mano)', impuesto: saldoAdq },
    { c: '606', texto: 'Saldo de crédito del periodo anterior por retenciones (ingresado a mano)', impuesto: saldoRet },
    { c: '609', texto: 'Retenciones de IVA que le efectuaron en este periodo', impuesto: rr.iva, enlace: { href: `/retenciones-recibidas?mes=${desde.slice(0, 7)}`, texto: `${rr.n} retenciones` } },
    { c: '615', texto: 'Saldo de crédito para el próximo periodo por adquisiciones', impuesto: c615 },
    { c: '617', texto: 'Saldo de crédito para el próximo periodo por retenciones', impuesto: c617 },
    { c: '620', texto: 'Subtotal a pagar', impuesto: c620, total: true },
    { c: '', texto: 'Agente de retención de IVA', seccion: 'Agente' },
    { c: '721', texto: 'Retención del 10 %', impuesto: ret[721] }, { c: '723', texto: 'Retención del 20 %', impuesto: ret[723] },
    { c: '725', texto: 'Retención del 30 %', impuesto: ret[725] }, { c: '727', texto: 'Retención del 50 %', impuesto: ret[727] },
    { c: '729', texto: 'Retención del 70 %', impuesto: ret[729] }, { c: '731', texto: 'Retención del 100 %', impuesto: ret[731] },
    { c: '799', texto: 'Total impuesto retenido', impuesto: c799, total: true },
    { c: '902', texto: 'Total a pagar (620 + 799)', impuesto: r2(c620 + c799), total: true },
  ];
  const avisos: string[] = [];
  if (v.pruebas) avisos.push(`${v.pruebas} facturas del ambiente de pruebas no se cuentan.`);
  if (co.sin) avisos.push(`${co.sin} compras no tienen el detalle de impuestos y no se cuentan: revíselas en Compras.`);
  return { filas, avisos };
}

export type Fila103 = { codigo: string; concepto: string; base: number; retenido: number; docs: number };
/** Borrador del formulario de retenciones en la fuente (renta), agrupado por código */
export async function declaracionRetenciones(e: number, desde: string, hasta: string) {
  const filas = await sql<Fila103[]>`
    select coalesce(p.codigo, '?') codigo, coalesce(p.descripcion, 'Código no encontrado') concepto,
      sum(d.base_imponible)::float base, sum(d.valor_retenido)::float retenido, count(distinct r.id)::int docs
    from detalle_retencion d join retencion r on r.id = d.id_retencion left join impuesto_porcentaje_retencion p on p.id = d.id_porcentajes_retenccion
    where r.id_emisor = ${e} and r.estado = 6 and substr(coalesce(r.clave_acceso, ''), 24, 1) <> '1' and d.id_impuesto = 2
      and r.fecha_emision >= ${desde}::date and r.fecha_emision < ${hasta}::date + 1
    group by 1, 2 order by 1`;
  // Compras del periodo sin retención de renta: se informan como no sujetas (332), para que el contador las revise
  const [sin] = await sql<{ base: number; n: number }[]>`
    select coalesce(sum(x.total_sin_impuestos), 0)::float base, count(*)::int n from compra x join clientes c on c.id = x.id_cliente
    where x.id_emisor = ${e} and x.estado <> 8 and x.fecha >= ${desde}::date and x.fecha < ${hasta}::date + 1
      and not exists (select 1 from detalle_retencion d join retencion r on r.id = d.id_retencion join clientes rc on rc.id = r.id_cliente
        where r.id_emisor = ${e} and r.estado = 6 and d.id_impuesto = 2 and rc.identificacion = c.identificacion
          and d.numero_documento_ret = regexp_replace(x.numero, '\\D', '', 'g'))`;
  return { filas, sinRetencion: sin };
}
