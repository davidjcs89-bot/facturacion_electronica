import 'server-only';
import { createHash } from 'node:crypto';
import { redirect } from 'next/navigation';
import { sql } from './db';
import { estadoSesion, type Sesion } from './session';

export const ROL_ADMIN_SISTEMA = 1;
export const ROL_ADMIN_EMPRESA = 2;

/** Mismo cifrado que la app anterior: SHA-512 en hexadecimal (mayusculas). */
export function cifrarClave(clave: string) {
  return createHash('sha512').update(clave, 'utf8').digest('hex').toUpperCase();
}

export type ResultadoLogin = { ok: true; sesion: Sesion; sinEmisor: boolean } | { ok: false; error: string };

export async function validarCredenciales(usuario: string, clave: string): Promise<ResultadoLogin> {
  const { configSuscripcion } = await import('./suscripcion');
  const gracia = (await configSuscripcion()).gracia;
  const filas = await sql<{
    id: number; nombre_usuario: string; clave: string; nombre: string; apellido: string;
    estado: number; id_rol: number; id_emisor: number | null; habilitado: boolean; vence: string | null; emisor_estado: number | null;
  }[]>`
    select u.id, u.nombre_usuario, u.clave, u.nombre, u.apellido, u.estado, u.id_rol, u.id_emisor,
           (select e.estado from emisor e where e.id = u.id_emisor) emisor_estado,
           -- La habilitación vale por días completos en hora de Ecuador: «hasta 31/12» funciona todo el 31
           -- Incluye los días de gracia (puede entrar y pagar, pero no emitir)
           (h.fecha_desde is null or h.fecha_hasta is null or
            (now() at time zone 'America/Guayaquil')::date between h.fecha_desde::date and h.fecha_hasta::date + ${gracia}::int) habilitado,
           -- Medianoche (hora de Ecuador) al terminar el último día de gracia
           (extract(epoch from ((h.fecha_hasta::date + ${gracia}::int + 1)::timestamp at time zone 'America/Guayaquil')) * 1000)::bigint::text vence
    from usuario u
    left join emisor_habilitacion h on h.id_emisor = u.id_emisor
    -- El usuario no distingue mayúsculas («victoria» = «Victoria»); ya no puede haber dos iguales sin contar mayúsculas.
    -- Si hubiera uno eliminado con el mismo nombre, se toma primero el que no está eliminado.
    where lower(u.nombre_usuario) = lower(${usuario})
    order by (u.estado = 3), u.id
    limit 1`;
  const u = filas[0];
  if (!u || u.clave.toUpperCase() !== cifrarClave(clave)) {
    return { ok: false, error: 'Error en nombre de usuario o clave' };
  }
  if (u.estado !== 1) return { ok: false, error: 'Usuario deshabilitado' };
  // Empresa inactiva o eliminada: no se ingresa aunque tenga habilitación (el administrador la reactiva)
  if (u.id_emisor && u.id_rol !== ROL_ADMIN_SISTEMA && (u.emisor_estado === 2 || u.emisor_estado === 3)) {
    return { ok: false, error: 'La empresa está inactiva. Comuníquese con nosotros por WhatsApp al +593 99 385 8433 para reactivarla.' };
  }
  if (u.id_emisor && !u.habilitado) {
    return { ok: false, error: 'Usuario deshabilitado: la habilitación del emisor está vencida' };
  }
  // Último ingreso (lista de usuarios del administrador); si falla no impide entrar
  await sql`update usuario set ultimo_ingreso = now() where id = ${u.id}`.catch(() => undefined);
  return {
    ok: true,
    sinEmisor: !u.id_emisor && u.id_rol !== ROL_ADMIN_SISTEMA,
    sesion: {
      uid: u.id,
      usuario: u.nombre_usuario,
      nombre: `${u.nombre} ${u.apellido}`.trim(),
      rol: u.id_rol,
      emisorId: u.id_emisor,
      // El administrador del sistema no tiene fin de habilitación
      vence: u.id_rol !== ROL_ADMIN_SISTEMA && u.id_emisor && u.vence ? Number(u.vence) : null,
    },
  };
}

/** Exige sesion iniciada; si no, redirige al login. */
export async function requerirSesion(): Promise<Sesion> {
  const { sesion: s, motivo } = await estadoSesion();
  if (!s) redirect(motivo === 'cerrada' ? '/login?cerrada=1' : '/login');
  return s;
}

/** Exige sesion con un emisor activo (pantallas de comprobantes, catalogos, etc.). */
export async function requerirEmisor(): Promise<Sesion & { emisorId: number }> {
  const s = await requerirSesion();
  if (!s.emisorId) redirect(s.rol === ROL_ADMIN_SISTEMA ? '/admin/emisores' : '/configuracion/emisor');
  return s as Sesion & { emisorId: number };
}

export async function requerirAdminSistema(): Promise<Sesion> {
  const s = await requerirSesion();
  if (s.rol !== ROL_ADMIN_SISTEMA) redirect('/');
  return s;
}
