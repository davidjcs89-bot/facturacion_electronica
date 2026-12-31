'use server';
import { revalidatePath } from 'next/cache';
import { requerirEmisor } from '@/lib/auth';
import { sql } from '@/lib/db';
import { texto } from '@/lib/params';
import type { EstadoForm } from '../../admin/_comun/Msg';

/** La empresa avisa que pagó por transferencia: queda pendiente para que el administrador lo registre */
export async function avisarPago(_p: EstadoForm, form: FormData): Promise<EstadoForm> {
  const s = await requerirEmisor();
  const { configSuscripcion } = await import('@/lib/suscripcion');
  const cfg = await configSuscripcion();
  const plan = cfg.planes.find((p) => p.nombre === texto(form.get('plan')));
  if (!plan) return { mensaje: 'Elija un plan' };
  const referencia = texto(form.get('referencia')).slice(0, 80) || null;
  const [ya] = await sql`select 1 from pago_suscripcion where id_emisor = ${s.emisorId} and estado = 'aviso' and fecha > now() - interval '1 day'`;
  if (ya) return { ok: true, mensaje: 'Ya avisamos al administrador; registrará su pago pronto.' };
  await sql`insert into pago_suscripcion ${sql({ id_emisor: s.emisorId, estado: 'aviso', plan: plan.nombre, meses: plan.meses, valor: plan.precio, medio: 'Transferencia', referencia, por: s.nombre || s.usuario })}`;
  revalidatePath('/configuracion/suscripcion');
  return { ok: true, mensaje: 'Listo: avisamos al administrador. Cuando registre su pago, la fecha se extiende automáticamente.' };
}
