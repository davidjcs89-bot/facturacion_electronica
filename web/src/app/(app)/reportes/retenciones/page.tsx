import Link from 'next/link';
import { requerirEmisor } from '@/lib/auth';
import { leerParams, type SP } from '@/lib/params';
import { Cabecera, Vacio } from '@/components/ui';
import { money } from '@/lib/formato';
import { Volver, Kpis, FiltrosPeriodo, Tope, $ } from '@/components/reportes';
import { rango, listaRetenciones, TOPE_FILAS } from '@/lib/reportes';

export default async function ReporteRetenciones({ searchParams }: { searchParams: SP }) {
  const s = await requerirEmisor();
  const p = await leerParams(searchParams);
  const { desde, hasta } = rango(p);
  const q = (p.q ?? '').trim();
  const todas = await listaRetenciones(s.emisorId, desde, hasta, q);
  const filas = todas.slice(0, TOPE_FILAS);
  const suma = (k: 'renta' | 'iva' | 'total' | 'base_renta' | 'base_iva') => filas.reduce((a, f) => a + f[k], 0);
  const qs = new URLSearchParams({ tipo: 'retenciones', desde, hasta, q }).toString();
  return (
    <>
      <Volver />
      <Cabecera titulo="Retenciones emitidas" sub={`${filas.length.toLocaleString('es-EC')} ${filas.length === 1 ? 'autorizada' : 'autorizadas'} · total retenido ${$(suma('total'))}`}>
        <a className="btn" href={`/reportes/csv?${qs}`}>Descargar Excel</a>
      </Cabecera>
      <FiltrosPeriodo desde={desde} hasta={hasta} q={q} placeholder="Proveedor, RUC o número" />
      <Kpis items={[
        { t: 'Retenciones', v: filas.length.toLocaleString('es-EC') },
        { t: 'Renta retenida', v: $(suma('renta')), sub: <span className="muted">base {$(suma('base_renta'))}</span> },
        { t: 'IVA retenido', v: $(suma('iva')), sub: <span className="muted">base {$(suma('base_iva'))}</span> },
        { t: 'Total retenido', v: $(suma('total')) },
      ]} />
      <Tope n={todas.length} tope={TOPE_FILAS} />
      <div className="card sin-padding">
        {filas.length === 0 ? <Vacio>No hay retenciones autorizadas en el periodo.</Vacio> : (
          <div className="tabla-wrap">
            <table className="tabla tarjetas">
              <thead><tr><th>Fecha</th><th>Número</th><th>Proveedor</th><th>RUC / Cédula</th><th>Documento</th><th className="num">Renta</th><th className="num">IVA</th><th className="num">Total</th></tr></thead>
              <tbody>{filas.map((f) => (
                <tr key={f.id}>
                  <td data-r="sub2" className="nowrap">{f.fecha}</td>
                  <td data-r="sub" className="nowrap">{f.numero}</td>
                  <td data-r="titulo"><Link href={`/retenciones/${f.id}`}>{f.proveedor || '—'}</Link></td>
                  <td data-r="ocultar">{f.identificacion}</td>
                  <td data-r="extra" data-p="Doc. ">{f.documentos}</td>
                  <td data-r="extra" data-p="Renta $" className="num">{money(f.renta)}</td>
                  <td data-r="extra" data-p="IVA $" className="num">{money(f.iva)}</td>
                  <td data-r="monto" className="num">{money(f.total)}</td>
                </tr>))}
              </tbody>
              <tfoot className="solo-escritorio"><tr><td colSpan={5}>Totales</td><td className="num">{money(suma('renta'))}</td><td className="num">{money(suma('iva'))}</td><td className="num">{money(suma('total'))}</td></tr></tfoot>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
