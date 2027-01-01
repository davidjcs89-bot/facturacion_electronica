'use server';
import { revalidatePath } from 'next/cache';
import { requerirAdminSistema } from '@/lib/auth';
import { ejecutarLimpieza } from '@/lib/limpieza';

export async function limpiarAhora(_p: { ok?: boolean; mensaje?: string }, form: FormData): Promise<{ ok?: boolean; mensaje?: string }> {
  const s = await requerirAdminSistema();
  if (String(form.get('confirmar') ?? '').trim().toUpperCase() !== 'BORRAR') return { mensaje: 'Escriba BORRAR para confirmar' };
  const r = await ejecutarLimpieza(`manual por ${s.nombre || s.usuario}`);
  revalidatePath('/admin/limpieza');
  revalidatePath('/admin/emisores');
  return { ok: !r.errores.length, mensaje: `Se borraron ${r.borrados} emisores y ${r.usuBorrados} usuarios.${r.errores.length ? ` No se pudieron borrar: ${r.errores.join(' | ')}` : ''}` };
}
