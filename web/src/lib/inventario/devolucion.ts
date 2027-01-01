import 'server-only';
import { sql } from '@/lib/db';
import { moverStock } from '@/app/(app)/bodegas/_comun/stock';

/**
 * Nota de crédito autorizada marcada como devolución: los artículos vuelven a la bodega del punto de emisión.
 * Se hace una sola vez (stock_devuelto) aunque se consulte la autorización varias veces.
 */
export async function devolverStockNotaCredito(id: number) {
  await sql.begin(async (tx) => {
    const [n] = await tx<{ devolver_stock: boolean; stock_devuelto: boolean; id_bodega: number | null }[]>`
      select n.devolver_stock, n.stock_devuelto, p.id_bodega
      from nota_credito n left join puntos_emisior p on p.id = n.id_punto_emision
      where n.id = ${id} for update of n`;
    if (!n?.devolver_stock || n.stock_devuelto || !n.id_bodega) return;
    const lineas = await tx<{ id_producto: number; cantidad: number }[]>`
      select d.id_producto, sum(d.cantidad)::int cantidad from detalle_nota_credito d join producto p on p.id = d.id_producto
      where d.id_nota_credito = ${id} and p.tipo_producto = 1 group by d.id_producto`;
    for (const l of lineas) await moverStock(tx, l.id_producto, n.id_bodega, l.cantidad);
    await tx`update nota_credito set stock_devuelto = true where id = ${id}`;
  });
}
