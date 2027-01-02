'use server';
import { revalidatePath } from 'next/cache';
import readXlsxFile from 'read-excel-file/node';
import { requerirAdminSistema } from '@/lib/auth';
import { sql } from '@/lib/db';

export type Lectura = { ok?: boolean; mensaje?: string; tipo?: string; total?: number; nuevos?: number; salen?: number; ejemplo?: string[] };
const TIPOS: Record<string, { col: 'gran_contribuyente' | 'contribuyente_especial' | 'agente_retencion'; fuente: 'fuente_gc' | 'fuente_ce' | 'fuente_ar'; texto: string }> = {
  gc: { col: 'gran_contribuyente', fuente: 'fuente_gc', texto: 'Grandes contribuyentes' },
  ce: { col: 'contribuyente_especial', fuente: 'fuente_ce', texto: 'Contribuyentes especiales' },
  ar: { col: 'agente_retencion', fuente: 'fuente_ar', texto: 'Agentes de retención' },
};

/** Lee RUC (13 dígitos) y razón social de cada fila de todas las hojas del Excel o CSV del SRI */
async function leer(archivo: File): Promise<Map<string, string>> {
  const filas: unknown[][] = [];
  if (/\.(csv|txt)$/i.test(archivo.name)) {
    for (const l of (await archivo.text()).split(/\r?\n/)) filas.push(l.split(/[;,\t|]/).map((x) => x.replace(/^"|"$/g, '').trim()));
  } else if (/\.xlsx$/i.test(archivo.name)) {
    const hojas = await readXlsxFile(Buffer.from(await archivo.arrayBuffer()));
    for (const h of hojas) filas.push(...((h.data ?? []) as unknown[][]));
  } else throw new Error('Suba el archivo en formato .xlsx o .csv. Si el SRI lo entrega como .xls, ábralo en Excel y guárdelo como .xlsx.');
  const m = new Map<string, string>();
  for (const f of filas) {
    const celdas = f.map((c) => (c == null ? '' : String(c).trim()));
    const i = celdas.findIndex((c) => /^\d{13}$/.test(c.replace(/\D/g, '')) && c.replace(/\D/g, '').length === 13 && c.replace(/[\d\s.-]/g, '') === '');
    if (i < 0) continue;
    const ruc = celdas[i].replace(/\D/g, '');
    const nombre = celdas.slice(i + 1).find((c) => /[A-Za-zÁÉÍÓÚÑ]/.test(c)) ?? celdas.slice(0, i).reverse().find((c) => /[A-Za-zÁÉÍÓÚÑ]/.test(c)) ?? '';
    m.set(ruc, nombre.toUpperCase().slice(0, 300));
  }
  return m;
}

export async function cargarCatastro(_p: Lectura, form: FormData): Promise<Lectura> {
  const s = await requerirAdminSistema();
  const tipo = String(form.get('tipo') ?? '');
  const t = TIPOS[tipo];
  if (!t) return { mensaje: 'Elija qué catastro está subiendo' };
  const archivo = form.get('archivo');
  if (!(archivo instanceof File) || !archivo.size) return { mensaje: 'Elija el archivo del SRI' };
  if (archivo.size > 20_000_000) return { mensaje: 'El archivo es demasiado grande' };
  let lista: Map<string, string>;
  try { lista = await leer(archivo); } catch (e) { return { mensaje: (e as Error).message || 'No se pudo leer el archivo' }; }
  if (lista.size < 10) return { mensaje: `Solo se encontraron ${lista.size} RUC en el archivo. Revise que sea el catastro del SRI.` };
  const rucs = [...lista.keys()];
  const actuales = await sql<{ ruc: string }[]>`select ruc from sri_contribuyente where ${sql(t.col)}`;
  const antes = new Set(actuales.map((x) => x.ruc));
  const nuevos = rucs.filter((r) => !antes.has(r)).length;
  const salen = [...antes].filter((r) => !lista.has(r)).length;
  const base = { tipo: t.texto, total: rucs.length, nuevos, salen, ejemplo: rucs.slice(0, 3).map((r) => `${r} ${lista.get(r)}`) };
  if (form.get('confirmar') !== '1') return { ...base, mensaje: 'Revise los números y confirme la carga.' };
  const fuente = `Catastro SRI cargado el ${new Date().toLocaleDateString('es-EC', { timeZone: 'America/Guayaquil' })}`;
  await sql.begin(async (tx) => {
    await tx`update sri_contribuyente set ${tx(t.col)} = false, ${tx(t.fuente)} = null, actualizado = now()
      where ${tx(t.col)} and ruc <> all(${rucs}::text[])`;
    await tx`insert into sri_contribuyente (ruc, razon_social, ${tx(t.col)}, ${tx(t.fuente)})
      select r, n, true, ${fuente} from unnest(${rucs}::text[], ${rucs.map((r) => lista.get(r) ?? '')}::text[]) as v(r, n)
      on conflict (ruc) do update set ${tx(t.col)} = true, ${tx(t.fuente)} = excluded.${tx(t.fuente)},
        razon_social = coalesce(nullif(excluded.razon_social, ''), sri_contribuyente.razon_social), actualizado = now()`;
    await tx`insert into catastro_carga (tipo, archivo, total, nuevos, salen, id_usuario) values (${tipo}, ${archivo.name.slice(0, 200)}, ${rucs.length}, ${nuevos}, ${salen}, ${s.uid})`;
  });
  revalidatePath('/admin/catastros');
  return { ...base, ok: true, mensaje: `Catastro cargado: ${rucs.length} RUC (${nuevos} nuevos, ${salen} salen).` };
}
