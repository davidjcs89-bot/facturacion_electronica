'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requerirAdminSistema, cifrarClave } from '@/lib/auth';
import { sql } from '@/lib/db';
import { entero, texto } from '@/lib/params';
import { emailValido } from '@/lib/validaciones';
import type { EstadoForm } from '../_comun/Msg';

export async function guardarUsuario(_p: EstadoForm, form: FormData): Promise<EstadoForm> {
  const s = await requerirAdminSistema();
  const id = entero(form.get('id'));
  // Al editar, el nombre de usuario no se cambia aquí: se usa «Cambiar…» (queda en el historial)
  const [previo] = id ? await sql<{ nombre_usuario: string; estado: number; id_rol: number; id_emisor: number | null; correo: string | null }[]>`
    select nombre_usuario, estado, id_rol, id_emisor, correo from usuario where id = ${id}` : [];
  if (id && !previo) return { mensaje: 'Usuario no encontrado' };
  const d = {
    nombre_usuario: previo ? previo.nombre_usuario : texto(form.get('nombre_usuario')),
    nombre: texto(form.get('nombre')).toUpperCase(),
    apellido: texto(form.get('apellido')).toUpperCase(),
    correo: texto(form.get('correo')),
    numero_telefono: texto(form.get('numero_telefono')),
    direccion_dom_cuenta: texto(form.get('direccion_dom_cuenta')).toUpperCase(),
    ciudad: texto(form.get('ciudad')).toUpperCase(),
    provincia: texto(form.get('provincia')).toUpperCase(),
    estado: entero(form.get('estado')) ?? 1,
    id_categoria: entero(form.get('id_categoria')) ?? 4,
    id_rol: entero(form.get('id_rol')) ?? 2,
    id_emisor: entero(form.get('id_emisor')),
    notificaciones: form.get('notificaciones') === 'on',
  };
  const clave = String(form.get('clave') ?? '');
  if (!previo && !/^\S{3,15}$/.test(d.nombre_usuario)) return { mensaje: 'Usuario: de 3 a 15 caracteres, sin espacios' };
  if (!d.nombre || !d.apellido) return { mensaje: 'Ingrese nombre y apellido' };
  if (previo && d.estado === 3 && previo.estado !== 3) {
    const { motivoParaNoEliminar } = await import('@/lib/historialUsuario');
    const m = await motivoParaNoEliminar(id!, s.uid);
    if (m) return { mensaje: `No se puede poner como Eliminado: ${m}` };
  }
  if (!emailValido(d.correo)) return { mensaje: 'Correo no válido' };
  const largos: [string, string, number][] = [
    ['Nombre', d.nombre, 50], ['Apellido', d.apellido, 50], ['Correo', d.correo, 50], ['Teléfono', d.numero_telefono, 15],
    ['Dirección', d.direccion_dom_cuenta, 70], ['Ciudad', d.ciudad, 40], ['Provincia', d.provincia, 40],
  ];
  for (const [n, v, m] of largos) if (v.length > m) return { mensaje: `${n}: máximo ${m} caracteres` };
  if (!d.numero_telefono || !d.direccion_dom_cuenta || !d.ciudad || !d.provincia) return { mensaje: 'Complete teléfono, dirección, ciudad y provincia' };
  if (!id && clave.length < 6) return { mensaje: 'La clave debe tener al menos 6 caracteres' };
  if (id && clave && clave.length < 6) return { mensaje: 'La nueva clave debe tener al menos 6 caracteres' };
  const dup = previo ? [] : await sql`select 1 from usuario where lower(nombre_usuario) = lower(${d.nombre_usuario}) and estado <> 3`;
  if (dup.length) return { mensaje: 'Ese nombre de usuario ya existe' };
  let nuevo = id;
  if (id) {
    await sql`update usuario set ${sql(d)}, fecha_modificacion = now() at time zone 'America/Guayaquil'
      ${clave ? sql`, clave = ${cifrarClave(clave)}` : sql``} where id = ${id}`;
    const { registrarCambios, nombreEmpresa, ESTADOS_USUARIO, ROLES_USUARIO } = await import('@/lib/historialUsuario');
    const cambios = [];
    if (previo.estado !== d.estado) cambios.push({ campo: 'Estado', antes: ESTADOS_USUARIO[previo.estado] ?? String(previo.estado), despues: ESTADOS_USUARIO[d.estado] ?? String(d.estado) });
    if (previo.id_rol !== d.id_rol) cambios.push({ campo: 'Rol', antes: ROLES_USUARIO[previo.id_rol] ?? String(previo.id_rol), despues: ROLES_USUARIO[d.id_rol] ?? String(d.id_rol) });
    if ((previo.id_emisor ?? null) !== (d.id_emisor ?? null)) cambios.push({ campo: 'Empresa', antes: await nombreEmpresa(previo.id_emisor), despues: await nombreEmpresa(d.id_emisor ?? null) });
    if ((previo.correo ?? '').toLowerCase() !== d.correo.toLowerCase()) cambios.push({ campo: 'Correo', antes: previo.correo?.toLowerCase() ?? null, despues: d.correo.toLowerCase() });
    if (clave) cambios.push({ campo: 'Clave', antes: null, despues: 'Cambiada por el administrador' });
    await registrarCambios(id, cambios, s.nombre || s.usuario);
  } else {
    const [r] = await sql<{ id: number }[]>`insert into usuario ${sql({ ...d, clave: cifrarClave(clave) })} returning id`;
    nuevo = r.id;
  }
  revalidatePath('/admin/usuarios');
  redirect(`/admin/usuarios/${nuevo}?guardado=1`);
}

/** Baja logica (estado 3), como la app anterior */
export async function eliminarUsuario(form: FormData) {
  const s = await requerirAdminSistema();
  const id = Number(form.get('id'));
  if (id === s.uid) redirect(`/admin/usuarios/${id}?error=propio`);
  // Solo se eliminan usuarios sin registros (los que tienen comprobantes se ponen Inactivos)
  const { motivoParaNoEliminar } = await import('@/lib/historialUsuario');
  if (await motivoParaNoEliminar(id, s.uid)) redirect(`/admin/usuarios/${id}?error=registros`);
  const [antes] = await sql<{ estado: number }[]>`select estado from usuario where id = ${id}`;
  await sql`update usuario set estado = 3, fecha_modificacion = now() at time zone 'America/Guayaquil' where id = ${id}`;
  if (antes && antes.estado !== 3) {
    const { registrarCambios, ESTADOS_USUARIO } = await import('@/lib/historialUsuario');
    await registrarCambios(id, [{ campo: 'Estado', antes: ESTADOS_USUARIO[antes.estado] ?? String(antes.estado), despues: 'Eliminado' }], s.nombre || s.usuario);
  }
  revalidatePath('/admin/usuarios');
  redirect('/admin/usuarios');
}

/** Cierra las sesiones de todos los usuarios del sistema (útil antes de una actualización) */
export async function cerrarTodasSesiones(_p: EstadoForm, form: FormData): Promise<EstadoForm> {
  const s = await requerirAdminSistema();
  if (texto(form.get('confirmar')).toUpperCase() !== 'CERRAR') return { mensaje: 'Para confirmar escriba CERRAR' };
  const mensaje = texto(form.get('mensaje')).replace(/\s+/g, ' ').slice(0, 160) || null;
  const { cerrarTodas } = await import('@/lib/cierreSesiones');
  const { guardarSesion, borrarSesion } = await import('@/lib/session');
  await cerrarTodas(mensaje, s.nombre);
  if (form.get('incluirme') === 'on') {
    await borrarSesion();
    redirect('/login?cerrada=1');
  }
  // Se renueva la sesión del administrador para que siga dentro
  await guardarSesion(s);
  revalidatePath('/admin/usuarios');
  return { ok: true, mensaje: 'Se cerraron todas las sesiones. Cada usuario sale en su próximo clic (como máximo en 1 minuto).' };
}

/** Guarda el filtro con el que se abre la lista de usuarios para este administrador */
export async function guardarFiltroUsuarios(_p: { ok?: boolean; mensaje?: string }, form: FormData): Promise<{ ok?: boolean; mensaje?: string }> {
  const s = await requerirAdminSistema();
  const { ORDENES_USUARIOS } = await import('./orden');
  const estado = String(form.get('estado') ?? 'visibles');
  const rol = String(form.get('rol') ?? '');
  const ord = String(form.get('ord') ?? 'id');
  const dir = form.get('dir') === 'asc' ? 'asc' : 'desc';
  if (!['visibles', 'todos', '0', '1', '2', '3'].includes(estado) || !['', '1', '2'].includes(rol) || !(ord in ORDENES_USUARIOS)) return { mensaje: 'Filtro no válido' };
  const valor = { estado, rol, ord, dir };
  await sql`insert into config_sistema (clave, valor, fecha) values (${'filtro_usuarios:' + s.uid}, ${sql.json(valor)}, now())
    on conflict (clave) do update set valor = excluded.valor, fecha = excluded.fecha`;
  revalidatePath('/admin/usuarios');
  return { ok: true, mensaje: 'Filtro por defecto guardado' };
}

const USUARIO_VALIDO = /^\S{3,15}$/;

/** ¿Está libre ese nombre de usuario? (se revisa mientras se escribe) */
export async function usuarioDisponible(nombre: string, id: number): Promise<string | null> {
  await requerirAdminSistema();
  const n = String(nombre ?? '').trim();
  if (!USUARIO_VALIDO.test(n)) return 'De 3 a 15 caracteres, sin espacios';
  const [r] = await sql<{ id: number }[]>`select id from usuario where lower(nombre_usuario) = lower(${n}) and estado <> 3 limit 1`;
  if (r && r.id === id) return 'Es el mismo nombre actual';
  return r ? 'Ese nombre de usuario ya existe' : null;
}

/** Cambia el nombre de usuario (solo el administrador del sistema), deja el historial y avisa por correo si se pide */
export async function cambiarNombreUsuario(_p: EstadoForm, form: FormData): Promise<EstadoForm> {
  const s = await requerirAdminSistema();
  const id = entero(form.get('id')) ?? 0;
  const nuevo = texto(form.get('nuevo'));
  const motivo = texto(form.get('motivo')).replace(/\s+/g, ' ').slice(0, 150) || null;
  const avisar = form.get('avisar') === 'on';
  const [u] = await sql<{ nombre_usuario: string; correo: string | null; nombre: string | null }[]>`
    select nombre_usuario, lower(correo) correo, nombre from usuario where id = ${id}`;
  if (!u) return { mensaje: 'Usuario no encontrado' };
  const error = await usuarioDisponible(nuevo, id);
  if (error) return { mensaje: error };
  await sql`update usuario set nombre_usuario = ${nuevo}, fecha_modificacion = now() at time zone 'America/Guayaquil' where id = ${id}`;
  let avisado = false;
  if (avisar && u.correo && emailValido(u.correo)) {
    const { enviarCorreo, registrarLog } = await import('@/lib/correo');
    const err = await enviarCorreo(u.correo, 'Su nombre de usuario cambió - Facturación Electrónica',
      `<p>Hola${u.nombre ? ' ' + u.nombre.replace(/[<>&]/g, '') : ''},</p><p>Su nombre de usuario para ingresar al sistema de facturación cambió a: <strong>${nuevo.replace(/[<>&]/g, '')}</strong></p>` +
      `<p>Su clave sigue siendo la misma. Si tiene dudas, comuníquese con el administrador.</p>`);
    if (err) await registrarLog(`Aviso cambio de usuario ${id}: ${err}`); else avisado = true;
  }
  const { registrarCambios } = await import('@/lib/historialUsuario');
  await registrarCambios(id, [{ campo: 'Usuario', antes: u.nombre_usuario, despues: nuevo }], s.nombre || s.usuario, { motivo, avisado });
  revalidatePath(`/admin/usuarios/${id}`);
  revalidatePath('/admin/usuarios');
  return { ok: true, mensaje: `Nombre de usuario cambiado de «${u.nombre_usuario}» a «${nuevo}».${avisar && !avisado ? ' No se pudo enviar el correo de aviso.' : ''}` };
}

/** Borra por completo un usuario sin ningún registro (no se puede deshacer); se confirma escribiendo BORRAR */
export async function borrarUsuarioDefinitivo(_p: EstadoForm, form: FormData): Promise<EstadoForm> {
  const s = await requerirAdminSistema();
  const id = entero(form.get('id')) ?? 0;
  if (texto(form.get('confirmar')).toUpperCase() !== 'BORRAR') return { mensaje: 'Para confirmar escriba BORRAR' };
  const { motivosParaNoBorrar } = await import('@/lib/historialUsuario');
  const motivos = await motivosParaNoBorrar(id, s.uid);
  if (motivos.length) return { mensaje: `No se puede borrar: ${motivos.join('; ')}.` };
  const [u] = await sql<{ nombre_usuario: string }[]>`select nombre_usuario from usuario where id = ${id}`;
  await sql.begin(async (tx) => {
    await tx`delete from codigos_seguridad where id_usuario = ${id}`;
    await tx`delete from usuario_historial where id_usuario = ${id}`;
    await tx`delete from usuario where id = ${id}`;
  });
  const { registrarLog } = await import('@/lib/correo');
  await registrarLog(`Usuario ${id} (${u?.nombre_usuario}) borrado definitivamente por ${s.nombre || s.usuario}`);
  revalidatePath('/admin/usuarios');
  redirect('/admin/usuarios?borrado=1');
}
