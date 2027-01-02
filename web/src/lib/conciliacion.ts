import 'server-only';
import { sql } from './db';

export type MovLeido = { fecha: string; detalle: string; valor: number; referencia: string | null };
export type Mapeo = { fila: number; fecha: number; detalle: number; valor?: number; debito?: number; credito?: number; referencia?: number };

const norm = (v: unknown) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** Fecha de una celda: Date de Excel, dd/mm/aaaa, dd-mm-aaaa o aaaa-mm-dd */
export function leerFecha(v: unknown): string | null {
  if (v instanceof Date && !isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  const s = String(v ?? '').trim();
  let m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(s);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/.exec(s);
  if (m) { const a = m[3].length === 2 ? `20${m[3]}` : m[3]; return `${a}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
  if (typeof v === 'number' && v > 30000 && v < 80000) return new Date(Date.UTC(1899, 11, 30) + v * 86400000).toISOString().slice(0, 10);
  return null;
}

/** Valor de una celda: 1.234,56 · 1,234.56 · (123,45) · -123.45 · $ 12 */
export function leerValor(v: unknown): number | null {
  if (typeof v === 'number') return isFinite(v) ? v : null;
  let s = String(v ?? '').trim().replace(/[$\s]/g, '');
  if (!s) return null;
  const neg = /^\(.*\)$/.test(s) || s.startsWith('-') || /-$/.test(s);
  s = s.replace(/[()\-+]/g, '');
  if (s.includes(',') && s.includes('.')) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (s.includes(',')) s = /,\d{1,2}$/.test(s) ? s.replace(',', '.') : s.replace(/,/g, '');
  const n = Number(s);
  return isFinite(n) ? (neg ? -n : n) : null;
}

/** Busca la fila de títulos y las columnas (fecha, detalle, valor o débito/crédito) en cualquier formato de banco */
export function detectarColumnas(filas: unknown[][]): Mapeo | null {
  for (let i = 0; i < Math.min(filas.length, 40); i++) {
    const c = filas[i].map(norm);
    const fecha = c.findIndex((x) => /^fecha/.test(x));
    if (fecha < 0) continue;
    const idx = (re: RegExp) => c.findIndex((x, j) => j !== fecha && re.test(x));
    const detalle = idx(/concepto|descripcion|detalle|transaccion|movimiento|glosa|referencia adicional/);
    const debito = idx(/debito|retiro|cargo|egreso/), credito = idx(/credito|deposito|abono|ingreso/);
    const valor = idx(/^(valor|monto|importe)/);
    const referencia = idx(/documento|referencia|comprobante|n(ro|um|o)\.?\s*(de )?doc/);
    if (detalle < 0 || (valor < 0 && (debito < 0 || credito < 0))) continue;
    return { fila: i, fecha, detalle, ...(debito >= 0 && credito >= 0 ? { debito, credito } : { valor }), ...(referencia >= 0 && referencia !== detalle ? { referencia } : {}) };
  }
  return null;
}

export function leerMovimientos(filas: unknown[][], m: Mapeo): MovLeido[] {
  const out: MovLeido[] = [];
  for (const f of filas.slice(m.fila + 1)) {
    const fecha = leerFecha(f[m.fecha]);
    if (!fecha) continue;
    let valor: number | null;
    if (m.debito != null && m.credito != null) {
      const d = leerValor(f[m.debito]) ?? 0, c = leerValor(f[m.credito]) ?? 0;
      valor = Math.abs(c) - Math.abs(d);
    } else {
      valor = leerValor(f[m.valor ?? -1]);
      // Algunos bancos ponen el tipo (D/C) en otra columna
      const tipo = f.map(norm).find((x) => x === 'd' || x === 'c' || x === 'debito' || x === 'credito');
      if (valor != null && valor > 0 && tipo && tipo.startsWith('d')) valor = -valor;
    }
    if (valor == null || Math.abs(valor) < 0.005) continue;
    out.push({ fecha, detalle: String(f[m.detalle] ?? '').trim().slice(0, 300) || '(sin detalle)', valor: Math.round(valor * 100) / 100,
      referencia: m.referencia != null ? String(f[m.referencia] ?? '').trim().slice(0, 60) || null : null });
  }
  return out;
}

export type Candidato = { origen: string; id: number; fecha: string; valor: number; texto: string };

/** Movimientos de la app que pasan por el banco y todavía no están conciliados (entradas positivas, salidas negativas) */
export async function candidatos(e: number, desde: string, hasta: string): Promise<Candidato[]> {
  const rows = await sql<Candidato[]>`
    with usados as (select origen, id_origen from extracto_mov where id_emisor = ${e} and estado = 'conciliado')
    select 'cobro' origen, x.id, to_char(x.fecha, 'YYYY-MM-DD') fecha, x.valor::float valor, 'Cobro factura ' || f.numero || ' · ' || coalesce(c.nombre_cliente, '') texto
      from cobro x join factura f on f.id = x.id_factura left join clientes c on c.id = f.id_cliente
      where x.id_emisor = ${e} and x.forma <> 'Efectivo' and x.fecha between ${desde}::date and ${hasta}::date
    union all
    select 'factura', f.id, to_char(f.fecha_emision, 'YYYY-MM-DD'),
        ((select coalesce(sum(d.valor), 0) from detalle_pago_factura d join formas_de_pago fp on fp.id = d.id_form_pago where d.id_factura = f.id and coalesce(d.plazo, 0) = 0 and fp.codigo <> '01')
         - (select coalesce(sum(renta + iva), 0) from retencion_recibida r where r.id_factura = f.id and not r.anulada))::float,
        'Factura ' || f.numero || ' · ' || coalesce(c.nombre_cliente, '')
      from factura f left join clientes c on c.id = f.id_cliente
      where f.id_emisor = ${e} and f.estado = 6 and f.fecha_emision >= ${desde}::date and f.fecha_emision < ${hasta}::date + 1
    union all
    select 'pago', x.id, to_char(x.fecha, 'YYYY-MM-DD'), -x.valor::float, 'Pago ' || coalesce('compra ' || k.numero, 'gasto ' || g.detalle)
      from pago x left join compra k on k.id = x.id_compra left join gasto g on g.id = x.id_gasto
      where x.id_emisor = ${e} and x.forma <> 'Efectivo' and x.fecha between ${desde}::date and ${hasta}::date
    union all
    select 'compra', k.id, to_char(k.fecha, 'YYYY-MM-DD'), -k.total::float, 'Compra ' || k.numero || ' · ' || coalesce(p.nombre_cliente, '')
      from compra k left join clientes p on p.id = k.id_cliente
      where k.id_emisor = ${e} and k.estado <> 8 and not k.por_pagar and k.fecha between ${desde}::date and ${hasta}::date
    union all
    select 'gasto', g.id, to_char(g.fecha, 'YYYY-MM-DD'), -g.valor::float, 'Gasto · ' || k.nombre || ': ' || g.detalle
      from gasto g join categoria_gasto k on k.id = g.id_categoria
      where g.id_emisor = ${e} and not g.anulado and not g.por_pagar and g.forma_pago <> 'Efectivo' and g.fecha between ${desde}::date and ${hasta}::date`;
  const usados = new Set((await sql<{ origen: string; id_origen: number }[]>`select origen, id_origen from extracto_mov where id_emisor = ${e} and estado = 'conciliado'`).map((u) => `${u.origen}:${u.id_origen}`));
  return rows.filter((r) => Math.abs(r.valor) >= 0.005 && !usados.has(`${r.origen}:${r.id}`));
}

const dias = (a: string, b: string) => Math.abs((Date.parse(a) - Date.parse(b)) / 86400000);

/** Sugiere una pareja por movimiento: mismo valor y fecha cercana (hasta 7 días); cada candidato se usa una sola vez */
export function sugerir(movs: { id: number; fecha: string; valor: number }[], cands: Candidato[]) {
  const libres = [...cands];
  const res = new Map<number, Candidato>();
  for (const m of [...movs].sort((a, b) => a.fecha.localeCompare(b.fecha))) {
    let mejor = -1, dist = 99;
    libres.forEach((c, i) => { if (Math.abs(c.valor - m.valor) < 0.01) { const d = dias(c.fecha, m.fecha); if (d <= 7 && d < dist) { dist = d; mejor = i; } } });
    if (mejor >= 0) { res.set(m.id, libres[mejor]); libres.splice(mejor, 1); }
  }
  return res;
}
