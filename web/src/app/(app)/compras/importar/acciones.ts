'use server';
import { revalidatePath } from 'next/cache';
import { unzipSync, strFromU8 } from 'fflate';
import { requerirEmisor } from '@/lib/auth';
import { sql } from '@/lib/db';
import { moverStock } from '../../bodegas/_comun/stock';
import { leerFacturaProveedor, type FacturaProveedor } from '../_comun/xml';
import { IVA_ANTIGUOS } from '@/lib/revision';

/**
 * Importación de compras desde XML del SRI (uno, varios o un .zip).
 * leerXmls: revisa cada archivo (¿es factura?, ¿es para mi RUC?, ¿ya importada?) y sugiere con qué artículo propio va cada línea.
 * guardarCompra: guarda una compra tal como quedó editada en pantalla (todo se vuelve a validar aquí).
 */

const MAX_ARCHIVOS = 50;

export type Enlace = { idProducto: number; codigo: string; nombre: string; precio: number; ivaId: number; por: 'recordado' | 'codigo' };
export type Archivo = {
  nombre: string; estado: 'lista' | 'importada' | 'ajena' | 'error';
  mensaje?: string; factura?: FacturaProveedor; enlaces?: (Enlace | null)[];
};
export type Lectura = { archivos?: Archivo[]; mensaje?: string };

export async function leerXmls(_p: Lectura, form: FormData): Promise<Lectura> {
  const s = await requerirEmisor();
  const e = s.emisorId;
  const archivos = form.getAll('archivos').filter((f): f is File => f instanceof File && f.size > 0);
  if (!archivos.length) return { mensaje: 'Elija uno o varios archivos XML (o un .zip)' };
  // Lista de (nombre, contenido) aplanando los .zip
  const xmls: { nombre: string; texto?: string; error?: string }[] = [];
  for (const f of archivos) {
    if (f.size > 15_000_000) { xmls.push({ nombre: f.name, error: 'Archivo demasiado grande' }); continue; }
    if (/\.zip$/i.test(f.name)) {
      try {
        const zip = unzipSync(new Uint8Array(await f.arrayBuffer()), { filter: (x) => /\.xml$/i.test(x.name) && !x.name.startsWith('__MACOSX') });
        for (const [n, datos] of Object.entries(zip)) xmls.push({ nombre: n.split('/').pop() || n, texto: strFromU8(datos) });
        if (!Object.keys(zip).length) xmls.push({ nombre: f.name, error: 'El .zip no tiene archivos XML' });
      } catch {
        xmls.push({ nombre: f.name, error: 'No se pudo abrir el .zip' });
      }
    } else xmls.push({ nombre: f.name, texto: await f.text() });
  }
  if (xmls.length > MAX_ARCHIVOS) return { mensaje: `Máximo ${MAX_ARCHIVOS} facturas a la vez (hay ${xmls.length}).` };

  const [emi] = await sql<{ ruc: string }[]>`select ruc from emisor where id = ${e}`;
  const miRuc = (emi?.ruc ?? '').trim();
  const res: Archivo[] = [];
  const vistas = new Set<string>();
  for (const x of xmls) {
    if (x.error || !x.texto) { res.push({ nombre: x.nombre, estado: 'error', mensaje: x.error ?? 'Archivo vacío' }); continue; }
    let f: FacturaProveedor;
    try { f = leerFacturaProveedor(x.texto); } catch (err) { res.push({ nombre: x.nombre, estado: 'error', mensaje: (err as Error).message }); continue; }
    const comprador = f.identificacionComprador.trim();
    if (miRuc && comprador && comprador !== miRuc && comprador !== miRuc.slice(0, 10)) {
      res.push({ nombre: x.nombre, estado: 'ajena', factura: f, mensaje: `La factura es para ${f.razonSocialComprador || 'otro comprador'} (${comprador}), no para su RUC ${miRuc}` });
      continue;
    }
    if (f.claveAcceso && vistas.has(f.claveAcceso)) { res.push({ nombre: x.nombre, estado: 'importada', factura: f, mensaje: 'Repetida en los archivos elegidos' }); continue; }
    if (f.claveAcceso) {
      vistas.add(f.claveAcceso);
      const [dup] = await sql<{ id: number }[]>`select id from compra where id_emisor = ${e} and clave = ${f.claveAcceso} and estado <> 8`;
      if (dup) { res.push({ nombre: x.nombre, estado: 'importada', factura: f, mensaje: `Ya fue importada (compra N.º ${dup.id})` }); continue; }
    }
    res.push({ nombre: x.nombre, estado: 'lista', factura: f, enlaces: await sugerirEnlaces(e, f) });
  }
  return { archivos: res };
}

/** Para cada línea: el artículo propio recordado para ese código del proveedor, o el que tiene el mismo código */
async function sugerirEnlaces(e: number, f: FacturaProveedor): Promise<(Enlace | null)[]> {
  const codigos = [...new Set(f.detalles.map((d) => d.codigo))];
  if (!codigos.length) return [];
  const recordados = await sql<{ codigo_proveedor: string; id: number; codigo: string; nombre: string; precio: number; codigo_iva: number }[]>`
    select pp.codigo_proveedor, p.id, p.codigo, p.nombre, p.precio::float precio, p.codigo_iva
    from producto_proveedor pp join producto p on p.id = pp.id_producto
    where pp.id_emisor = ${e} and pp.ruc_proveedor = ${f.ruc} and pp.codigo_proveedor in ${sql(codigos)}`;
  const mismos = await sql<{ id: number; codigo: string; nombre: string; precio: number; codigo_iva: number }[]>`
    select distinct on (upper(codigo)) id, codigo, nombre, precio::float precio, codigo_iva from producto
    where id_emisor = ${e} and upper(codigo) in ${sql(codigos.map((c) => c.slice(0, 25).toUpperCase()))} order by upper(codigo), id`;
  return f.detalles.map((d) => {
    const r = recordados.find((x) => x.codigo_proveedor === d.codigo);
    if (r) return { idProducto: r.id, codigo: r.codigo, nombre: r.nombre, precio: r.precio, ivaId: r.codigo_iva, por: 'recordado' };
    const m = mismos.find((x) => x.codigo.toUpperCase() === d.codigo.slice(0, 25).toUpperCase());
    return m ? { idProducto: m.id, codigo: m.codigo, nombre: m.nombre, precio: m.precio, ivaId: m.codigo_iva, por: 'codigo' } : null;
  });
}

export type LineaCompra = {
  codigoProveedor: string; descripcion: string; cantidad: number; costo: number; descuento: number; ivaId: number;
  idProducto: number | null; codigoNuevo: string; precioVenta: number;
};
export type CompraEditada = {
  claveAcceso: string; numero: string; fecha: string; ruc: string; razonSocial: string; dirMatriz: string;
  bodega: number; actualizarExistentes: boolean; porPagar?: boolean; lineas: LineaCompra[];
  sri?: { especial: string; agente: string; rimpe: string };
};

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const r4 = (n: number) => Math.round((n + Number.EPSILON) * 10000) / 10000;

export async function guardarCompra(c: CompraEditada): Promise<{ ok?: boolean; id?: number; mensaje: string }> {
  try {
    const s = await requerirEmisor();
    const e = s.emisorId;
    if (!c.bodega) return { mensaje: 'Elija la bodega de ingreso' };
    const [okB] = await sql`select 1 from bodegas where id = ${c.bodega} and id_emisor = ${e}`;
    if (!okB) return { mensaje: 'Bodega no válida' };
    const numero = String(c.numero ?? '').trim();
    if (!numero) return { mensaje: 'Falta el número de la factura' };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(c.fecha)) return { mensaje: 'Fecha no válida' };
    if (!/^\d{10}(\d{3})?$/.test(c.ruc)) return { mensaje: 'RUC del proveedor no válido' };
    if (!String(c.razonSocial ?? '').trim()) return { mensaje: 'Falta el nombre del proveedor' };
    if (!c.lineas?.length) return { mensaje: 'La compra no tiene artículos' };
    const ivas = await sql<{ id: number; codigo: string; porcentaje: number }[]>`
      select id, codigo, porcentaje::float porcentaje from porcentaje_impuesto_producto where id_impuesto in (1, 4)`;
    const ivaDe = new Map(ivas.map((i) => [i.id, i]));
    for (const [i, l] of c.lineas.entries()) {
      const n = `Línea ${i + 1}: `;
      if (!String(l.descripcion ?? '').trim()) return { mensaje: n + 'falta la descripción' };
      if (!Number.isInteger(l.cantidad) || l.cantidad <= 0) return { mensaje: n + 'la cantidad debe ser un número entero mayor a cero' };
      if (!(l.costo >= 0) || !(l.descuento >= 0)) return { mensaje: n + 'costo o descuento no válido' };
      if (l.descuento > l.cantidad * l.costo + 0.005) return { mensaje: n + 'el descuento es mayor al subtotal' };
      if (!ivaDe.has(l.ivaId)) return { mensaje: n + 'IVA no válido' };
      if (!l.idProducto) {
        const cod = String(l.codigoNuevo ?? '').trim();
        if (!cod) return { mensaje: n + 'falta el código del artículo nuevo' };
        if (cod.length > 25) return { mensaje: n + 'el código del artículo nuevo supera 25 caracteres' };
        if (!(l.precioVenta > 0)) return { mensaje: n + 'el precio de venta debe ser mayor a cero' };
      }
    }
    const ids = [...new Set(c.lineas.filter((l) => l.idProducto).map((l) => Number(l.idProducto)))];
    if (ids.length) {
      const ok = await sql`select id from producto where id_emisor = ${e} and id in ${sql(ids)}`;
      if (ok.length !== ids.length) return { mensaje: 'Hay artículos que no pertenecen a su empresa' };
    }
    const [emi] = await sql<{ id_impuesto_iva_actual: number | null }[]>`select id_impuesto_iva_actual from emisor where id = ${e}`;
    const ivaActual = emi?.id_impuesto_iva_actual ?? 101;

    const id = await sql.begin(async (tx) => {
      const clave = String(c.claveAcceso ?? '').trim() || null;
      if (clave) {
        const [dup] = await tx`select 1 from compra where id_emisor = ${e} and clave = ${clave} and estado <> 8`;
        if (dup) throw new Error('Esta factura ya fue importada');
      }
      // Proveedor: el que ya existe con ese RUC, o se crea
      const [prov] = await tx<{ id: number }[]>`select id from clientes where id_emisor = ${e} and identificacion = ${c.ruc} order by (tipo_cliente = 4) desc, id limit 1`;
      const idProv = prov?.id ?? (await tx<{ id: number }[]>`
        insert into clientes (id_emisor, nombre_cliente, identificacion, direccion, tipo_identificacion, tipo_cliente)
        values (${e}, ${c.razonSocial.trim().toUpperCase().slice(0, 200)}, ${c.ruc}, ${c.dirMatriz?.trim().toUpperCase().slice(0, 200) || null}, ${c.ruc.length === 13 ? 1 : 2}, 4)
        returning id`)[0].id;

      const calc = c.lineas.map((l) => {
        const iva = ivaDe.get(l.ivaId)!;
        const base = r2(l.cantidad * l.costo - l.descuento);
        return { l, iva, base, valor: r2(base * iva.porcentaje / 100) };
      });
      const sub = r2(calc.reduce((a, x) => a + x.base, 0));
      const desc = r2(calc.reduce((a, x) => a + x.l.descuento, 0));
      const totalIva = r2(calc.reduce((a, x) => a + x.valor, 0));
      const [cp] = await tx<{ id: number }[]>`
        insert into compra (id_emisor, fecha, numero, clave, id_cliente, total_sin_impuestos, total_descuento, total, estado, id_bodega, total_iva, por_pagar)
        values (${e}, ${c.fecha}::timestamp, ${numero.slice(0, 20)}, ${clave}, ${idProv}, ${sub}, ${desc}, ${r2(sub + totalIva)}, 1, ${c.bodega}, ${totalIva}, ${!!c.porPagar})
        returning id`;
      const grupos = new Map<string, { base: number; valor: number }>();
      for (const x of calc) { const g = grupos.get(x.iva.codigo) ?? { base: 0, valor: 0 }; g.base += x.base; g.valor += x.valor; grupos.set(x.iva.codigo, g); }
      for (const [cod, g] of grupos) {
        await tx`insert into impuestos_compra (id_compra, codigo, codigo_porcentaje, base_imponible, valor) values (${cp.id}, '2', ${cod}, ${r2(g.base)}, ${r2(g.valor)})`;
      }
      for (const x of calc) {
        const l = x.l;
        let idProd = l.idProducto ? Number(l.idProducto) : 0;
        if (!idProd) {
          // Artículo nuevo; si alguien ya tiene ese código, se usa ese
          const cod = l.codigoNuevo.trim();
          const [ya] = await tx<{ id: number }[]>`select id from producto where id_emisor = ${e} and upper(codigo) = upper(${cod}) order by id limit 1`;
          if (ya) idProd = ya.id;
          else {
            const ivaProd = IVA_ANTIGUOS.includes(l.ivaId) ? ivaActual : l.ivaId;
            const [n] = await tx<{ id: number }[]>`
              insert into producto (codigo, codigo_auxiliar, tipo_producto, nombre, precio, codigo_iva, codigo_ice, codigo_irbpnr, id_emisor, costo_producto, cantidad_producto)
              values (${cod}, ${l.codigoProveedor.slice(0, 25) || null}, 1, ${l.descripcion.trim().toUpperCase().slice(0, 300)}, ${r4(l.precioVenta)},
                ${ivaProd}, 99, 100, ${e}, ${r4(l.costo)}, 0)
              returning id`;
            idProd = n.id;
          }
        } else if (c.actualizarExistentes) {
          await tx`update producto set costo_producto = ${r4(l.costo)}, precio = ${r4(l.precioVenta)},
            fecha_modificacion = now() at time zone 'America/Guayaquil' where id = ${idProd}`;
        } else {
          await tx`update producto set costo_producto = ${r4(l.costo)}, fecha_modificacion = now() at time zone 'America/Guayaquil' where id = ${idProd}`;
        }
        const [det] = await tx<{ id: number }[]>`
          insert into detalle_compra (id_compra, codigo, descripcion, cantidad, precio, descuento, precio_sin_impuestos, id_producto)
          values (${cp.id}, ${l.codigoProveedor.slice(0, 50)}, ${l.descripcion.trim().slice(0, 200)}, ${l.cantidad}, ${r4(l.costo)}, ${r2(l.descuento)}, ${x.base}, ${idProd})
          returning id`;
        await tx`insert into impuesto_detalle_compra (id_detalle, codigo, codigo_porcentaje, tarifa, base_imponible, valor)
          values (${det.id}, '2', ${x.iva.codigo}, ${x.iva.porcentaje}, ${x.base}, ${x.valor})`;
        // Recordar: este código del proveedor es este artículo mío
        if (l.codigoProveedor) {
          await tx`insert into producto_proveedor (id_emisor, ruc_proveedor, codigo_proveedor, id_producto)
            values (${e}, ${c.ruc}, ${l.codigoProveedor.slice(0, 300)}, ${idProd})
            on conflict (id_emisor, ruc_proveedor, codigo_proveedor) do update set id_producto = excluded.id_producto, fecha = now()`;
        }
        await moverStock(tx, idProd, c.bodega, l.cantidad);
      }
      return cp.id;
    });
    if (c.sri) {
      const { guardarDesdeXml } = await import('@/lib/calificacion');
      await guardarDesdeXml(c.ruc, c.razonSocial, c.sri, `XML de la compra ${numero}`).catch(() => undefined);
    }
    revalidatePath('/compras');
    return { ok: true, id, mensaje: 'Compra guardada e ingresada al inventario' };
  } catch (err) {
    return { mensaje: (err as Error).message || 'No se pudo guardar la compra' };
  }
}
