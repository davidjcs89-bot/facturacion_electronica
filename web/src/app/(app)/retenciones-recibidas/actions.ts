'use server';
import { revalidatePath } from 'next/cache';
import { requerirEmisor } from '@/lib/auth';
import { sql } from '@/lib/db';
import { consultarAutorizacion, type Ambiente } from '@/lib/sri/ws';
import { leerRetencion, type RetencionLeida, type LineaRet } from '@/lib/sri/leerRetencion';

export type Estado = { ok?: boolean; mensaje?: string; leida?: { numero: string; agente: string; renta: number; iva: number; factura: string | null } };
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Registra una retención que un cliente le hizo a la empresa: por clave de acceso (consulta al SRI), XML o a mano */
export async function registrarRecibida(_p: Estado, form: FormData): Promise<Estado> {
  const s = await requerirEmisor();
  const e = s.emisorId;
  const modo = String(form.get('modo') ?? '');
  const idFacturaForm = Number(form.get('id_factura')) || null;
  const [em] = await sql<{ ruc: string }[]>`select ruc from emisor where id = ${e}`;
  let r: RetencionLeida;
  try {
    if (modo === 'clave') {
      const clave = String(form.get('clave') ?? '').replace(/\D/g, '');
      if (clave.length !== 49) return { mensaje: 'La clave de acceso debe tener 49 dígitos' };
      const res = await consultarAutorizacion((clave[23] === '2' ? '2' : '1') as Ambiente, clave);
      if (res.estado !== 'AUTORIZADO' || !res.comprobante) return { mensaje: `El SRI no tiene esa retención como AUTORIZADA (${res.estado || 'sin respuesta'}). Revise la clave o suba el XML.` };
      r = leerRetencion(res.comprobante);
    } else if (modo === 'xml') {
      const f = form.get('xml');
      if (!(f instanceof File) || !f.size) return { mensaje: 'Elija el archivo XML de la retención' };
      if (f.size > 900_000) return { mensaje: 'El archivo es demasiado grande' };
      r = leerRetencion(await f.text());
    } else if (modo === 'manual') {
      const numero = String(form.get('numero') ?? '').replace(/\D/g, '');
      const fecha = String(form.get('fecha') ?? '');
      const renta = r2(Number(String(form.get('renta') ?? '').replace(',', '.')) || 0);
      const iva = r2(Number(String(form.get('iva') ?? '').replace(',', '.')) || 0);
      if (numero.length !== 15) return { mensaje: 'El número de la retención debe tener 15 dígitos (001-001-000000001)' };
      if (!ISO.test(fecha)) return { mensaje: 'Fecha no válida' };
      if (renta < 0 || iva < 0 || renta + iva <= 0) return { mensaje: 'Ingrese el valor retenido de renta y/o IVA' };
      if (!idFacturaForm) return { mensaje: 'Elija la factura a la que corresponde' };
      const lineas: LineaRet[] = [];
      if (renta) lineas.push({ impuesto: 'renta', codigo: String(form.get('codigo_renta') ?? '').trim().slice(0, 10), base: 0, porcentaje: Number(form.get('pct_renta')) || 0, valor: renta, documento: '' });
      if (iva) lineas.push({ impuesto: 'iva', codigo: '', base: 0, porcentaje: Number(form.get('pct_iva')) || 0, valor: iva, documento: '' });
      r = { ruc: '', razonSocial: '', numero: `${numero.slice(0, 3)}-${numero.slice(3, 6)}-${numero.slice(6)}`, clave: '', fecha, sujeto: em.ruc, lineas, renta, iva, documentos: [] };
    } else return { mensaje: 'Elija cómo registrar la retención' };
  } catch (err) {
    return { mensaje: (err as Error).message || 'No se pudo leer la retención' };
  }
  if (r.sujeto && em?.ruc && r.sujeto !== em.ruc && r.sujeto !== em.ruc.slice(0, 10)) return { mensaje: `Esa retención no es para su empresa: el retenido es ${r.sujeto} y su RUC es ${em.ruc}.` };
  if (r.clave) {
    const [dup] = await sql`select 1 from retencion_recibida where id_emisor = ${e} and clave = ${r.clave} and not anulada`;
    if (dup) return { mensaje: 'Esa retención ya está registrada' };
  }
  // Factura: la elegida, o la que dice el documento sustento de la retención
  let fac: { id: number; numero: string; id_cliente: number; total: number; ruc: string } | undefined;
  if (idFacturaForm) {
    [fac] = await sql`select f.id, f.numero, f.id_cliente, f.total::float total, c.identificacion ruc from factura f join clientes c on c.id = f.id_cliente where f.id = ${idFacturaForm} and f.id_emisor = ${e} and f.estado = 6`;
    if (!fac) return { mensaje: 'La factura no existe o no está autorizada' };
  } else if (r.documentos.length) {
    [fac] = await sql`select f.id, f.numero, f.id_cliente, f.total::float total, c.identificacion ruc from factura f join clientes c on c.id = f.id_cliente
      where f.id_emisor = ${e} and f.estado = 6 and regexp_replace(f.numero, '\\D', '', 'g') in ${sql(r.documentos)} order by f.id desc limit 1`;
  }
  if (fac && r.ruc && fac.ruc !== r.ruc && fac.ruc !== r.ruc.slice(0, 10)) return { mensaje: `La factura ${fac.numero} es de otro cliente (${fac.ruc}), no de quien hizo la retención (${r.ruc}).` };
  if (fac && r.documentos.length && idFacturaForm && !r.documentos.includes(fac.numero.replace(/\D/g, ''))) return { mensaje: `La retención es de la factura ${r.documentos.join(', ')}, no de ${fac.numero}.` };
  if (fac) {
    const [ya] = await sql<{ t: number }[]>`select coalesce(sum(renta + iva), 0)::float t from retencion_recibida where id_factura = ${fac.id} and not anulada`;
    if (ya.t + r.renta + r.iva > fac.total + 0.005) return { mensaje: `Las retenciones superan el total de la factura ${fac.numero}` };
  }
  let idCliente = fac?.id_cliente ?? null;
  if (!idCliente && r.ruc) {
    const [c] = await sql<{ id: number }[]>`select id from clientes where id_emisor = ${e} and identificacion = ${r.ruc} order by id limit 1`;
    idCliente = c?.id ?? null;
  }
  await sql`insert into retencion_recibida (id_emisor, id_factura, id_cliente, ruc_agente, nombre_agente, numero, clave, fecha, renta, iva, detalle, origen, id_usuario)
    values (${e}, ${fac?.id ?? null}, ${idCliente}, ${r.ruc || fac?.ruc || null}, ${r.razonSocial || null}, ${r.numero}, ${r.clave || null}, ${r.fecha}::date,
      ${r.renta}, ${r.iva}, ${sql.json(r.lineas)}, ${modo}, ${s.uid})`;
  revalidatePath('/retenciones-recibidas');
  if (fac) revalidatePath(`/facturas/${fac.id}`);
  return { ok: true, mensaje: fac ? `Retención guardada en la factura ${fac.numero}` : 'Retención guardada (sin factura encontrada: elíjala en la lista)',
    leida: { numero: r.numero, agente: r.razonSocial, renta: r.renta, iva: r.iva, factura: fac?.numero ?? null } };
}

export async function anularRecibida(form: FormData) {
  const s = await requerirEmisor();
  const id = Number(form.get('id'));
  await sql`update retencion_recibida set anulada = true where id = ${id} and id_emisor = ${s.emisorId}`;
  const { registrarLog } = await import('@/lib/correo');
  await registrarLog(`Retención recibida ${id} anulada por el usuario ${s.uid} (emisor ${s.emisorId})`).catch(() => undefined);
  revalidatePath('/retenciones-recibidas');
}

export async function asignarFactura(form: FormData) {
  const s = await requerirEmisor();
  const id = Number(form.get('id')), idF = Number(form.get('id_factura'));
  const [f] = await sql<{ id_cliente: number }[]>`select id_cliente from factura where id = ${idF} and id_emisor = ${s.emisorId} and estado = 6`;
  if (!f) return;
  await sql`update retencion_recibida set id_factura = ${idF}, id_cliente = ${f.id_cliente} where id = ${id} and id_emisor = ${s.emisorId}`;
  revalidatePath('/retenciones-recibidas');
}
