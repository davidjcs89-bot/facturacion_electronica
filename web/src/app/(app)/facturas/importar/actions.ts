'use server';
import { revalidatePath } from 'next/cache';
import readXlsxFile from 'read-excel-file/node';
import { requerirEmisor } from '@/lib/auth';
import { sql } from '@/lib/db';
import { calcularLinea } from '@/lib/comprobantes/calculos';
import { recalcularFactura } from '@/lib/comprobantes/factura';
import { ESTADO, ID_CONSUMIDOR_FINAL, MONTO_MAXIMO_CONSUMIDOR_FINAL } from '@/lib/constantes';
import { IVA_VIGENTE } from '@/lib/revision';
import { descontarArticulo } from '@/app/(app)/bodegas/_comun/stock';

/** Una fila del Excel ya revisada. idProducto: el artículo que ya existe con ese código (o null) */
export type FilaExcel = { fila: number; codigo: string; descripcion: string; cantidad: number; precio: number; idProducto: number | null; error?: string };
export type Lectura = { filas?: FilaExcel[]; mensaje?: string };

const MAX_FILAS = 300;
const NO_APLICA_ICE = 99;
const NO_APLICA_IRBPNR = 100;
const norm = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const num = (v: unknown) => (typeof v === 'number' ? v : Number(String(v ?? '').replace(/\$/g, '').replace(/\s/g, '').replace(',', '.')));

/** Lee el Excel (Codigo · Descripcion · Cantidad · Precio + IVA) y dice qué artículos ya existen */
export async function leerExcelArticulos(_p: Lectura, form: FormData): Promise<Lectura> {
  const s = await requerirEmisor();
  const archivo = form.get('archivo');
  if (!(archivo instanceof File) || !archivo.size) return { mensaje: 'Elija el archivo de Excel' };
  if (archivo.size > 2_000_000) return { mensaje: 'El archivo es muy grande (máximo 2 MB)' };
  if (!/\.xlsx$/i.test(archivo.name)) return { mensaje: 'El archivo debe ser Excel .xlsx' };
  let datos: unknown[][];
  try {
    const hojas = await readXlsxFile(Buffer.from(await archivo.arrayBuffer()));
    datos = (hojas[0]?.data ?? []) as unknown[][];
  } catch {
    return { mensaje: 'No se pudo leer el archivo. Ábralo en Excel y guárdelo otra vez como .xlsx' };
  }
  // Encabezado: la primera fila que tenga «Codigo»
  const iCab = datos.findIndex((r) => r.some((c) => /^(codigo|estilo)$/.test(norm(c))));
  if (iCab < 0) return { mensaje: 'No se encontró la fila de títulos (Codigo · Descripcion · Cantidad · Precio + IVA)' };
  const cab = datos[iCab].map(norm);
  const col = (...nombres: RegExp[]) => cab.findIndex((c) => nombres.some((n) => n.test(c)));
  const cCod = col(/^(codigo|estilo)$/), cDes = col(/^descripcion$/), cCant = col(/^cantidad$/), cPre = col(/^precio/);
  if ([cCod, cDes, cCant, cPre].some((x) => x < 0)) return { mensaje: 'Faltan columnas: deben ser Codigo, Descripcion, Cantidad y Precio + IVA' };

  const filas: FilaExcel[] = [];
  datos.slice(iCab + 1).forEach((r, i) => {
    const codigo = String(r[cCod] ?? '').trim().toUpperCase();
    const descripcion = String(r[cDes] ?? '').trim().toUpperCase().replace(/\s+/g, ' ');
    if (!codigo && !descripcion && (r[cCant] == null || r[cCant] === '')) return; // fila vacía
    const cantidad = num(r[cCant]);
    const precio = num(r[cPre]);
    let error: string | undefined;
    if (!codigo) error = 'Falta el código';
    else if (codigo.length > 25) error = 'Código de más de 25 caracteres';
    else if (!descripcion) error = 'Falta la descripción';
    else if (descripcion.length > 300) error = 'Descripción de más de 300 caracteres';
    else if (!Number.isInteger(cantidad) || cantidad <= 0) error = 'La cantidad debe ser un número entero mayor a cero';
    else if (!Number.isFinite(precio) || precio <= 0) error = 'El precio debe ser mayor a cero';
    filas.push({ fila: iCab + i + 2, codigo, descripcion, cantidad, precio: Math.round(precio * 100) / 100, idProducto: null, error });
  });
  if (!filas.length) return { mensaje: 'El Excel no tiene artículos debajo de los títulos' };
  if (filas.length > MAX_FILAS) return { mensaje: `Máximo ${MAX_FILAS} filas por archivo` };
  const { enModoDemo, MAX_FILAS_EXCEL_DEMO } = await import('@/lib/demo');
  if (filas.length > MAX_FILAS_EXCEL_DEMO && (await enModoDemo(s.emisorId))) {
    return { mensaje: `Modo demostración: puede importar hasta ${MAX_FILAS_EXCEL_DEMO} filas. Cargue su firma electrónica para importar sin límites.` };
  }

  const codigos = [...new Set(filas.filter((f) => f.codigo).map((f) => f.codigo))];
  const existentes = codigos.length
    ? await sql<{ id: number; codigo: string }[]>`
        select distinct on (upper(codigo)) id, upper(codigo) codigo from producto
        where id_emisor = ${s.emisorId} and upper(codigo) in ${sql(codigos)} order by upper(codigo), id`
    : [];
  const mapa = new Map(existentes.map((p) => [p.codigo, p.id]));
  for (const f of filas) f.idProducto = mapa.get(f.codigo) ?? null;
  return { filas };
}

/** Agrega las filas del Excel a la factura borrador. modo: crear los artículos nuevos o usar el genérico REFERENCIA */
export async function importarArticulos(idFactura: number, filasEnviadas: FilaExcel[], modo: 'crear' | 'generico'): Promise<{ ok?: boolean; mensaje: string }> {
  try {
    const s = await requerirEmisor();
    const [f] = await sql<{ estado: number; id_punto_emison: number }[]>`
      select estado, id_punto_emison from factura where id = ${idFactura} and id_emisor = ${s.emisorId}`;
    if (!f) return { mensaje: 'Factura no encontrada' };
    if (f.estado !== ESTADO.PENDIENTE && f.estado !== ESTADO.PAGADO) return { mensaje: 'La factura ya fue finalizada y no se puede modificar' };
    // Se vuelve a validar lo que llega del navegador
    const filas = (filasEnviadas ?? []).filter((x) =>
      !x.error && x.codigo && x.codigo.length <= 25 && x.descripcion && x.descripcion.length <= 300 &&
      Number.isInteger(x.cantidad) && x.cantidad > 0 && Number.isFinite(x.precio) && x.precio > 0).slice(0, MAX_FILAS);
    if (!filas.length) return { mensaje: 'No hay filas válidas para agregar' };

    const n = await sql.begin(async (tx) => {
      // Artículos que ya existen (se vuelven a buscar por código, no se confía en el id que llega)
      const codigos = [...new Set(filas.map((x) => x.codigo.toUpperCase()))];
      const ya = await tx<{ id: number; codigo: string }[]>`
        select distinct on (upper(codigo)) id, upper(codigo) codigo from producto
        where id_emisor = ${s.emisorId} and upper(codigo) in ${tx(codigos)} order by upper(codigo), id`;
      const mapa = new Map(ya.map((p) => [p.codigo, p.id]));

      let generico: number | null = null;
      if (modo === 'generico' && filas.some((x) => !mapa.has(x.codigo.toUpperCase()))) {
        const [g] = await tx<{ id: number }[]>`
          select id from producto where id_emisor = ${s.emisorId} and upper(trim(nombre)) = 'REFERENCIA' order by id limit 1`;
        generico = g?.id ?? (await tx<{ id: number }[]>`
          insert into producto ${tx({ id_emisor: s.emisorId, codigo: 'REFERENCIA', nombre: 'REFERENCIA', tipo_producto: 1, precio: 1,
            codigo_iva: IVA_VIGENTE, codigo_ice: NO_APLICA_ICE, codigo_irbpnr: NO_APLICA_IRBPNR, costo_producto: 0 })} returning id`)[0].id;
      }

      for (const x of filas) {
        const cod = x.codigo.toUpperCase();
        let idProd = mapa.get(cod) ?? null;
        let adicional: string | null = null;
        let codigoLinea: string | null = null;
        if (!idProd && modo === 'crear') {
          const [p] = await tx<{ id: number }[]>`
            insert into producto ${tx({ id_emisor: s.emisorId, codigo: x.codigo, nombre: x.descripcion, tipo_producto: 1,
              precio: Math.round((x.precio / 1.15) * 10000) / 10000, codigo_iva: IVA_VIGENTE, codigo_ice: NO_APLICA_ICE,
              codigo_irbpnr: NO_APLICA_IRBPNR, costo_producto: 0 })} returning id`;
          idProd = p.id;
          mapa.set(cod, p.id);
        } else if (!idProd) {
          idProd = generico!;
          adicional = x.descripcion; // en la factura sale la descripción del Excel
          codigoLinea = x.codigo; // y el estilo como código
        }
        const [imp] = await tx<{ iva: number; ice: number; irbpnr: number }[]>`
          select iva.porcentaje iva, ice.porcentaje ice, irb.porcentaje irbpnr from producto p
          join porcentaje_impuesto_producto iva on iva.id = p.codigo_iva
          join porcentaje_impuesto_producto ice on ice.id = p.codigo_ice
          join porcentaje_impuesto_producto irb on irb.id = p.codigo_irbpnr
          where p.id = ${idProd}`;
        const l = calcularLinea(x.precio, x.cantidad, 0, { ivaPct: Number(imp.iva), icePct: Number(imp.ice), irbpnrPct: Number(imp.irbpnr) }, true);
        await tx`insert into detalle_factura ${tx({ id_factura: idFactura, id_producto: idProd, ...l, adicional, codigo_linea: codigoLinea })}`;
        const [pb] = await tx<{ id_bodega: number | null }[]>`select id_bodega from puntos_emisior where id = ${f.id_punto_emison}`;
        await descontarArticulo(tx, idProd, pb?.id_bodega, x.cantidad);
      }
      return filas.length;
    });
    await recalcularFactura(idFactura);
    revalidatePath(`/facturas/${idFactura}/editar`);
    const [t] = await sql<{ total: number; id_cliente: number }[]>`select total, id_cliente from factura where id = ${idFactura}`;
    const aviso = t.id_cliente === ID_CONSUMIDOR_FINAL && Number(t.total) >= MONTO_MAXIMO_CONSUMIDOR_FINAL
      ? ` Atención: el total llega a $${MONTO_MAXIMO_CONSUMIDOR_FINAL} o más; cambie el cliente antes de emitir.` : '';
    return { ok: true, mensaje: `Se agregaron ${n} artículo(s) desde el Excel.${aviso}` };
  } catch (e) {
    return { mensaje: (e as Error).message };
  }
}
