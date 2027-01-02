import Link from 'next/link';
import { requerirEmisor } from '@/lib/auth';
import { leerParams, type SP } from '@/lib/params';
import { Cabecera, Vacio } from '@/components/ui';
import { sql } from '@/lib/db';
import { money, hoyEcuadorISO } from '@/lib/formato';
import { RegistrarRecibida } from './Registrar';
import { anularRecibida, asignarFactura } from './actions';

export const dynamic = 'force-dynamic';

export default async function RetencionesRecibidas({ searchParams }: { searchParams: SP }) {
  const s = await requerirEmisor();
  const e = s.emisorId;
  const p = await leerParams(searchParams);
  const mes = /^\d{4}-\d{2}$/.test(p.mes ?? '') ? p.mes! : hoyEcuadorISO().slice(0, 7);
  const q = (p.q ?? '').trim();
  const lista = await sql<{ id: number; fecha: string; numero: string; agente: string | null; factura: string | null; id_factura: number | null; renta: number; iva: number; origen: string; anulada: boolean; id_cliente: number | null }[]>`
    select r.id, to_char(r.fecha, 'DD/MM/YYYY') fecha, r.numero, coalesce(c.nombre_cliente, r.nombre_agente, r.ruc_agente) agente, f.numero factura, r.id_factura,
      r.renta::float renta, r.iva::float iva, r.origen, r.anulada, r.id_cliente
    from retencion_recibida r left join clientes c on c.id = r.id_cliente left join factura f on f.id = r.id_factura
    where r.id_emisor = ${e} and to_char(r.fecha, 'YYYY-MM') = ${mes}
      and (${q} = '' or r.numero like ${'%' + q + '%'} or lower(coalesce(c.nombre_cliente, r.nombre_agente, '')) like ${'%' + q.toLowerCase() + '%'})
    order by r.fecha desc, r.id desc`;
  const facturas = await sql<{ id: number; texto: string; id_cliente: number }[]>`
    select f.id, f.numero || ' · ' || coalesce(c.nombre_cliente, '') || ' · $' || to_char(f.total, 'FM999G999G990D00') texto, f.id_cliente
    from factura f left join clientes c on c.id = f.id_cliente
    where f.id_emisor = ${e} and f.estado = 6 and f.fecha_emision >= (${mes + '-01'}::date - interval '3 months') order by f.fecha_emision desc limit 300`;
  const vivas = lista.filter((x) => !x.anulada);
  const totR = vivas.reduce((a, x) => a + x.renta, 0), totI = vivas.reduce((a, x) => a + x.iva, 0);
  return (
    <>
      <Cabecera titulo="Retenciones recibidas" sub="Las que sus clientes le hicieron. Bajan lo que el cliente debe y son crédito tributario (renta e IVA).">
        <RegistrarRecibida facturas={facturas} texto="+ Registrar" />
      </Cabecera>
      <form className="filtros rep-filtros">
        <div className="campo"><label>Mes</label><input type="month" name="mes" defaultValue={mes} /></div>
        <div className="campo"><label>Buscar</label><input name="q" defaultValue={q} placeholder="Cliente o número" /></div>
        <button className="btn primario">Ver</button>
      </form>
      <div className="cb-kpis">
        <div className="card"><span className="muted chico">Retenciones</span><strong>{vivas.length}</strong></div>
        <div className="card"><span className="muted chico">Renta retenida</span><strong>${money(totR)}</strong><span className="muted chico">crédito tributario de renta</span></div>
        <div className="card"><span className="muted chico">IVA retenido</span><strong>${money(totI)}</strong><span className="muted chico">casillero 609 del IVA</span></div>
      </div>
      <div className="card sin-padding">
        {lista.length === 0 ? <Vacio>No hay retenciones recibidas en el mes.</Vacio> : (
          <div className="tabla-wrap"><table className="tabla tarjetas">
            <thead><tr><th>Fecha</th><th>Cliente</th><th>Retención</th><th>Factura</th><th className="num">Renta</th><th className="num">IVA</th><th>Origen</th><th /></tr></thead>
            <tbody>{lista.map((x) => (
              <tr key={x.id} className={x.anulada ? 'anulada' : ''}>
                <td data-r="sub">{x.fecha}</td><td data-r="titulo">{x.agente ?? '—'}</td><td data-r="sub2">{x.numero}{x.anulada && <span className="cb-cat cb-e-rec">Anulada</span>}</td>
                <td data-r="extra">{x.id_factura ? <Link href={`/facturas/${x.id_factura}`}>{x.factura}</Link> : (
                  <form action={asignarFactura} className="cb-asignar"><input type="hidden" name="id" value={x.id} />
                    <select name="id_factura" defaultValue="" aria-label="Factura"><option value="" disabled>Elegir factura…</option>{facturas.filter((f) => !x.id_cliente || f.id_cliente === x.id_cliente).map((f) => <option key={f.id} value={f.id}>{f.texto}</option>)}</select>
                    <button className="btn chico">Unir</button></form>)}</td>
                <td className="num" data-r="extra" data-p="Renta $">{money(x.renta)}</td><td className="num" data-r="extra" data-p="IVA $">{money(x.iva)}</td>
                <td data-r="ocultar"><span className="cb-cat">{x.origen === 'clave' ? 'Clave SRI' : x.origen === 'xml' ? 'XML' : 'A mano'}</span></td>
                <td data-r="acciones">{!x.anulada && <form action={anularRecibida}><input type="hidden" name="id" value={x.id} /><button className="btn chico peligro">Anular</button></form>}</td>
              </tr>))}
            </tbody></table></div>
        )}
      </div>
    </>
  );
}
