import { sql } from '@/lib/db';
import { sesionActual } from '@/lib/session';

/** CSV de quién aceptó una versión (solo administrador del sistema) */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await sesionActual();
  if (!s || s.rol !== 1) return new Response('No autorizado', { status: 401 });
  const id = Number((await params).id);
  const filas = await sql<{ usuario: string; nombre: string; empresa: string | null; fecha: string | null; ip: string | null; navegador: string | null }[]>`
    select u.nombre_usuario usuario, trim(coalesce(u.nombre,'') || ' ' || coalesce(u.apellido,'')) nombre, coalesce(nullif(e.nombre_comercial, ''), e.razon_social) empresa,
      to_char(a.fecha at time zone 'America/Guayaquil', 'YYYY-MM-DD HH24:MI:SS') fecha, a.ip, a.navegador
    from usuario u left join emisor e on e.id = u.id_emisor left join aceptacion_legal a on a.id_usuario = u.id and a.id_documento = ${id}
    where u.estado = 1 and u.id_rol <> 1 order by a.fecha nulls first, u.nombre_usuario`;
  const c = (v: string | null) => `"${String(v ?? '').replace(/"/g, '""').replace(/^[=+\-@]/, "'$&")}"`;
  const csv = '\uFEFFUsuario;Nombre;Empresa;Aceptó (fecha y hora);IP;Navegador\n' +
    filas.map((f) => [f.usuario, f.nombre, f.empresa, f.fecha ?? 'PENDIENTE', f.ip, f.navegador].map(c).join(';')).join('\n');
  return new Response(csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="aceptaciones-${id}.csv"` } });
}
