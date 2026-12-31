'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requerirAdminSistema } from '@/lib/auth';
import { sql } from '@/lib/db';
import type { EstadoForm } from '../_comun/Msg';

/** Guarda un borrador o publica una nueva versión (lo publicado ya no se edita: queda como respaldo legal) */
export async function guardarVersion(_p: EstadoForm, form: FormData): Promise<EstadoForm> {
  const s = await requerirAdminSistema();
  const tipo = String(form.get('tipo'));
  if (tipo !== 'terminos' && tipo !== 'privacidad') return { mensaje: 'Documento no válido' };
  const id = Number(form.get('id')) || 0;
  const resumen = String(form.get('resumen') ?? '').trim().slice(0, 2000) || null;
  const texto = String(form.get('texto') ?? '').trim();
  const vigente = String(form.get('vigente_desde') ?? '');
  const publicar = form.get('accion') === 'publicar';
  if (texto.length < 50) return { mensaje: 'Escriba el texto completo del documento' };
  if (texto.length > 200_000) return { mensaje: 'El texto es demasiado largo' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(vigente)) return { mensaje: 'Fecha de vigencia no válida' };
  let docId = id;
  if (id) {
    const [d] = await sql<{ publicado: boolean }[]>`select publicado from documento_legal where id = ${id} and tipo = ${tipo}`;
    if (!d) return { mensaje: 'Borrador no encontrado' };
    if (d.publicado) return { mensaje: 'Una versión publicada no se puede editar: publique una nueva versión' };
    await sql`update documento_legal set resumen = ${resumen}, texto = ${texto}, vigente_desde = ${vigente}, por = ${s.nombre || s.usuario}, fecha = now() where id = ${id}`;
  } else {
    const [n] = await sql<{ id: number }[]>`
      insert into documento_legal (tipo, version, resumen, texto, vigente_desde, por)
      values (${tipo}, (select coalesce(max(version), 0) + 1 from documento_legal where tipo = ${tipo}), ${resumen}, ${texto}, ${vigente}, ${s.nombre || s.usuario})
      returning id`;
    docId = n.id;
  }
  if (publicar) await sql`update documento_legal set publicado = true, fecha_publicacion = now() where id = ${docId}`;
  revalidatePath('/admin/legal');
  redirect(`/admin/legal?${publicar ? 'publicado' : 'guardado'}=1`);
}

/** Borra un borrador (nunca una versión publicada) */
export async function borrarBorrador(form: FormData) {
  await requerirAdminSistema();
  await sql`delete from documento_legal where id = ${Number(form.get('id'))} and not publicado`;
  revalidatePath('/admin/legal');
  redirect('/admin/legal');
}
