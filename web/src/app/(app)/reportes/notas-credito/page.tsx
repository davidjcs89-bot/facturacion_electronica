import Link from 'next/link';
import { requerirEmisor } from '@/lib/auth';
import { leerParams, type SP } from '@/lib/params';
import { Cabecera, Vacio } from '@/components/ui';
import { money } from '@/lib/formato';
import { Volver, Kpis, FiltrosPeriodo, Tope, $ } from '@/components/reportes';
import { rango, listaNotasCredito, TOPE_FILAS } from '@/lib/reportes';

export default async function ReporteNotasCredito({ searchParams }: { searchParams: SP }) {
  const s = await requerirEmisor();
  const p = await leerParams(searchParams);
  const { desde, hasta } = rango(p);
  const q = (p.q ?? '').trim();
  const todas = await listaNotasCredito(s.emisorId, desde, hasta, q);
  const filas = todas.slice(0, TOPE_FILAS);
  const suma = (k: 'base' | 'iva' | 'total') => filas.reduce((a, f) => a + f[k], 0);
  const qs = new URLSearchParams({ tipo: 'notas-credito', desde, hasta, q }).toString();
  return (
    <>
      <Volver />
      <Cabecera titulo="Notas de crédito" sub={`${filas.length.toLocaleString('es-EC')} ${filas.length === 1 ? 'autorizada' : 'autorizadas'} · total ${$(suma('total'))}`}>
        <a className="btn" href={`/reportes/csv?${qs}`}>Descargar Excel</a>
      </Cabecera>
      <FiltrosPeriodo desde={desde} hasta={hasta} q={q} placeholder="Cliente, identificación, número o factura" />
      <Kpis items={[
        { t: 'Notas de crédito', v: filas.length.toLocaleString('es-EC') },
        { t: 'Base', v: $(suma('base')) },
        { t: 'IVA devuelto', v: $(suma('iva')) },
        { t: 'Total', v: $(suma('total')) },
      ]} />
      <Tope n={todas.length} tope={TOPE_FILAS} />
      <div className="card sin-padding">
        {filas.length === 0 ? <Vacio>No hay notas de crédito autorizadas en el periodo.</Vacio> : (
          <div className="tabla-wrap">
            <table className="tabla tarjetas">
              <thead><tr><th>Fecha</th><th>Número</th><th>Cliente</th><th>Identificación</th><th>Factura</th><th>Motivo</th><th className="num">Base</th><th className="num">IVA</th><th className="num">Total</th></tr></thead>
              <tbody>{filas.map((f) => (
                <tr key={f.id}>
                  <td data-r="sub2" className="nowrap">{f.fecha}</td>
                  <td data-r="sub" className="nowrap">{f.numero}</td>
                  <td data-r="titulo"><Link href={`/notas-credito/${f.id}`}>{f.cliente}</Link></td>
                  <td data-r="ocultar">{f.identificacion}</td>
                  <td data-r="extra" data-p="Factura " className="nowrap">{f.factura}</td>
                  <td data-r="ocultar">{f.motivo}</td>
                  <td data-r="ocultar" className="num">{money(f.base)}</td>
                  <td data-r="ocultar" className="num">{money(f.iva)}</td>
                  <td data-r="monto" className="num">{money(f.total)}</td>
                </tr>))}
              </tbody>
              <tfoot className="solo-escritorio"><tr><td colSpan={6}>Totales</td><td className="num">{money(suma('base'))}</td><td className="num">{money(suma('iva'))}</td><td className="num">{money(suma('total'))}</td></tr></tfoot>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
