'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requerirEmisor } from '@/lib/auth';
import { sql } from '@/lib/db';
import { entero, texto } from '@/lib/params';
import { moverStock } from '../bodegas/_comun/stock';

export type EstadoForm = { ok?: boolean; mensaje?: string };

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const r4 = (n: number) => Math.round((n + Number.EPSILON) * 10000) / 10000;

/** Compra manual: lineas JSON [{id_producto, cantidad, costo}] con costo unitario sin IVA */
export async function guardarCompraManual(_p: EstadoForm, form: FormData): Promise<EstadoForm> {
  const s = await requerirEmisor();
  const prov = entero(form.get('id_cliente'));
  const bodega = entero(form.get('id_bodega'));
  const numero = texto(form.get('numero'));
  const fecha = texto(form.get('fecha'));
  let lineas: { id_producto: number; cantidad: number; costo: number }[] = [];
  try { lineas = JSON.parse(String(form.get('lineas') ?? '[]')); } catch { return { mensaje: 'Detalle no válido' }; }
  if (!prov) return { mensaje: 'Elija el proveedor' };
  if (!bodega) return { mensaje: 'Elija la bodega' };
  if (!numero) return { mensaje: 'Ingrese el número de la factura del proveedor' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return { mensaje: 'Fecha no válida' };
  if (!lineas.length) return { mensaje: 'Agregue productos' };
  if (lineas.some((l) => !Number.isInteger(l.cantidad) || l.cantidad <= 0 || !(l.costo >= 0))) return { mensaje: 'Cantidades o costos no válidos' };
  const [okP] = await sql`select 1 from clientes where id = ${prov} and id_emisor = ${s.emisorId}`;
  const [okB] = await sql`select 1 from bodegas where id = ${bodega} and id_emisor = ${s.emisorId}`;
  if (!okP || !okB) return { mensaje: 'Proveedor o bodega no válidos' };
  const ids = [...new Set(lineas.map((l) => Number(l.id_producto)))];
  const prods = await sql<{ id: number; codigo: string; nombre: string; iva_codigo: string; iva_pct: number }[]>`
    select p.id, p.codigo, p.nombre, iva.codigo iva_codigo, iva.porcentaje iva_pct
    from producto p join porcentaje_impuesto_producto iva on iva.id = p.codigo_iva
    where p.id_emisor = ${s.emisorId} and p.id = any(${ids})`;
  if (prods.length !== ids.length) return { mensaje: 'Hay productos que no pertenecen al emisor' };
  let id = 0;
  try {
    id = await sql.begin(async (tx) => {
      const grupos = new Map<string, { base: number; valor: number }>();
      let sub = 0;
      let iva = 0;
      const calc = lineas.map((l) => {
        const p = prods.find((x) => x.id === Number(l.id_producto))!;
        const base = r2(l.cantidad * l.costo);
        const v = r2(base * Number(p.iva_pct) / 100);
        sub += base;
        iva += v;
        const g = grupos.get(p.iva_codigo) ?? { base: 0, valor: 0 };
        g.base += base;
        g.valor += v;
        grupos.set(p.iva_codigo, g);
        return { l, p, base, v };
      });
      const [c] = await tx<{ id: number }[]>`
        insert into compra (id_emisor, fecha, numero, clave, id_cliente, total_sin_impuestos, total_descuento, total, estado, id_bodega, total_iva, por_pagar)
        values (${s.emisorId}, ${fecha}::timestamp, ${numero.slice(0, 20)}, ${texto(form.get('clave')) || null}, ${prov}, ${r2(sub)}, 0, ${r2(sub + iva)}, 1, ${bodega}, ${r2(iva)}, ${form.get('por_pagar') === 'on'})
        returning id`;
      for (const [cod, g] of grupos) {
        await tx`insert into impuestos_compra (id_compra, codigo, codigo_porcentaje, base_imponible, valor) values (${c.id}, '2', ${cod}, ${r2(g.base)}, ${r2(g.valor)})`;
      }
      for (const { l, p, base, v } of calc) {
        const [det] = await tx<{ id: number }[]>`
          insert into detalle_compra (id_compra, codigo, descripcion, cantidad, precio, descuento, precio_sin_impuestos, id_producto)
          values (${c.id}, ${p.codigo.slice(0, 50)}, ${p.nombre.slice(0, 200)}, ${l.cantidad}, ${r4(l.costo)}, 0, ${base}, ${p.id}) returning id`;
        await tx`insert into impuesto_detalle_compra (id_detalle, codigo, codigo_porcentaje, tarifa, base_imponible, valor)
          values (${det.id}, '2', ${p.iva_codigo}, ${p.iva_pct}, ${base}, ${v})`;
        await tx`update producto set costo_producto = ${r4(l.costo)}, fecha_modificacion = now() at time zone 'America/Guayaquil' where id = ${p.id}`;
        await moverStock(tx, p.id, bodega, l.cantidad);
      }
      return c.id;
    });
  } catch (e) {
    return { mensaje: (e as Error).message };
  }
  revalidatePath('/compras');
  redirect(`/compras/${id}`);
}

/** Anula la compra y descuenta del stock lo que habia ingresado */
export async function anularCompra(_p: EstadoForm, form: FormData): Promise<EstadoForm> {
  try {
    const s = await requerirEmisor();
    const id = Number(form.get('id'));
    await sql.begin(async (tx) => {
      const [c] = await tx<{ estado: number; id_bodega: number }[]>`select estado, id_bodega from compra where id = ${id} and id_emisor = ${s.emisorId} for update`;
      if (!c) throw new Error('Compra no encontrada');
      if (c.estado === 8) throw new Error('La compra ya está anulada');
      const det = await tx<{ codigo: string; cantidad: number; id_producto: number | null }[]>`select codigo, cantidad, id_producto from detalle_compra where id_compra = ${id}`;
      for (const d of det) {
        // Las compras nuevas guardan el artículo; las antiguas se buscan por código
        const [p] = d.id_producto
          ? await tx<{ id: number }[]>`select id from producto where id = ${d.id_producto} and id_emisor = ${s.emisorId}`
          : await tx<{ id: number }[]>`select id from producto where id_emisor = ${s.emisorId} and upper(codigo) = upper(${d.codigo.slice(0, 25)}) order by id limit 1`;
        if (p) await moverStock(tx, p.id, c.id_bodega, -d.cantidad);
      }
      await tx`update compra set estado = 8 where id = ${id}`;
    });
    revalidatePath(`/compras/${id}`);
    revalidatePath('/compras');
    return { ok: true, mensaje: 'Compra anulada y stock revertido' };
  } catch (e) {
    return { mensaje: (e as Error).message };
  }
}
