import 'server-only';
import { sql } from './db';

/**
 * Anexo Transaccional Simplificado (ATS), módulo de compras.
 * Las ventas, notas de crédito/débito y anulados de comprobantes ELECTRÓNICOS no se reportan en el ATS (el SRI ya los tiene).
 * Las compras sí, porque las retenciones de esta app se emiten en la versión 1.0 (no en la «versión ATS», que llevaría los datos de la compra).
 */

const f2 = (n: number) => (Math.round((Number(n) || 0) * 100) / 100).toFixed(2);
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const limpio = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase();
const ddmm = (iso: string) => iso.split('-').reverse().join('/');
const tag = (n: string, v: string | number) => `<${n}>${esc(String(v))}</${n}>`;
const PCT_IVA: Record<number, string> = { 10: 'valRetBien10', 20: 'valRetServ20', 30: 'valorRetBienes', 50: 'valRetServ50', 70: 'valorRetServicios', 100: 'valRetServ100' };

type Compra = {
  id: number; fecha: string; numero: string; clave: string | null; ruc: string | null; tipo_id: number | null; proveedor: string;
  sub: number; grav: number; cero: number; noobj: number; exento: number; iva: number; total: number; forma: string | null;
};
type RetDet = { id_retencion: number; numero: string; clave: string | null; fecha: string; documento: string; ruc: string; id_impuesto: number; codigo: string | null; base: number; pct: number; valor: number };

export type RevisionAts = { ok: boolean; texto: string }[];

export async function datosAts(e: number, anio: number, mes: number) {
  const desde = `${anio}-${String(mes).padStart(2, '0')}-01`;
  const hasta = new Date(Date.UTC(anio, mes, 0)).toISOString().slice(0, 10);
  const [em] = await sql<{ ruc: string; razon_social: string; estab: number }[]>`
    select ruc, razon_social, (select count(distinct numero_establecimiento) from puntos_emisior where id_emisor = ${e})::int estab from emisor where id = ${e}`;
  const compras = await sql<Compra[]>`
    select x.id, to_char(x.fecha, 'YYYY-MM-DD') fecha, x.numero, x.clave, p.identificacion ruc, p.tipo_identificacion tipo_id, p.nombre_cliente proveedor,
      x.total_sin_impuestos::float sub,
      coalesce((select sum(base_imponible) from impuestos_compra i where i.id_compra = x.id and i.codigo = '2' and i.codigo_porcentaje not in ('0', '6', '7')), 0)::float grav,
      coalesce((select sum(base_imponible) from impuestos_compra i where i.id_compra = x.id and i.codigo = '2' and i.codigo_porcentaje = '0'), 0)::float cero,
      coalesce((select sum(base_imponible) from impuestos_compra i where i.id_compra = x.id and i.codigo = '2' and i.codigo_porcentaje = '6'), 0)::float noobj,
      coalesce((select sum(base_imponible) from impuestos_compra i where i.id_compra = x.id and i.codigo = '2' and i.codigo_porcentaje = '7'), 0)::float exento,
      coalesce(x.total_iva, (select sum(valor) from impuestos_compra i where i.id_compra = x.id and i.codigo = '2'), 0)::float iva, x.total::float total,
      (select forma from pago g where g.id_compra = x.id order by g.id limit 1) forma
    from compra x join clientes p on p.id = x.id_cliente
    where x.id_emisor = ${e} and x.estado <> 8 and x.fecha between ${desde}::date and ${hasta}::date order by x.fecha, x.id`;
  const rets = await sql<RetDet[]>`
    select r.id id_retencion, r.numero, r.clave_acceso clave, to_char(r.fecha_emision, 'YYYY-MM-DD') fecha, d.numero_documento_ret documento, c.identificacion ruc,
      d.id_impuesto, p.codigo, d.base_imponible::float base, d.porcentaje_retencion::float pct, d.valor_retenido::float valor
    from retencion r join detalle_retencion d on d.id_retencion = r.id join clientes c on c.id = r.id_cliente
    left join impuesto_porcentaje_retencion p on p.id = d.id_porcentajes_retenccion
    where r.id_emisor = ${e} and r.estado = 6 and substr(coalesce(r.clave_acceso, ''), 24, 1) <> '1'`;
  const revision: RevisionAts = [];
  const detalles: string[] = [];
  let sinClave = 0, sinRet = 0, conRet = 0, formaSupuesta = 0, sinId = 0;
  for (const c of compras) {
    const num = c.numero.replace(/\D/g, '');
    const ruc = (c.ruc ?? '').trim();
    if (!ruc) { sinId++; continue; }
    const misRets = rets.filter((r) => r.documento === num && r.ruc === ruc);
    const r0 = misRets[0];
    if (r0) conRet++; else sinRet++;
    const tpId = ruc.length === 13 ? '01' : ruc.length === 10 ? '02' : '03';
    const autorizacion = (c.clave ?? '').replace(/\D/g, '');
    if (autorizacion.length < 10) sinClave++;
    const ivaRet: Record<string, number> = {};
    for (const r of misRets.filter((x) => x.id_impuesto !== 2)) { const k = PCT_IVA[Math.round(r.pct)]; if (k) ivaRet[k] = (ivaRet[k] ?? 0) + r.valor; }
    const renta = misRets.filter((x) => x.id_impuesto === 2);
    const air = renta.length
      ? renta.map((r) => `<detalleAir>${tag('codRetAir', r.codigo ?? '332')}${tag('baseImpAir', f2(r.base))}${tag('porcentajeAir', f2(r.pct))}${tag('valRetAir', f2(r.valor))}</detalleAir>`).join('')
      : `<detalleAir>${tag('codRetAir', '332')}${tag('baseImpAir', f2(c.sub))}${tag('porcentajeAir', '0.00')}${tag('valRetAir', '0.00')}</detalleAir>`;
    const totalDoc = c.grav + c.cero + c.noobj + c.exento + c.iva;
    let formas = '';
    if (totalDoc >= 500) { if (!c.forma) formaSupuesta++; formas = `<formasDePago>${tag('formaPago', c.forma === 'Efectivo' ? '01' : '20')}</formasDePago>`; }
    const [est, pto, sec] = [num.slice(0, 3), num.slice(3, 6), num.slice(6).replace(/^0+/, '') || '0'];
    const rn = r0 ? r0.numero.replace(/\D/g, '') : '';
    detalles.push(`<detalleCompras>${[
      tag('codSustento', c.iva > 0 ? '01' : '02'), tag('tpIdProv', tpId), tag('idProv', ruc), tag('tipoComprobante', '01'), tag('parteRel', 'NO'),
      tag('fechaRegistro', ddmm(c.fecha)), tag('establecimiento', est || '001'), tag('puntoEmision', pto || '001'), tag('secuencial', sec), tag('fechaEmision', ddmm(c.fecha)),
      tag('autorizacion', autorizacion || '0000000000'), tag('baseNoGraIva', f2(c.noobj)), tag('baseImponible', f2(c.cero)), tag('baseImpGrav', f2(c.grav)), tag('baseImpExe', f2(c.exento)),
      tag('montoIce', '0.00'), tag('montoIva', f2(c.iva)),
      ...['valRetBien10', 'valRetServ20', 'valorRetBienes', 'valRetServ50', 'valorRetServicios', 'valRetServ100'].map((k) => tag(k, f2(ivaRet[k] ?? 0))),
      tag('totbasesImpReemb', '0.00'),
      `<pagoExterior>${tag('pagoLocExt', '01')}${tag('paisEfecPago', 'NA')}${tag('aplicConvDobTrib', 'NA')}${tag('pagExtSujRetNorLeg', 'NA')}</pagoExterior>`,
      formas, `<air>${air}</air>`,
      ...(r0 ? [tag('estabRetencion1', rn.slice(0, 3)), tag('ptoEmiRetencion1', rn.slice(3, 6)), tag('secRetencion1', rn.slice(6).replace(/^0+/, '') || '0'),
        tag('autRetencion1', (r0.clave ?? '').replace(/\D/g, '')), tag('fechaEmiRet1', ddmm(r0.fecha))] : []),
    ].join('')}</detalleCompras>`);
  }
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<iva>${[
    tag('TipoIDInformante', 'R'), tag('IdInformante', em.ruc), tag('razonSocial', limpio(em.razon_social)), tag('Anio', anio), tag('Mes', String(mes).padStart(2, '0')),
    tag('numEstabRuc', String(Math.max(1, em.estab)).padStart(3, '0')), tag('totalVentas', '0.00'), tag('codigoOperativo', 'IVA'),
    detalles.length ? `<compras>${detalles.join('')}</compras>` : '',
  ].join('')}</iva>`;
  revision.push({ ok: true, texto: `${compras.length - sinId} compras del mes se informan (${conRet} con retención, ${sinRet} sin retención: se informan con código 332).` });
  if (sinId) revision.push({ ok: false, texto: `${sinId} compras sin identificación del proveedor no se incluyen: corrija el proveedor.` });
  if (sinClave) revision.push({ ok: false, texto: `${sinClave} compras sin número de autorización (clave de acceso): se ponen ceros; corríjalas antes de subir.` });
  if (formaSupuesta) revision.push({ ok: false, texto: `${formaSupuesta} compras de $500 o más sin forma de pago registrada: se informan como «20 Otros con utilización del sistema financiero».` });
  const [man] = await sql<{ n: number }[]>`select count(*)::int n from retencion_recibida where id_emisor = ${e} and not anulada and origen = 'manual' and fecha between ${desde}::date and ${hasta}::date`;
  if (man.n) revision.push({ ok: false, texto: `${man.n} retenciones recibidas registradas a mano (en papel): esas sí van en el módulo de ventas del ATS; agréguelas en el DIMM.` });
  revision.push({ ok: true, texto: 'Facturas, notas de crédito, retenciones recibidas electrónicas y documentos anulados electrónicos no van en el ATS: el SRI ya los tiene.' });
  return { xml, revision, nombre: `AT${String(mes).padStart(2, '0')}${anio}.xml`, compras: compras.length - sinId };
}
