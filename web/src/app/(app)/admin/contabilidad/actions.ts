'use server';
import { revalidatePath } from 'next/cache';
import { requerirAdminSistema } from '@/lib/auth';
import { sql } from '@/lib/db';
import { CONT, asegurarPlan } from '@/lib/contabilidad';

export type Estado = { ok?: boolean; mensaje?: string };

async function avisarEmpresa(id: number, asunto: string, html: string, log: string) {
  const { enviarCorreo, registrarLog } = await import('@/lib/correo');
  await registrarLog(log).catch(() => undefined);
  const us = await sql<{ correo: string }[]>`select distinct lower(correo) correo from usuario where id_emisor = ${id} and estado = 1 and coalesce(correo, '') <> ''`;
  for (const u of us) await enviarCorreo(u.correo, asunto, html).catch(() => undefined);
}

export async function activarContabilidad(form: FormData) {
  const s = await requerirAdminSistema();
  const id = Number(form.get('id'));
  const [e] = await sql<{ razon_social: string }[]>`update emisor set cont_estado = ${CONT.ACTIVA}, cont_motivo = null, cont_fecha = now() where id = ${id} returning razon_social`;
  if (!e) return;
  await asegurarPlan();
  await avisarEmpresa(id, 'Contabilidad activada',
    '<p>El administrador activó la <strong>contabilidad</strong> para su empresa. Ya tiene en el menú Contabilidad el registro de ingresos y gastos y el plan de cuentas de la Superintendencia de Compañías.</p>',
    `Contabilidad activada para el emisor ${id} ${e.razon_social} por el usuario ${s.uid}`);
  revalidatePath('/admin/contabilidad');
}

export async function rechazarContabilidad(_p: Estado, form: FormData): Promise<Estado> {
  const s = await requerirAdminSistema();
  const id = Number(form.get('id'));
  const motivo = String(form.get('motivo') ?? '').trim().slice(0, 300);
  if (motivo.length < 3) return { mensaje: 'Escriba el motivo' };
  const [e] = await sql<{ razon_social: string }[]>`update emisor set cont_estado = ${CONT.RECHAZADA}, cont_motivo = ${motivo}, cont_fecha = now() where id = ${id} returning razon_social`;
  if (!e) return { mensaje: 'Empresa no encontrada' };
  const esc = (t: string) => t.replace(/[<>&]/g, '');
  await avisarEmpresa(id, 'Solicitud de contabilidad', `<p>Su solicitud para activar la contabilidad no fue aprobada.</p><p>Motivo: ${esc(motivo)}</p>`,
    `Contabilidad rechazada para el emisor ${id} ${e.razon_social} por el usuario ${s.uid}: ${motivo}`);
  revalidatePath('/admin/contabilidad');
  return { ok: true, mensaje: 'Solicitud rechazada' };
}

export async function desactivarContabilidad(form: FormData) {
  const s = await requerirAdminSistema();
  const id = Number(form.get('id'));
  const [e] = await sql<{ razon_social: string }[]>`update emisor set cont_estado = ${CONT.SIN}, cont_fecha = now() where id = ${id} returning razon_social`;
  if (!e) return;
  const { registrarLog } = await import('@/lib/correo');
  await registrarLog(`Contabilidad desactivada para el emisor ${id} ${e.razon_social} por el usuario ${s.uid} (los datos se conservan)`).catch(() => undefined);
  revalidatePath('/admin/contabilidad');
}
