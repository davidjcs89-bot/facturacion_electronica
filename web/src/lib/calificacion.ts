import 'server-only';
import { sql } from './db';

/**
 * Calificación tributaria de un RUC (para retenciones):
 * - Catastros del SRI que sube el administrador (grandes contribuyentes, especiales, agentes de retención).
 * - Lo que dice cada XML de compra importado (contribuyenteEspecial, agenteRetencion, contribuyenteRimpe).
 * - Correcciones manuales de cada empresa (tienen prioridad).
 */
export type Marca = { si: boolean; fuente: string | null; manual: boolean };
export type Calificacion = { gc: Marca; ce: Marca; ar: Marca; rimpe: Marca; negocioPopular: boolean };

export async function calificacion(e: number, ruc: string): Promise<Calificacion> {
  const [g] = await sql<{ gran_contribuyente: boolean; contribuyente_especial: boolean; agente_retencion: boolean; rimpe: boolean;
    fuente_gc: string | null; fuente_ce: string | null; fuente_ar: string | null; fuente_rimpe: string | null }[]>`
    select gran_contribuyente, contribuyente_especial, agente_retencion, rimpe, fuente_gc, fuente_ce, fuente_ar, fuente_rimpe
    from sri_contribuyente where ruc = ${ruc}`;
  const [m] = await sql<{ gran_contribuyente: boolean | null; contribuyente_especial: boolean | null; agente_retencion: boolean | null; rimpe: boolean | null; fecha: string }[]>`
    select gran_contribuyente, contribuyente_especial, agente_retencion, rimpe, to_char(fecha at time zone 'America/Guayaquil', 'DD/MM/YYYY') fecha
    from contacto_calificacion where id_emisor = ${e} and ruc = ${ruc}`;
  const marca = (sri: boolean | undefined, fuente: string | null | undefined, man: boolean | null | undefined): Marca =>
    man != null ? { si: man, fuente: `Corregido a mano el ${m?.fecha}`, manual: true } : { si: !!sri, fuente: sri ? (fuente ?? 'SRI') : null, manual: false };
  return {
    gc: marca(g?.gran_contribuyente, g?.fuente_gc, m?.gran_contribuyente),
    ce: marca(g?.contribuyente_especial, g?.fuente_ce, m?.contribuyente_especial),
    ar: marca(g?.agente_retencion, g?.fuente_ar, m?.agente_retencion),
    rimpe: marca(g?.rimpe, g?.fuente_rimpe, m?.rimpe),
    negocioPopular: /POPULAR/i.test(g?.fuente_rimpe ?? ''),
  };
}

/** Guarda lo que dice el XML de una factura del proveedor (no borra marcas de catastros) */
export async function guardarDesdeXml(ruc: string, razon: string, x: { especial: string; agente: string; rimpe: string }, fuente: string) {
  if (!/^\d{13}$/.test(ruc)) return;
  const ce = !!x.especial.trim(), ar = !!x.agente.trim(), ri = !!x.rimpe.trim();
  await sql`
    insert into sri_contribuyente (ruc, razon_social, contribuyente_especial, agente_retencion, rimpe, fuente_ce, fuente_ar, fuente_rimpe)
    values (${ruc}, ${razon.slice(0, 300)}, ${ce}, ${ar}, ${ri}, ${ce ? fuente : null}, ${ar ? `${fuente} (Res. ${x.agente.trim().slice(0, 40)})` : null}, ${ri ? x.rimpe.trim().slice(0, 120) : null})
    on conflict (ruc) do update set razon_social = coalesce(excluded.razon_social, sri_contribuyente.razon_social),
      contribuyente_especial = excluded.contribuyente_especial, fuente_ce = excluded.fuente_ce,
      agente_retencion = excluded.agente_retencion, fuente_ar = excluded.fuente_ar,
      rimpe = excluded.rimpe, fuente_rimpe = excluded.fuente_rimpe, actualizado = now()`;
}

export type Opcion = { id: number; codigo: string; porcentaje: number; descripcion: string };
export type Recomendacion = {
  aplica: boolean; motivo: string;
  renta: { id: number | null; texto: string }; iva: { id: number | null; texto: string };
  rentaOpciones: Opcion[]; ivaOpciones: Opcion[];
};

/**
 * Recomendación (la persona decide) según la tabla de retenciones cargada en el sistema.
 * Renta: a grandes contribuyentes no se les retiene; RIMPE negocio popular no se retiene; RIMPE emprendedor 1 %; bienes 312.
 * IVA: entre contribuyentes especiales 10 % bienes; agente de retención (no especial) a un especial no retiene; al resto 30 % bienes.
 */
export async function recomendar(e: number, ruc: string): Promise<Recomendacion> {
  const [em] = await sql<{ agente: boolean; especial: boolean }[]>`select agente_retencion agente, cintirbuyente_especial especial from emisor where id = ${e}`;
  const opciones = await sql<(Opcion & { id_impuesto: number })[]>`
    select id, codigo, porcentaje::float porcentaje, descripcion, id_impuesto from impuesto_porcentaje_retencion order by id_impuesto, codigo`;
  const rentaOpciones = opciones.filter((o) => o.id_impuesto === 2), ivaOpciones = opciones.filter((o) => o.id_impuesto === 1);
  const porCodigo = (l: Opcion[], c: string) => l.find((o) => o.codigo === c) ?? null;
  const porPct = (p: number) => ivaOpciones.find((o) => o.porcentaje === p) ?? null;
  const base = { rentaOpciones, ivaOpciones };
  if (!em?.agente && !em?.especial) {
    return { ...base, aplica: false, motivo: 'Su empresa no está marcada como agente de retención ni contribuyente especial (Configuración › Emisor).', renta: { id: null, texto: '' }, iva: { id: null, texto: '' } };
  }
  const k = await calificacion(e, ruc);
  let renta: Recomendacion['renta'];
  const sociedad = ruc[2] === '9' || ruc[2] === '6'; // tercer dígito del RUC: 9 sociedad privada, 6 pública
  if (k.gc.si && sociedad) renta = { id: null, texto: 'No retener renta: es una sociedad gran contribuyente (se autorretiene).' };
  else if (k.rimpe.si && k.negocioPopular) renta = { id: porCodigo(rentaOpciones, '332')?.id ?? null, texto: 'RIMPE negocio popular: no se retiene renta (código 332).' };
  else if (k.rimpe.si) { const o = porCodigo(rentaOpciones, '343'); renta = { id: o?.id ?? null, texto: `RIMPE emprendedor: ${o ? `código ${o.codigo} (${o.porcentaje} %)` : 'código 343'}.` }; }
  else { const o = porCodigo(rentaOpciones, '312'); renta = { id: o?.id ?? null, texto: `Compra de bienes: ${o ? `código ${o.codigo} (${o.porcentaje} %)` : 'código 312'}. Si es un servicio, elija otro código.` }; }
  let iva: Recomendacion['iva'];
  if (k.ce.si && em.especial) { const o = porPct(10); iva = { id: o?.id ?? null, texto: 'Entre contribuyentes especiales: 10 % del IVA en bienes (20 % en servicios).' }; }
  else if (k.ce.si) iva = { id: null, texto: 'No retener IVA: su empresa es agente de retención y el proveedor es contribuyente especial.' };
  else { const o = porPct(30); iva = { id: o?.id ?? null, texto: '30 % del IVA en bienes (70 % en servicios; 100 % en honorarios profesionales y arriendos a personas naturales).' }; }
  return { ...base, aplica: true, motivo: '', renta, iva };
}
