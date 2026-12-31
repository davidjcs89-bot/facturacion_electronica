import 'server-only';
import { sql } from './db';

/**
 * «Cerrar todas las sesiones» (Administración › Usuarios): se guarda la hora del cierre y toda sesión
 * iniciada antes deja de valer. Para no consultar la base en cada clic, cada servidor la relee como máximo
 * una vez por minuto (un usuario puede tardar hasta 1 minuto en salir).
 */
export type CierreSesiones = { desde: number; mensaje: string | null; por: string };

const CLAVE = 'sesiones_cerradas';
const REFRESCO_MS = 60_000;
let cache: { valor: CierreSesiones | null; leido: number } | null = null;

export async function leerCierre(fresco = false): Promise<CierreSesiones | null> {
  if (!fresco && cache && Date.now() - cache.leido < REFRESCO_MS) return cache.valor;
  try {
    const [r] = await sql<{ valor: CierreSesiones }[]>`select valor from config_sistema where clave = ${CLAVE}`;
    cache = { valor: r?.valor ?? null, leido: Date.now() };
  } catch {
    // Si la base no responde, se sigue con lo último conocido (no se saca a nadie por un error)
    cache = { valor: cache?.valor ?? null, leido: Date.now() };
  }
  return cache.valor;
}

/** ¿La sesión emitida en `iat` (segundos) fue cerrada por el administrador? */
export async function sesionCerrada(iat: number | undefined): Promise<boolean> {
  const c = await leerCierre();
  return !!c && (iat == null || iat * 1000 < c.desde);
}

/** Registra el cierre; devuelve la hora usada (en segundo exacto, para que una sesión nueva ya valga) */
export async function cerrarTodas(mensaje: string | null, por: string): Promise<number> {
  const desde = Math.floor(Date.now() / 1000) * 1000;
  const valor: CierreSesiones = { desde, mensaje, por };
  await sql`insert into config_sistema (clave, valor, fecha) values (${CLAVE}, ${sql.json(valor)}, now())
    on conflict (clave) do update set valor = excluded.valor, fecha = excluded.fecha`;
  cache = { valor, leido: Date.now() };
  return desde;
}
