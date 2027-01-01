'use server';
import { revalidatePath } from 'next/cache';
import { requerirEmisor } from '@/lib/auth';
import { sql } from '@/lib/db';
import { registrarLog } from '@/lib/correo';

export type Resultado = { ok?: boolean; mensaje?: string };

/** Pone en 0 el stock negativo de los artículos del emisor (todos o uno) */
export async function ajustarNegativos(_p: Resultado, form: FormData): Promise<Resultado> {
  const s = await requerirEmisor();
  const uno = Number(form.get('id')) || 0;
  const r = await sql<{ id: number; stock: number }[]>`
    update productos_x_bodega x set stock = 0
    from producto p where p.id = x.id_producto and p.id_emisor = ${s.emisorId} and x.stock < 0
      ${uno ? sql`and x.id = ${uno}` : sql``}
    returning x.id, x.id_producto`;
  await registrarLog(`Revisión de inventario: ${r.length} stock negativo ajustado a 0 (emisor ${s.emisorId}, por ${s.usuario})`);
  revalidatePath('/inventario-revision');
  return { ok: true, mensaje: `${r.length} ${r.length === 1 ? 'registro ajustado' : 'registros ajustados'} a 0.` };
}

/** Registra en una bodega (con stock 0) los artículos que no están en ninguna */
export async function asignarBodega(_p: Resultado, form: FormData): Promise<Resultado> {
  const s = await requerirEmisor();
  const bodega = Number(form.get('id_bodega')) || 0;
  const [b] = await sql`select 1 from bodegas where id = ${bodega} and id_emisor = ${s.emisorId}`;
  if (!b) return { mensaje: 'Elija una bodega' };
  const r = await sql`
    insert into productos_x_bodega (id_producto, id_bodega, stock)
    select p.id, ${bodega}, 0 from producto p
    where p.id_emisor = ${s.emisorId} and p.tipo_producto = 1
      and not exists (select 1 from productos_x_bodega x where x.id_producto = p.id)
    returning id`;
  await registrarLog(`Revisión de inventario: ${r.length} artículos asignados a la bodega ${bodega} (emisor ${s.emisorId}, por ${s.usuario})`);
  revalidatePath('/inventario-revision');
  return { ok: true, mensaje: `${r.length} artículos quedaron registrados en la bodega con stock 0.` };
}

/** Une los registros repetidos del mismo artículo en la misma bodega sumando el stock */
export async function unirDuplicados(_p: Resultado): Promise<Resultado> {
  const s = await requerirEmisor();
  const n = await sql.begin(async (tx) => {
    const grupos = await tx<{ id_producto: number; id_bodega: number; keep: number; total: number }[]>`
      select x.id_producto, x.id_bodega, min(x.id) keep, sum(x.stock)::int total
      from productos_x_bodega x join producto p on p.id = x.id_producto
      where p.id_emisor = ${s.emisorId} group by x.id_producto, x.id_bodega having count(*) > 1`;
    for (const g of grupos) {
      await tx`update productos_x_bodega set stock = ${g.total} where id = ${g.keep}`;
      await tx`delete from productos_x_bodega where id_producto = ${g.id_producto} and id_bodega = ${g.id_bodega} and id <> ${g.keep}`;
    }
    return grupos.length;
  });
  await registrarLog(`Revisión de inventario: ${n} registros duplicados unidos (emisor ${s.emisorId}, por ${s.usuario})`);
  revalidatePath('/inventario-revision');
  return { ok: true, mensaje: `${n} ${n === 1 ? 'artículo unido' : 'artículos unidos'}.` };
}
