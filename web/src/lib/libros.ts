import 'server-only';
import { sql } from './db';
import { planCuentas } from './contabilidad';

/** Cuentas de naturaleza deudora: activo (1) y costos y gastos (5); el resto es acreedora */
export const deudora = (codigo: string) => codigo[0] === '1' || codigo[0] === '5';

export type LineaAs = { codigo: string; nombre: string | null; debe: number; haber: number; detalle: string | null };
export type Asiento = { id: number; numero: number; fecha: string; tipo: string; origen: string; clase: string | null; concepto: string; total: number; lineas: LineaAs[] };

export async function diario(e: number, desde: string, hasta: string, origen: string, q: string): Promise<Asiento[]> {
  const busca = q ? `%${q.toLowerCase()}%` : null;
  const cab = await sql<Omit<Asiento, 'lineas'>[]>`
    select a.id, a.numero, to_char(a.fecha, 'DD/MM/YYYY') fecha, a.tipo, a.origen, a.clase, a.concepto,
      (select coalesce(sum(debe), 0) from asiento_linea l where l.id_asiento = a.id)::float total
    from asiento a
    where a.id_emisor = ${e} and a.fecha between ${desde}::date and ${hasta}::date
      and (${origen} = '' or a.origen = ${origen})
      and (${busca}::text is null or lower(a.concepto) like ${busca} or exists (select 1 from asiento_linea l where l.id_asiento = a.id and l.codigo like ${(q || '') + '%'}))
    order by a.fecha desc, a.numero desc limit 500`;
  if (!cab.length) return [];
  const lineas = await sql<(LineaAs & { id_asiento: number })[]>`
    select l.id_asiento, l.codigo, (select p.nombre from plan_cuenta p where p.codigo = l.codigo and (p.id_emisor is null or p.id_emisor = ${e}) order by p.id_emisor nulls last limit 1) nombre,
      l.debe::float debe, l.haber::float haber, l.detalle
    from asiento_linea l where l.id_asiento in ${sql(cab.map((a) => a.id))} order by l.id_asiento, (l.debe = 0), l.id`;
  return cab.map((a) => ({ ...a, lineas: lineas.filter((l) => l.id_asiento === a.id) }));
}

export type Movimiento = { fecha: string; numero: number; concepto: string; codigo: string; debe: number; haber: number; saldo: number };
/** Libro mayor de una cuenta (incluye sus subcuentas) */
export async function mayor(e: number, codigo: string, desde: string, hasta: string) {
  const pref = codigo + '%';
  const [ini] = await sql<{ d: number; h: number }[]>`
    select coalesce(sum(l.debe), 0)::float d, coalesce(sum(l.haber), 0)::float h
    from asiento_linea l join asiento a on a.id = l.id_asiento
    where a.id_emisor = ${e} and l.codigo like ${pref} and a.fecha < ${desde}::date`;
  const signo = deudora(codigo) ? 1 : -1;
  let saldo = signo * (ini.d - ini.h);
  const inicial = saldo;
  const filas = await sql<Omit<Movimiento, 'saldo'>[]>`
    select to_char(a.fecha, 'DD/MM/YYYY') fecha, a.numero, a.concepto, l.codigo, l.debe::float debe, l.haber::float haber
    from asiento_linea l join asiento a on a.id = l.id_asiento
    where a.id_emisor = ${e} and l.codigo like ${pref} and a.fecha between ${desde}::date and ${hasta}::date
    order by a.fecha, a.numero, l.id limit 3000`;
  const movs: Movimiento[] = filas.map((f) => { saldo += signo * (f.debe - f.haber); return { ...f, saldo: Math.round(saldo * 100) / 100 }; });
  return { inicial: Math.round(inicial * 100) / 100, movs, final: Math.round(saldo * 100) / 100 };
}

export type FilaBalance = { codigo: string; nombre: string; debe: number; haber: number; deudor: number; acreedor: number };
/** Balance de comprobación: sumas del periodo y saldos por cuenta usada */
export async function balance(e: number, desde: string, hasta: string): Promise<FilaBalance[]> {
  const filas = await sql<{ codigo: string; nombre: string | null; debe: number; haber: number }[]>`
    select l.codigo, (select p.nombre from plan_cuenta p where p.codigo = l.codigo and (p.id_emisor is null or p.id_emisor = ${e}) order by p.id_emisor nulls last limit 1) nombre,
      sum(l.debe)::float debe, sum(l.haber)::float haber
    from asiento_linea l join asiento a on a.id = l.id_asiento
    where a.id_emisor = ${e} and a.fecha between ${desde}::date and ${hasta}::date
    group by l.codigo order by l.codigo`;
  return filas.map((f) => {
    const s = Math.round((f.debe - f.haber) * 100) / 100;
    return { codigo: f.codigo, nombre: f.nombre ?? '(cuenta no está en el plan)', debe: f.debe, haber: f.haber, deudor: s > 0 ? s : 0, acreedor: s < 0 ? -s : 0 };
  });
}

export type FilaEstado = { codigo: string; nombre: string; nivel: number; valor: number };
/**
 * Estados financieros con el plan de la Superintendencia: cada cuenta suma todas las líneas cuyo código empieza con el suyo.
 * Situación financiera al «hasta» (el resultado del año se muestra en 30701/30702); resultados del 1 de enero al «hasta».
 */
export async function estados(e: number, hasta: string) {
  const anio = hasta.slice(0, 4);
  const plan = await planCuentas(e);
  const saldos = await sql<{ codigo: string; s: number; anio_actual: boolean }[]>`
    select l.codigo, sum(l.debe - l.haber)::float s, (a.fecha >= ${anio + '-01-01'}::date) anio_actual
    from asiento_linea l join asiento a on a.id = l.id_asiento
    where a.id_emisor = ${e} and a.fecha <= ${hasta}::date group by l.codigo, 3`;
  const suma = (filtro: (codigo: string, actual: boolean) => boolean, pref: string) =>
    saldos.filter((x) => x.codigo.startsWith(pref) && filtro(x.codigo, x.anio_actual)).reduce((a, x) => a + x.s, 0);
  const r = (n: number) => Math.round(n * 100) / 100;
  // Resultado del año y de años anteriores sin cerrar (deudor positivo = pérdida)
  const resAnio = r(-(suma((c, act) => act, '4') + suma((c, act) => act, '5')));
  const resAnt = r(-(suma((c, act) => !act, '4') + suma((c, act) => !act, '5')));
  const arbol = (raices: string[], filtro: (codigo: string, actual: boolean) => boolean) => {
    const filas: FilaEstado[] = [];
    for (const c of plan) {
      if (!raices.some((x) => c.codigo.startsWith(x))) continue;
      const v = suma(filtro, c.codigo);
      if (Math.abs(v) < 0.005) continue;
      filas.push({ codigo: c.codigo, nombre: c.nombre, nivel: c.codigo.length <= 1 ? 1 : c.codigo.length <= 3 ? 2 : c.codigo.length <= 5 ? 3 : 4, valor: r(deudora(c.codigo) ? v : -v) });
    }
    return filas;
  };
  const sf = arbol(['1', '2', '3'], () => true);
  // El resultado se agrega al patrimonio para que cuadre
  const patrimonioExtra = r(resAnio + resAnt);
  const total = (c: string) => sf.find((f) => f.codigo === c)?.valor ?? 0;
  const activo = total('1'), pasivo = total('2'), patrimonio = r(total('3') + patrimonioExtra);
  const ri = arbol(['4', '5'], (_c, act) => act);
  const ingresos = ri.find((f) => f.codigo === '4')?.valor ?? 0, gastos = ri.find((f) => f.codigo === '5')?.valor ?? 0;
  return { sf, ri, activo, pasivo, patrimonio, resAnio, resAnt, ingresos, gastos, cuadra: Math.abs(activo - pasivo - patrimonio) < 0.01 };
}

/** Cuentas con movimientos (para elegir en el mayor) */
export async function cuentasUsadas(e: number) {
  return sql<{ codigo: string; nombre: string }[]>`
    select distinct l.codigo, coalesce((select p.nombre from plan_cuenta p where p.codigo = l.codigo and (p.id_emisor is null or p.id_emisor = ${e}) order by p.id_emisor nulls last limit 1), '') nombre
    from asiento_linea l join asiento a on a.id = l.id_asiento where a.id_emisor = ${e} order by l.codigo`;
}
