'use server';
import { revalidatePath } from 'next/cache';
import { requerirAdminSistema } from '@/lib/auth';
import { sql } from '@/lib/db';
import { texto } from '@/lib/params';
import type { EstadoForm } from '../_comun/Msg';

const MEDIOS = ['Transferencia', 'Efectivo', 'Depósito', 'Tarjeta (Payphone)', 'Otro'];

/** Registra el pago de una empresa y extiende su habilitación (desde el vencimiento, sin perder días) */
export async function registrarPago(_p: EstadoForm, form: FormData): Promise<EstadoForm> {
  const s = await requerirAdminSistema();
  const id = Number(form.get('id_emisor'));
  const { configSuscripcion, sumarMeses, hoyEc, fechaCorta } = await import('@/lib/suscripcion');
  const cfg = await configSuscripcion();
  const plan = cfg.planes.find((p) => p.nombre === texto(form.get('plan')));
  if (!plan) return { mensaje: 'Elija un plan' };
  const medio = MEDIOS.includes(texto(form.get('medio'))) ? texto(form.get('medio')) : 'Otro';
  const fechaPago = texto(form.get('fecha_pago'));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaPago)) return { mensaje: 'Fecha de pago no válida' };
  const referencia = texto(form.get('referencia')).slice(0, 80) || null;
  const [h] = await sql<{ hasta: string | null; desde: string | null }[]>`
    select to_char(fecha_hasta, 'YYYY-MM-DD') hasta, to_char(fecha_desde, 'YYYY-MM-DD') desde from emisor_habilitacion where id_emisor = ${id}`;
  const nuevo = sumarMeses(h?.hasta ?? null, plan.meses, hoyEc());
  await sql.begin(async (tx) => {
    await tx`insert into emisor_habilitacion (id_emisor, fecha_desde, fecha_hasta)
      values (${id}, ${h?.desde ?? hoyEc()}::timestamp, ${nuevo}::timestamp + interval '23 hours 59 minutes')
      on conflict (id_emisor) do update set fecha_hasta = excluded.fecha_hasta`;
    await tx`insert into pago_suscripcion ${tx({ id_emisor: id, estado: 'registrado', plan: plan.nombre, meses: plan.meses, valor: plan.precio, medio, referencia,
      fecha_pago: fechaPago, hasta_antes: h?.hasta ?? null, hasta_nuevo: nuevo, por: s.nombre || s.usuario })}`;
    await tx`update pago_suscripcion set estado = 'atendido' where id_emisor = ${id} and estado = 'aviso'`;
  });
  revalidatePath('/admin/por-vencer');
  revalidatePath(`/admin/emisores/${id}`);
  return { ok: true, mensaje: `Pago registrado: habilitado hasta ${fechaCorta(nuevo)}. La empresa verá la nueva fecha la próxima vez que ingrese.` };
}
