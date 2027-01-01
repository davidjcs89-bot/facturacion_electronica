import 'server-only';
import { sql } from './db';
import { hoyEcuadorISO } from './formato';

/**
 * Filtro por defecto de las listas de transacciones, por usuario y pantalla (config_sistema «filtro:<pantalla>:<uid>»).
 * Se aplica solo cuando la pantalla se abre sin filtros en la dirección (desde el menú); al filtrar a mano manda lo escrito.
 * El periodo se guarda por nombre («este_mes») y se calcula cada día.
 */

export const PANTALLAS = {
  facturas: 'Facturas', 'notas-credito': 'Notas de crédito', 'notas-debito': 'Notas de débito', retenciones: 'Retenciones',
  'guias-remision': 'Guías de remisión', liquidaciones: 'Liquidaciones de compra', proformas: 'Proformas', pedidos: 'Pedidos', compras: 'Compras',
} as const;
export type Pantalla = keyof typeof PANTALLAS;

export const PERIODOS: Record<string, string> = {
  todo: 'Todo', hoy: 'Hoy', este_mes: 'Este mes', d7: 'Últimos 7 días', d30: 'Últimos 30 días', mes_anterior: 'Mes anterior', este_anio: 'Este año',
};
export const ORDENES: Record<string, string> = { recientes: 'Más recientes primero', antiguos: 'Más antiguos primero', valor: 'Mayor valor primero' };

export type FiltroGuardado = { periodo?: string; estado?: string; orden?: string };

const iso = (d: Date) => d.toISOString().slice(0, 10);
export function rangoPeriodo(periodo: string | undefined): { desde?: string; hasta?: string } {
  const hoy = hoyEcuadorISO();
  const [a, m] = hoy.split('-').map(Number);
  const d = (n: number) => iso(new Date(Date.parse(hoy + 'T00:00:00Z') - n * 86400000));
  switch (periodo) {
    case 'hoy': return { desde: hoy, hasta: hoy };
    case 'este_mes': return { desde: hoy.slice(0, 8) + '01', hasta: hoy };
    case 'd7': return { desde: d(6), hasta: hoy };
    case 'd30': return { desde: d(29), hasta: hoy };
    case 'mes_anterior': { const ini = new Date(Date.UTC(a, m - 2, 1)); const fin = new Date(Date.UTC(a, m - 1, 0)); return { desde: iso(ini), hasta: iso(fin) }; }
    case 'este_anio': return { desde: `${a}-01-01`, hasta: hoy };
    default: return {};
  }
}

export async function leerFiltroDefecto(pantalla: Pantalla, uid: number): Promise<FiltroGuardado | null> {
  const [r] = await sql<{ valor: FiltroGuardado }[]>`select valor from config_sistema where clave = ${`filtro:${pantalla}:${uid}`}`;
  return r?.valor ?? null;
}

/**
 * Si la pantalla se abrió sin filtros, completa p con el filtro por defecto del usuario.
 * Devuelve el filtro guardado (o null) y si se aplicó ahora.
 */
export async function aplicarFiltroDefecto(pantalla: Pantalla, uid: number, p: Record<string, string | undefined>, estados: Record<string, string> = {}) {
  const guardado = await leerFiltroDefecto(pantalla, uid);
  const sinParams = ['q', 'estado', 'desde', 'hasta', 'ord', 'p', 'tipo'].every((k) => p[k] == null);
  if (!guardado || !sinParams) return { guardado, aplicado: false, texto: '' };
  const r = rangoPeriodo(guardado.periodo);
  if (r.desde) p.desde = r.desde;
  if (r.hasta) p.hasta = r.hasta;
  if (guardado.estado) p.estado = guardado.estado;
  if (guardado.orden && guardado.orden !== 'recientes') p.ord = guardado.orden;
  const partes = [
    guardado.periodo && guardado.periodo !== 'todo' ? PERIODOS[guardado.periodo] : '',
    guardado.estado ? estados[guardado.estado] ?? '' : '',
    guardado.orden && guardado.orden !== 'recientes' ? ORDENES[guardado.orden] : '',
  ].filter(Boolean);
  return { guardado, aplicado: true, texto: partes.join(' · ') || 'Todo' };
}
