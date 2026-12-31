import 'server-only';
import { sql } from './db';

/** Historial de cambios de cada usuario (nombre de usuario, estado, rol, empresa, correo y clave) */
export type CambioUsuario = { campo: string; antes: string | null; despues: string | null };
export const ESTADOS_USUARIO: Record<number, string> = { 0: 'Sin confirmar', 1: 'Activo', 2: 'Inactivo', 3: 'Eliminado' };
export const ROLES_USUARIO: Record<number, string> = { 1: 'Admin sistema', 2: 'Admin empresa' };

export async function registrarCambios(idUsuario: number, cambios: CambioUsuario[], por: string, extra: { motivo?: string | null; avisado?: boolean } = {}) {
  if (!cambios.length) return;
  try {
    await sql`insert into usuario_historial ${sql(cambios.map((c) => ({
      id_usuario: idUsuario, campo: c.campo, antes: c.antes, despues: c.despues,
      motivo: extra.motivo ?? null, por: por.slice(0, 100), avisado: !!extra.avisado,
    })))}`;
  } catch (e) {
    console.error('historial usuario', (e as Error).message); // el historial no debe impedir guardar
  }
}

/** Nombre de la empresa para mostrar en el historial */
export async function nombreEmpresa(id: number | null): Promise<string | null> {
  if (!id) return null;
  const [e] = await sql<{ n: string }[]>`select coalesce(nullif(nombre_comercial, ''), razon_social) n from emisor where id = ${id}`;
  return e?.n ?? `Empresa ${id}`;
}
