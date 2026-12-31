'use server';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { requerirSesion } from '@/lib/auth';
import { sql } from '@/lib/db';

/** El usuario acepta las versiones vigentes que tenía pendientes (todas juntas) */
export async function aceptarDocumentos(_p: { mensaje?: string }, form: FormData): Promise<{ mensaje?: string }> {
  const s = await requerirSesion();
  const { pendientes } = await import('@/lib/legal');
  const pend = await pendientes(s.uid);
  const marcados = new Set(form.getAll('doc').map(Number));
  if (!pend.length) redirect('/');
  if (pend.some((d) => !marcados.has(d.id))) return { mensaje: 'Para continuar debe aceptar todos los documentos' };
  const h = await headers();
  const ip = (h.get('x-forwarded-for') ?? '').split(',')[0].trim().slice(0, 64) || null;
  const navegador = (h.get('user-agent') ?? '').slice(0, 300) || null;
  await sql`insert into aceptacion_legal ${sql(pend.map((d) => ({ id_usuario: s.uid, id_documento: d.id, ip, navegador })))} on conflict do nothing`;
  redirect('/');
}
