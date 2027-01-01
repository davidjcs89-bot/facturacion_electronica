import Link from 'next/link';
import { requerirEmisor } from '@/lib/auth';
import { sql } from '@/lib/db';
import { bodegas as listaBodegas } from '@/lib/catalogos';
import { Cabecera } from '@/components/ui';
import { AjustarNegativos, AsignarBodega, UnirDuplicados } from './Acciones';

/** Revisión del inventario del emisor: lo que hace que el stock no cuadre, con su corrección */
export default async function RevisionInventario() {
  const s = await requerirEmisor();
  const e = s.emisorId;
  const [negativos, [sinBodega], duplicados, repetidos, bods] = await Promise.all([
    sql<{ id: number; id_producto: number; codigo: string; nombre: string; bodega: string; stock: number }[]>`
      select x.id, p.id id_producto, p.codigo, p.nombre, b.nombre bodega, x.stock
      from productos_x_bodega x join producto p on p.id = x.id_producto join bodegas b on b.id = x.id_bodega
      where p.id_emisor = ${e} and x.stock < 0 order by x.stock limit 200`,
    sql<{ n: number; ejemplos: string[] | null }[]>`
      select count(*)::int n, (array_agg(p.codigo || ' · ' || p.nombre order by p.id desc))[1:8] ejemplos
      from producto p where p.id_emisor = ${e} and p.tipo_producto = 1
        and not exists (select 1 from productos_x_bodega x where x.id_producto = p.id)`,
    sql<{ codigo: string; nombre: string; bodega: string; registros: number; total: number }[]>`
      select p.codigo, p.nombre, b.nombre bodega, count(*)::int registros, sum(x.stock)::int total
      from productos_x_bodega x join producto p on p.id = x.id_producto join bodegas b on b.id = x.id_bodega
      where p.id_emisor = ${e} group by p.id, p.codigo, p.nombre, b.nombre having count(*) > 1 order by p.codigo limit 200`,
    sql<{ codigo: string; productos: { id: number; nombre: string }[] }[]>`
      select upper(codigo) codigo, json_agg(json_build_object('id', id, 'nombre', nombre) order by id) productos
      from producto where id_emisor = ${e} group by upper(codigo) having count(*) > 1 order by 1 limit 100`,
    listaBodegas(e),
  ]);
  const activas = bods.filter((b) => b.activa).map((b) => ({ id: b.id, nombre: b.nombre }));
  const todoBien = !negativos.length && !sinBodega.n && !duplicados.length && !repetidos.length;
  return (
    <>
      <Cabecera titulo="Revisión del inventario" sub="Lo que hace que el stock no cuadre y cómo corregirlo" />
      {todoBien && <div className="card inv-ok">✓ <b>Todo en orden.</b> No hay stock negativo, artículos sin bodega, registros duplicados ni códigos repetidos.</div>}

      <section className="card inv-item">
        <div className="inv-cab"><span className={`inv-n ${negativos.length ? 'rojo' : 'verde'}`}>{negativos.length}</span>
          <div><b>Stock negativo</b><p className="muted chico">Se vendió más de lo que entró en esa bodega. Lo correcto es registrar la compra o el ingreso que faltó; si no, se puede poner en 0.</p></div></div>
        {negativos.length > 0 && (
          <>
            <div className="tabla-wrap"><table className="tabla tarjetas">
              <thead><tr><th>Código</th><th>Artículo</th><th>Bodega</th><th className="num">Stock</th><th></th></tr></thead>
              <tbody>{negativos.map((n) => (
                <tr key={n.id}>
                  <td data-r="sub">{n.codigo}</td>
                  <td data-r="titulo"><Link href={`/productos/${n.id_producto}`}>{n.nombre}</Link></td>
                  <td data-r="sub2">{n.bodega}</td>
                  <td data-r="monto" className="num inv-neg">{n.stock}</td>
                  <td data-r="estado"><Link className="btn chico" href={`/reportes/kardex?producto=${n.id_producto}`}>Kardex</Link> <AjustarNegativos id={n.id} texto="Poner en 0" /></td>
                </tr>))}
              </tbody>
            </table></div>
            <div className="inv-pie"><Link href="/ingresos-bodega/nuevo" className="btn">Registrar un ingreso</Link><AjustarNegativos texto={`Poner en 0 los ${negativos.length}`} /></div>
          </>
        )}
      </section>

      <section className="card inv-item">
        <div className="inv-cab"><span className={`inv-n ${sinBodega.n ? 'ambar' : 'verde'}`}>{sinBodega.n.toLocaleString('es-EC')}</span>
          <div><b>Artículos sin bodega</b><p className="muted chico">No están registrados en ninguna bodega. Desde esta versión, al venderlos el sistema crea el registro y descuenta; para empezar ordenado, regístrelos ahora con stock 0 y luego ingrese su stock real.</p></div></div>
        {sinBodega.n > 0 && (
          <>
            <p className="chico muted">Por ejemplo: {(sinBodega.ejemplos ?? []).join(' · ')}{sinBodega.n > 8 ? '…' : ''}</p>
            {activas.length ? <AsignarBodega bodegas={activas} /> : <p className="chico">Primero cree una bodega en Inventario › Bodegas.</p>}
          </>
        )}
      </section>

      <section className="card inv-item">
        <div className="inv-cab"><span className={`inv-n ${duplicados.length ? 'ambar' : 'verde'}`}>{duplicados.length}</span>
          <div><b>Registros de stock duplicados</b><p className="muted chico">El mismo artículo aparece más de una vez en la misma bodega (datos antiguos). Se unen en uno solo sumando el stock; el total no cambia.</p></div></div>
        {duplicados.length > 0 && (
          <>
            <div className="tabla-wrap"><table className="tabla tarjetas">
              <thead><tr><th>Código</th><th>Artículo</th><th>Bodega</th><th className="num">Registros</th><th className="num">Stock total</th></tr></thead>
              <tbody>{duplicados.map((d, i) => (
                <tr key={i}><td data-r="sub">{d.codigo}</td><td data-r="titulo">{d.nombre}</td><td data-r="sub2">{d.bodega}</td><td data-r="extra" data-p="Registros: " className="num">{d.registros}</td><td data-r="monto" className="num inv-sin-signo">{d.total}</td></tr>))}
              </tbody>
            </table></div>
            <div className="inv-pie"><UnirDuplicados /></div>
          </>
        )}
      </section>

      <section className="card inv-item">
        <div className="inv-cab"><span className={`inv-n ${repetidos.length ? 'ambar' : 'verde'}`}>{repetidos.length}</span>
          <div><b>Códigos repetidos</b><p className="muted chico">Dos o más artículos con el mismo código: las compras y la importación de Excel usan el primero. Cambie el código de uno de ellos o elimínelo si no tiene movimientos.</p></div></div>
        {repetidos.map((r) => (
          <div key={r.codigo} className="inv-rep"><b>{r.codigo}</b>{r.productos.map((p) => <Link key={p.id} href={`/productos/${p.id}`} className="btn chico">{p.nombre}</Link>)}</div>
        ))}
      </section>
    </>
  );
}
