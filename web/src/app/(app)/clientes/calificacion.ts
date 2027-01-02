'use server';
import { revalidatePath } from 'next/cache';
import { requerirEmisor } from '@/lib/auth';
import { sql } from '@/lib/db';

const v = (x: FormDataEntryValue | null) => (x === 'si' ? true : x === 'no' ? false : null);

/** Corrección manual de la calificación tributaria de un RUC (solo para esta empresa) */
export async function guardarCalificacion(form: FormData) {
  const s = await requerirEmisor();
  const ruc = String(form.get('ruc') ?? '');
  const idC = Number(form.get('id_cliente'));
  if (!/^\d{13}$/.test(ruc)) return;
  const [c] = await sql`select 1 from clientes where id = ${idC} and id_emisor = ${s.emisorId} and identificacion = ${ruc}`;
  if (!c) return;
  const d = { gc: v(form.get('gc')), ce: v(form.get('ce')), ar: v(form.get('ar')), ri: v(form.get('rimpe')) };
  if (d.gc == null && d.ce == null && d.ar == null && d.ri == null) {
    await sql`delete from contacto_calificacion where id_emisor = ${s.emisorId} and ruc = ${ruc}`;
  } else {
    await sql`insert into contacto_calificacion (id_emisor, ruc, gran_contribuyente, contribuyente_especial, agente_retencion, rimpe, id_usuario)
      values (${s.emisorId}, ${ruc}, ${d.gc}, ${d.ce}, ${d.ar}, ${d.ri}, ${s.uid})
      on conflict (id_emisor, ruc) do update set gran_contribuyente = excluded.gran_contribuyente, contribuyente_especial = excluded.contribuyente_especial,
        agente_retencion = excluded.agente_retencion, rimpe = excluded.rimpe, id_usuario = excluded.id_usuario, fecha = now()`;
  }
  revalidatePath(`/clientes/${idC}`);
}
