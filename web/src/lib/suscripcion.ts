import 'server-only';
import { sql } from './db';

/**
 * Suscripción de cada empresa: período de prueba, planes, avisos de vencimiento y días de gracia.
 * La configuración la cambia el administrador del sistema (Administración › Configuración del sistema).
 */
/** Las empresas registradas antes de esta fecha ya eran clientes: nunca se muestran «en prueba» */
export const INICIO_PRUEBAS = '2026-12-31';

export type Plan = { nombre: string; meses: number; precio: number };
export type ConfigSuscripcion = {
  dias_prueba: number; planes: Plan[]; aviso_desde: number; ventana_desde: number; correos: number[]; gracia: number; iva_incluido: boolean;
};
export const CONFIG_INICIAL: ConfigSuscripcion = {
  dias_prueba: 60, planes: [{ nombre: 'Mensual', meses: 1, precio: 10 }, { nombre: 'Anual', meses: 12, precio: 100 }],
  aviso_desde: 15, ventana_desde: 5, correos: [15, 7, 3, 1, 0], gracia: 5, iva_incluido: true,
};

let cache: { v: ConfigSuscripcion; t: number } | null = null;
export async function configSuscripcion(fresca = false): Promise<ConfigSuscripcion> {
  if (!fresca && cache && Date.now() - cache.t < 60_000) return cache.v;
  try {
    const [r] = await sql<{ valor: Partial<ConfigSuscripcion> }[]>`select valor from config_sistema where clave = 'suscripcion'`;
    cache = { v: { ...CONFIG_INICIAL, ...(r?.valor ?? {}) }, t: Date.now() };
  } catch {
    cache = { v: cache?.v ?? CONFIG_INICIAL, t: Date.now() };
  }
  return cache.v;
}
export async function guardarConfigSuscripcion(c: ConfigSuscripcion) {
  await sql`insert into config_sistema (clave, valor, fecha) values ('suscripcion', ${sql.json(c)}, now())
    on conflict (clave) do update set valor = excluded.valor, fecha = excluded.fecha`;
  cache = { v: c, t: Date.now() };
}

export type EstadoSuscripcion = {
  hasta: string | null; // aaaa-mm-dd (último día habilitado)
  dias: number | null; // días que quedan (0 = vence hoy; negativo = vencida)
  vencida: boolean; enGracia: boolean; finGracia: string | null;
  enPrueba: boolean; plan: string | null;
  nivel: 'ok' | 'aviso' | 'urgente' | 'vencida';
};

/** Estado de la suscripción de una empresa (una consulta liviana por id) */
export async function estadoSuscripcion(emisorId: number | null): Promise<EstadoSuscripcion | null> {
  if (!emisorId) return null;
  const c = await configSuscripcion();
  const [r] = await sql<{ hasta: string | null; dias: number | null; pagos: number; plan: string | null }[]>`
    select to_char(h.fecha_hasta, 'YYYY-MM-DD') hasta,
      (h.fecha_hasta::date - (now() at time zone 'America/Guayaquil')::date) dias,
      (case when (select e.fecha_creacion from emisor e where e.id = ${emisorId}) < ${INICIO_PRUEBAS}::date then 1 else
        (select count(*) from pago_suscripcion p where p.id_emisor = ${emisorId} and p.estado = 'registrado') end)::int pagos,
      (select p.plan from pago_suscripcion p where p.id_emisor = ${emisorId} and p.estado = 'registrado' order by p.fecha desc limit 1) plan
    from emisor_habilitacion h where h.id_emisor = ${emisorId}`;
  if (!r || r.hasta == null || r.dias == null) return null;
  const vencida = r.dias < 0;
  const enGracia = vencida && -r.dias <= c.gracia;
  const fin = new Date(r.hasta + 'T12:00:00Z'); fin.setUTCDate(fin.getUTCDate() + c.gracia);
  return {
    hasta: r.hasta, dias: r.dias, vencida, enGracia, finGracia: fin.toISOString().slice(0, 10),
    enPrueba: r.pagos === 0, plan: r.plan,
    nivel: vencida ? 'vencida' : r.dias <= c.ventana_desde ? 'urgente' : r.dias <= c.aviso_desde ? 'aviso' : 'ok',
  };
}

/** dd/mm/aaaa desde aaaa-mm-dd */
export const fechaCorta = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—');

/** Nueva fecha «hasta» al pagar N meses: desde el vencimiento (o desde hoy si ya venció), sin perder días */
export function sumarMeses(hasta: string | null, meses: number, hoy: string): string {
  const base = hasta && hasta >= hoy ? hasta : hoy;
  const d = new Date(base + 'T12:00:00Z');
  const dia = d.getUTCDate();
  d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + meses);
  const ultimo = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(dia, ultimo));
  return d.toISOString().slice(0, 10);
}
export const hoyEc = () => new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Guayaquil' })).toLocaleDateString('en-CA');
export function sumarDias(iso: string, dias: number): string {
  const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + dias); return d.toISOString().slice(0, 10);
}
