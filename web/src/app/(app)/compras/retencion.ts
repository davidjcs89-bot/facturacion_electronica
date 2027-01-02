'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requerirEmisor } from '@/lib/auth';
import { sql } from '@/lib/db';
import { puntosEmision } from '@/lib/catalogos';
import { hoyEcuadorISO } from '@/lib/formato';
import { ESTADO } from '@/lib/constantes';

export type Estado = { ok?: boolean; mensaje?: string };
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Crea el borrador de retención de una compra con los códigos que eligió la persona (no se emite sola) */
export async function prepararRetencion(_p: Estado, form: FormData): Promise<Estado> {
  const s = await requerirEmisor();
  const e = s.emisorId;
  const id = Number(form.get('id_compra'));
  const idRenta = Number(form.get('renta')) || null, idIva = Number(form.get('iva')) || null;
  if (!idRenta && !idIva) return { mensaje: 'Elija al menos un código de retención (renta o IVA)' };
  const [c] = await sql<{ numero: string; fecha: string; id_cliente: number; sub: number; iva: number; estado: number }[]>`
    select numero, to_char(fecha, 'YYYY-MM-DD') fecha, id_cliente, total_sin_impuestos::float sub, coalesce(total_iva, total - total_sin_impuestos)::float iva, estado
    from compra where id = ${id} and id_emisor = ${e}`;
  if (!c || c.estado === 8) return { mensaje: 'Compra no encontrada o anulada' };
  const numero = c.numero.replace(/\D/g, '');
  if (!/^\d{15}$/.test(numero)) return { mensaje: 'El número de la factura de compra no tiene 15 dígitos (001-001-000000001); corríjalo o haga la retención a mano.' };
  const puntos = await puntosEmision(e);
  if (!puntos.length) return { mensaje: 'Primero configure un punto de emisión en Configuración › Puntos de emisión' };
  const codigos = await sql<{ id: number; id_impuesto: number; porcentaje: number }[]>`
    select id, id_impuesto, porcentaje::float porcentaje from impuesto_porcentaje_retencion where id in ${sql([idRenta ?? 0, idIva ?? 0])}`;
  const renta = codigos.find((x) => x.id === idRenta && x.id_impuesto === 2), iva = codigos.find((x) => x.id === idIva && x.id_impuesto === 1);
  if ((idRenta && !renta) || (idIva && !iva)) return { mensaje: 'Código de retención no válido' };
  const hoy = hoyEcuadorISO();
  const nuevo = await sql.begin(async (tx) => {
    const [r] = await tx<{ id: number }[]>`
      insert into retencion (id_emisor, id_cliente, id_punto_emision, fecha_emision, numero, clave_acceso, estado)
      values (${e}, ${c.id_cliente}, ${puntos[0].id}, ${hoy}::timestamp, '', '', ${ESTADO.PENDIENTE}) returning id`;
    const linea = (imp: { id: number; id_impuesto: number; porcentaje: number }, base: number) => tx`
      insert into detalle_retencion ${tx({
        id_retencion: r.id, id_tipo_documento: 1, numero_documento_ret: numero, fecha_emision: c.fecha, id_impuesto: imp.id_impuesto,
        id_porcentajes_retenccion: imp.id, base_imponible: r2(base), porcentaje_retencion: imp.porcentaje,
        valor_retenido: r2(base * imp.porcentaje / 100), periodo_fiscal: `${c.fecha.slice(0, 4)}/${c.fecha.slice(5, 7)}`,
      })}`;
    if (renta && c.sub > 0) await linea(renta, c.sub);
    if (iva && c.iva > 0) await linea(iva, c.iva);
    await tx`update compra set ret_decision = 'retenida', id_retencion = ${r.id} where id = ${id}`;
    return r.id;
  });
  revalidatePath(`/compras/${id}`);
  redirect(`/retenciones/${nuevo}/editar`);
}

export async function decidirSinRetencion(form: FormData) {
  const s = await requerirEmisor();
  const id = Number(form.get('id_compra'));
  const valor = form.get('deshacer') ? null : 'no_retener';
  await sql`update compra set ret_decision = ${valor}, id_retencion = null where id = ${id} and id_emisor = ${s.emisorId}`;
  const { registrarLog } = await import('@/lib/correo');
  await registrarLog(`Compra ${id}: ${valor ? 'se decidió no hacer retención' : 'se volvió a revisar la retención'} (usuario ${s.uid}, emisor ${s.emisorId})`).catch(() => undefined);
  revalidatePath(`/compras/${id}`);
}
