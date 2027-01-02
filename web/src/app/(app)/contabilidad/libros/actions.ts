'use server';
import { revalidatePath } from 'next/cache';
import { requerirEmisor } from '@/lib/auth';
import { sql } from '@/lib/db';
import { CONT } from '@/lib/contabilidad';
import { CUENTAS_AUTO, reprocesar } from '@/lib/asientos';

export type Estado = { ok?: boolean; mensaje?: string };
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const CLASES = ['Ajuste', 'Apertura', 'Depreciación', 'Provisión', 'Cierre'];

async function requerirContabilidad() {
  const s = await requerirEmisor();
  const [e] = await sql<{ cont_estado: number }[]>`select cont_estado from emisor where id = ${s.emisorId}`;
  if (e?.cont_estado !== CONT.ACTIVA) throw new Error('La contabilidad no está activada para esta empresa');
  return s;
}

export type LineaManual = { codigo: string; debe: number; haber: number; detalle?: string };

export async function crearAsientoManual(datos: { fecha: string; clase: string; concepto: string; lineas: LineaManual[] }): Promise<Estado> {
  try {
    const s = await requerirContabilidad();
    const e = s.emisorId;
    if (!ISO.test(datos.fecha)) return { mensaje: 'Fecha no válida' };
    if (!CLASES.includes(datos.clase)) return { mensaje: 'Tipo de asiento no válido' };
    const concepto = String(datos.concepto ?? '').trim();
    if (concepto.length < 3) return { mensaje: 'Escriba el concepto del asiento' };
    const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
    const lineas = (datos.lineas ?? []).map((l) => ({ codigo: String(l.codigo ?? '').trim(), debe: r2(l.debe), haber: r2(l.haber), detalle: String(l.detalle ?? '').trim().slice(0, 200) || null }))
      .filter((l) => l.codigo && (l.debe > 0 || l.haber > 0));
    if (lineas.length < 2) return { mensaje: 'El asiento necesita al menos dos líneas con valor' };
    if (lineas.some((l) => l.debe < 0 || l.haber < 0 || (l.debe > 0 && l.haber > 0))) return { mensaje: 'Cada línea va al debe o al haber, no a los dos, y sin valores negativos' };
    const d = r2(lineas.reduce((a, l) => a + l.debe, 0)), h = r2(lineas.reduce((a, l) => a + l.haber, 0));
    if (Math.abs(d - h) >= 0.005) return { mensaje: `El asiento no cuadra: debe ${d.toFixed(2)} y haber ${h.toFixed(2)}` };
    const codigos = [...new Set(lineas.map((l) => l.codigo))];
    const ok = await sql<{ codigo: string }[]>`select distinct codigo from plan_cuenta where codigo in ${sql(codigos)} and (id_emisor is null or id_emisor = ${e})`;
    if (ok.length !== codigos.length) return { mensaje: 'Hay cuentas que no existen en su plan de cuentas' };
    await sql.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(${770000 + e})`;
      const [m] = await tx<{ n: number }[]>`select coalesce(max(numero), 0)::int n from asiento where id_emisor = ${e}`;
      const [a] = await tx<{ id: number }[]>`insert into asiento (id_emisor, numero, fecha, tipo, origen, clase, concepto, id_usuario)
        values (${e}, ${m.n + 1}, ${datos.fecha}::date, 'manual', 'manual', ${datos.clase}, ${concepto.slice(0, 300)}, ${s.uid}) returning id`;
      await tx`insert into asiento_linea (id_asiento, codigo, debe, haber, detalle)
        select ${a.id}, * from unnest(${lineas.map((l) => l.codigo)}::text[], ${lineas.map((l) => l.debe)}::numeric[], ${lineas.map((l) => l.haber)}::numeric[], ${lineas.map((l) => l.detalle)}::text[])`;
    });
    revalidatePath('/contabilidad/diario');
    return { ok: true, mensaje: 'Asiento guardado' };
  } catch (err) {
    return { mensaje: (err as Error).message };
  }
}

export async function eliminarAsientoManual(form: FormData) {
  const s = await requerirContabilidad();
  await sql`delete from asiento where id = ${Number(form.get('id'))} and id_emisor = ${s.emisorId} and tipo = 'manual'`;
  const { registrarLog } = await import('@/lib/correo');
  await registrarLog(`Asiento manual ${Number(form.get('id'))} eliminado por el usuario ${s.uid} (emisor ${s.emisorId})`).catch(() => undefined);
  revalidatePath('/contabilidad/diario');
}

export async function guardarCuentaAuto(form: FormData) {
  const s = await requerirContabilidad();
  const clave = String(form.get('clave') ?? ''), codigo = String(form.get('codigo') ?? '');
  if (!CUENTAS_AUTO.some((c) => c.clave === clave)) return;
  const [p] = await sql`select 1 from plan_cuenta where codigo = ${codigo} and (id_emisor is null or id_emisor = ${s.emisorId})`;
  if (!p) return;
  await sql`insert into cuenta_auto (id_emisor, clave, codigo) values (${s.emisorId}, ${clave}, ${codigo})
    on conflict (id_emisor, clave) do update set codigo = excluded.codigo`;
  revalidatePath('/contabilidad/cuentas');
}

export async function reprocesarAsientos(_p: Estado, form: FormData): Promise<Estado> {
  try {
    const s = await requerirContabilidad();
    const desde = String(form.get('desde') ?? ''), hasta = String(form.get('hasta') ?? '');
    if (!ISO.test(desde) || !ISO.test(hasta) || desde > hasta) return { mensaje: 'Revise las fechas' };
    const n = await reprocesar(s.emisorId, desde, hasta);
    const { registrarLog } = await import('@/lib/correo');
    await registrarLog(`Asientos automáticos reprocesados del ${desde} al ${hasta} por el usuario ${s.uid} (emisor ${s.emisorId}): ${n} generados`).catch(() => undefined);
    revalidatePath('/contabilidad', 'layout');
    return { ok: true, mensaje: `Listo: ${n} asientos automáticos generados de nuevo con los costos y cuentas actuales` };
  } catch (err) {
    return { mensaje: (err as Error).message };
  }
}
