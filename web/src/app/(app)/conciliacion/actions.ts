'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import readXlsxFile from 'read-excel-file/node';
import { requerirEmisor } from '@/lib/auth';
import { sql } from '@/lib/db';
import { CONT } from '@/lib/contabilidad';
import { detectarColumnas, leerMovimientos, type Mapeo } from '@/lib/conciliacion';

export type Estado = { ok?: boolean; mensaje?: string; columnas?: string[]; filaTitulos?: number };

async function requerirContabilidad() {
  const s = await requerirEmisor();
  const [e] = await sql<{ cont_estado: number }[]>`select cont_estado from emisor where id = ${s.emisorId}`;
  if (e?.cont_estado !== CONT.ACTIVA) throw new Error('La contabilidad no está activada para esta empresa');
  return s;
}

async function leerArchivo(f: File): Promise<unknown[][]> {
  if (/\.xlsx$/i.test(f.name)) { const h = await readXlsxFile(Buffer.from(await f.arrayBuffer())); return (h[0]?.data ?? []) as unknown[][]; }
  if (/\.(csv|txt)$/i.test(f.name)) {
    const t = await f.text();
    const sep = (t.split(/\r?\n/).slice(0, 10).join('\n').match(/;/g)?.length ?? 0) > (t.split(/\r?\n/).slice(0, 10).join('\n').match(/,/g)?.length ?? 0) ? ';' : t.includes('\t') ? '\t' : ',';
    return t.split(/\r?\n/).map((l) => l.split(sep).map((x) => x.replace(/^"|"$/g, '').trim()));
  }
  throw new Error('Suba el estado de cuenta en .xlsx o .csv. Si el banco lo entrega como .xls, ábralo en Excel y guárdelo como .xlsx.');
}

export async function subirExtracto(_p: Estado, form: FormData): Promise<Estado> {
  try {
    const s = await requerirContabilidad();
    const e = s.emisorId;
    let idCuenta = Number(form.get('id_cuenta')) || 0;
    const nombre = String(form.get('nombre_cuenta') ?? '').trim();
    if (!idCuenta) {
      if (nombre.length < 3) return { mensaje: 'Escriba el nombre de la cuenta bancaria (ej.: Banco Pichincha cta. cte. 2100…)' };
      [{ id: idCuenta }] = await sql<{ id: number }[]>`insert into cuenta_bancaria (id_emisor, nombre, formato) values (${e}, ${nombre.slice(0, 100)}, ${String(form.get('formato') ?? 'auto')}) returning id`;
    }
    const [cta] = await sql<{ id: number; mapeo: Mapeo | null }[]>`select id, mapeo from cuenta_bancaria where id = ${idCuenta} and id_emisor = ${e}`;
    if (!cta) return { mensaje: 'Cuenta no encontrada' };
    const f = form.get('archivo');
    if (!(f instanceof File) || !f.size) return { mensaje: 'Elija el archivo del estado de cuenta' };
    if (f.size > 10_000_000) return { mensaje: 'El archivo es demasiado grande' };
    const filas = await leerArchivo(f);
    // Columnas elegidas a mano (si las mandó), si no las recordadas de esta cuenta, si no se detectan solas
    const manual = form.get('col_fecha') != null && form.get('col_fecha') !== '' ? {
      fila: Number(form.get('fila_titulos')) || 0, fecha: Number(form.get('col_fecha')), detalle: Number(form.get('col_detalle')),
      ...(form.get('col_debito') !== '' && form.get('col_debito') != null ? { debito: Number(form.get('col_debito')), credito: Number(form.get('col_credito')) } : { valor: Number(form.get('col_valor')) }),
    } as Mapeo : null;
    const mapeo = manual ?? detectarColumnas(filas) ?? cta.mapeo;
    if (!mapeo) {
      const i = filas.findIndex((r) => r.filter((c) => String(c ?? '').trim()).length >= 3);
      return { mensaje: 'No se reconocieron las columnas. Indique cuál es cada una.', columnas: (filas[i] ?? []).map((c, j) => `${String.fromCharCode(65 + j)} · ${String(c ?? '').slice(0, 30)}`), filaTitulos: Math.max(0, i) };
    }
    const movs = leerMovimientos(filas, mapeo);
    if (!movs.length) return { mensaje: 'No se encontraron movimientos con fecha y valor en el archivo.' };
    const vistos = new Map<string, number>();
    let nuevos = 0;
    for (const m of movs) {
      const base = `${m.fecha}|${m.valor.toFixed(2)}|${m.referencia ?? ''}|${m.detalle.slice(0, 40)}`;
      const n = (vistos.get(base) ?? 0) + 1; vistos.set(base, n);
      const r = await sql`insert into extracto_mov (id_emisor, id_cuenta, fecha, detalle, valor, referencia, huella, id_usuario)
        values (${e}, ${idCuenta}, ${m.fecha}::date, ${m.detalle}, ${m.valor}, ${m.referencia}, ${`${base}|${n}`.slice(0, 80)}, ${s.uid})
        on conflict (id_cuenta, huella) do nothing returning id`;
      if (r.length) nuevos++;
    }
    if (manual || !cta.mapeo) await sql`update cuenta_bancaria set mapeo = ${sql.json(mapeo)} where id = ${idCuenta}`;
    revalidatePath('/conciliacion');
    const mes = movs.map((m) => m.fecha).sort().at(-1)!.slice(0, 7);
    redirect(`/conciliacion/${idCuenta}?mes=${mes}&cargados=${nuevos}&repetidos=${movs.length - nuevos}`);
  } catch (err) {
    if ((err as { digest?: string }).digest?.startsWith('NEXT_REDIRECT')) throw err;
    return { mensaje: (err as Error).message || 'No se pudo leer el archivo' };
  }
}

async function movDe(e: number, id: number) {
  const [m] = await sql<{ id: number; id_cuenta: number; fecha: string; detalle: string; valor: number; estado: string }[]>`
    select id, id_cuenta, to_char(fecha, 'YYYY-MM-DD') fecha, detalle, valor::float valor, estado from extracto_mov where id = ${id} and id_emisor = ${e}`;
  if (!m) throw new Error('Movimiento no encontrado');
  return m;
}

export async function conciliar(form: FormData) {
  const s = await requerirContabilidad();
  const m = await movDe(s.emisorId, Number(form.get('id')));
  const [origen, idO] = String(form.get('pareja') ?? '').split(':');
  if (!origen || !Number(idO)) return;
  await sql`update extracto_mov set estado = 'conciliado', origen = ${origen}, id_origen = ${Number(idO)}, id_usuario = ${s.uid} where id = ${m.id}`;
  revalidatePath(`/conciliacion/${m.id_cuenta}`);
}

export async function cambiarEstado(form: FormData) {
  const s = await requerirContabilidad();
  const m = await movDe(s.emisorId, Number(form.get('id')));
  const estado = form.get('estado') === 'ignorado' ? 'ignorado' : 'pendiente';
  await sql`update extracto_mov set estado = ${estado}, origen = null, id_origen = null, id_usuario = ${s.uid} where id = ${m.id}`;
  revalidatePath(`/conciliacion/${m.id_cuenta}`);
}

/** Salida del banco sin pareja: se registra como gasto (p. ej. comisiones) y queda conciliada */
export async function crearGastoDesdeMov(form: FormData) {
  const s = await requerirContabilidad();
  const m = await movDe(s.emisorId, Number(form.get('id')));
  if (m.valor >= 0 || m.estado === 'conciliado') return;
  const cat = Number(form.get('id_categoria'));
  const [c] = await sql`select 1 from categoria_gasto where id = ${cat} and activa and (id_emisor is null or id_emisor = ${s.emisorId})`;
  if (!c) return;
  const [g] = await sql<{ id: number }[]>`insert into gasto (id_emisor, fecha, id_categoria, detalle, valor, forma_pago, por_pagar, id_usuario)
    values (${s.emisorId}, ${m.fecha}::date, ${cat}, ${m.detalle.slice(0, 200)}, ${Math.abs(m.valor)}, 'Débito bancario', false, ${s.uid}) returning id`;
  await sql`update extracto_mov set estado = 'conciliado', origen = 'gasto', id_origen = ${g.id}, id_usuario = ${s.uid} where id = ${m.id}`;
  revalidatePath(`/conciliacion/${m.id_cuenta}`);
}

/** Entrada del banco sin pareja: se registra como cobro de una factura a crédito y queda conciliada */
export async function cobroDesdeMov(form: FormData) {
  const s = await requerirContabilidad();
  const m = await movDe(s.emisorId, Number(form.get('id')));
  if (m.valor <= 0 || m.estado === 'conciliado') return;
  const idF = Number(form.get('id_factura'));
  const { porCobrar } = await import('@/lib/contabilidad');
  const f = (await porCobrar(s.emisorId)).find((x) => x.id === idF);
  if (!f || m.valor > f.saldo + 0.004) return;
  const [c] = await sql<{ id: number }[]>`insert into cobro (id_emisor, id_factura, fecha, valor, forma, id_usuario)
    values (${s.emisorId}, ${idF}, ${m.fecha}::date, ${m.valor}, 'Transferencia', ${s.uid}) returning id`;
  await sql`update extracto_mov set estado = 'conciliado', origen = 'cobro', id_origen = ${c.id}, id_usuario = ${s.uid} where id = ${m.id}`;
  revalidatePath(`/conciliacion/${m.id_cuenta}`);
}
