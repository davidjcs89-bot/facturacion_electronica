import Link from 'next/link';
import { requerirEmisor } from '@/lib/auth';
import { sql } from '@/lib/db';
import { leerParams, paginaDe, type SP } from '@/lib/params';
import { Cabecera, Estado, Paginacion, Vacio } from '@/components/ui';
import { money, fecha } from '@/lib/formato';
import { aplicarFiltroDefecto } from '@/lib/filtroDefecto';
import { FiltroDefecto, AvisoFiltroDefecto } from '@/components/filtro/FiltroDefecto';

const POR_PAGINA = 50;

export default async function Pedidos({ searchParams }: { searchParams: SP }) {
  const s = await requerirEmisor();
  const p = await leerParams(searchParams);
  const ESTADOS_FD: Record<string, string> = { '1': 'Pendiente', '3': 'Finalizado', '8': 'Anulado' };
  const fd = await aplicarFiltroDefecto('pedidos', s.uid, p, ESTADOS_FD);
  const pagina = paginaDe(p);
  const q = (p.q ?? '').trim();
  const filtro = sql`
    where x.id_emisor = ${s.emisorId}
    ${q ? sql`and (x.numero ilike ${q + '%'} or c.nombre_cliente ilike ${'%' + q + '%'} or c.codigo = ${q} or c.identificacion like ${q + '%'})` : sql``}
    ${p.estado ? sql`and x.estado = ${Number(p.estado)}` : sql``}`;
  const [{ n }] = await sql<{ n: number }[]>`select count(*) n from pedido x join clientes c on c.id = x.id_cliente ${filtro}`;
  const filas = await sql<{ id: number; numero: string; fecha_creacion: Date; cliente: string; total: number; abonado: number; estado: number }[]>`
    select x.id, x.numero, x.fecha_creacion, c.nombre_cliente cliente, x.total, x.estado,
      (select coalesce(sum(valor), 0) from abonos_pedido a where a.id_pedido = x.id) abonado
    from pedido x join clientes c on c.id = x.id_cliente ${filtro}
    ${p.ord === 'valor' ? sql`order by x.total desc nulls last, x.id desc` : p.ord === 'antiguos' ? sql`order by x.id asc` : sql`order by x.id desc`} limit ${POR_PAGINA} offset ${(pagina - 1) * POR_PAGINA}`;
  return (
    <>
      <Cabecera titulo="Pedidos" sub="Pedidos de clientes con abonos">
        <Link href="/pedidos/nuevo" className="btn primario">+ Nuevo pedido</Link>
        <FiltroDefecto pantalla="pedidos" titulo="Pedidos" estados={Object.entries(ESTADOS_FD)} conPeriodo={false} conValor={true} guardado={fd.guardado} />
      </Cabecera>
      <AvisoFiltroDefecto texto={fd.texto} pantalla="pedidos" />
      <form className="filtros">
        {p.ord && <input type="hidden" name="ord" value={p.ord} />}
        <div className="campo busqueda"><label>Buscar</label><input name="q" defaultValue={q} placeholder="Número, cliente, código o identificación" /></div>
        <div className="campo"><label>Estado</label>
          <select name="estado" defaultValue={p.estado ?? ''}><option value="">Todos</option><option value="1">Pendiente</option><option value="3">Finalizado</option><option value="8">Anulado</option></select>
        </div>
        <button className="btn">Filtrar</button>
      </form>
      <div className="card sin-padding">
        {filas.length === 0 ? <Vacio>No hay pedidos.</Vacio> : (
          <div className="tabla-wrap">
            <table className="tabla tarjetas">
              <thead><tr><th>N.º</th><th>Fecha</th><th>Cliente</th><th className="num">Total</th><th className="num">Abonado</th><th className="num">Saldo</th><th>Estado</th></tr></thead>
              <tbody>
                {filas.map((f) => (
                  <tr key={f.id}>
                    <td className="nowrap" data-r="sub"><Link className="abrir" href={`/pedidos/${f.id}`}>{f.numero}</Link></td>
                    <td className="nowrap" data-r="sub2">{fecha(f.fecha_creacion)}</td>
                    <td data-r="titulo">{f.cliente}</td>
                    <td className="num" data-r="monto">{money(f.total)}</td>
                    <td className="num" data-r="ocultar">{money(f.abonado)}</td>
                    <td className="num" data-r="extra" data-p="Saldo $">{money(Number(f.total) - Number(f.abonado))}</td>
                    <td data-r="estado"><Estado id={f.estado} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Paginacion pagina={pagina} total={n} porPagina={POR_PAGINA} params={p} />
      </div>
    </>
  );
}
