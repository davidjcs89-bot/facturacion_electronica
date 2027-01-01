'use server';
import { revalidatePath } from 'next/cache';
import { requerirEmisor } from '@/lib/auth';
import { sql } from '@/lib/db';
import { PANTALLAS, PERIODOS, ORDENES, type Pantalla } from '@/lib/filtroDefecto';

export type EstadoFiltro = { ok?: boolean; mensaje?: string };

export async function guardarFiltroDefecto(_p: EstadoFiltro, form: FormData): Promise<EstadoFiltro> {
  const s = await requerirEmisor();
  const pantalla = String(form.get('pantalla') ?? '') as Pantalla;
  if (!(pantalla in PANTALLAS)) return { mensaje: 'Pantalla no válida' };
  const periodo = String(form.get('periodo') ?? 'todo');
  const estado = String(form.get('estado') ?? '');
  const orden = String(form.get('orden') ?? 'recientes');
  if (!(periodo in PERIODOS) || !(orden in ORDENES) || (estado && !/^\d{1,2}$/.test(estado))) return { mensaje: 'Filtro no válido' };
  const todas = form.get('todas') === 'on';
  const destino = todas ? (Object.keys(PANTALLAS) as Pantalla[]) : [pantalla];
  for (const d of destino) {
    // En «todas», el estado solo se copia a las pantallas de comprobantes del SRI (pedidos y compras tienen otros estados)
    const est = d === pantalla || !['pedidos', 'compras', 'proformas'].includes(d) ? estado : '';
    await sql`insert into config_sistema (clave, valor, fecha) values (${`filtro:${d}:${s.uid}`}, ${sql.json({ periodo, estado: est, orden })}, now())
      on conflict (clave) do update set valor = excluded.valor, fecha = excluded.fecha`;
    revalidatePath(`/${d}`);
  }
  return { ok: true, mensaje: todas ? 'Filtro por defecto guardado en todas las transacciones' : 'Filtro por defecto guardado' };
}

export async function quitarFiltroDefecto(_p: EstadoFiltro, form: FormData): Promise<EstadoFiltro> {
  const s = await requerirEmisor();
  const pantalla = String(form.get('pantalla') ?? '') as Pantalla;
  if (!(pantalla in PANTALLAS)) return { mensaje: 'Pantalla no válida' };
  await sql`delete from config_sistema where clave = ${`filtro:${pantalla}:${s.uid}`}`;
  revalidatePath(`/${pantalla}`);
  return { ok: true, mensaje: 'Filtro por defecto quitado' };
}
