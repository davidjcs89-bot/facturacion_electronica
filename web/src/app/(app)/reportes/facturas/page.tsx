import Link from 'next/link';
import { requerirEmisor } from '@/lib/auth';
import { leerParams, type SP } from '@/lib/params';
import { Cabecera, Vacio } from '@/components/ui';
import { formasPago } from '@/lib/catalogos';
import { money } from '@/lib/formato';
import { Volver, Kpis, FiltrosPeriodo, Tope, $ } from '@/components/reportes';
import { rango, listaFacturas, TOPE_FILAS } from '@/lib/reportes';

export default async function ReporteFacturas({ searchParams }: { searchParams: SP }) {
  const s = await requerirEmisor();
  const p = await leerParams(searchParams);
  const { desde, hasta } = rango(p);
  const q = (p.q ?? '').trim();
  const fp = Number(p.fp) || 0;
  const [todas, formas] = await Promise.all([listaFacturas(s.emisorId, desde, hasta, q, fp), formasPago()]);
  const filas = todas.slice(0, TOPE_FILAS);
  const suma = (k: 'base_iva' | 'base_cero' | 'base_otros' | 'iva' | 'total') => filas.reduce((a, f) => a + f[k], 0);
  const qs = new URLSearchParams({ tipo: 'facturas', desde, hasta, q, fp: String(fp) }).toString();
  return (
    <>
      <Volver />
      <Cabecera titulo="Facturas autorizadas" sub={`${filas.length.toLocaleString('es-EC')} ${filas.length === 1 ? 'factura' : 'facturas'} · total ${$(suma('total'))}`}>
        <a className="btn" href={`/reportes/csv?${qs}`}>Descargar Excel</a>
      </Cabecera>
      <FiltrosPeriodo desde={desde} hasta={hasta} q={q} placeholder="Cliente, identificación o número">
        <div className="campo"><label>Forma de pago</label>
          <select name="fp" defaultValue={fp || ''}>
            <option value="">Todas</option>
            {formas.map((f) => <option key={f.id} value={f.id}>{f.descripcion_form_pago}</option>)}
          </select>
        </div>
      </FiltrosPeriodo>
      <Kpis items={[
        { t: 'Base gravada con IVA', v: $(suma('base_iva')) },
        { t: 'Base 0 %', v: $(suma('base_cero') + suma('base_otros')), sub: suma('base_otros') ? <span className="muted">incluye {$(suma('base_otros'))} no objeto/exento</span> : undefined },
        { t: 'IVA', v: $(suma('iva')) },
        { t: 'Total', v: $(suma('total')) },
      ]} />
      <Tope n={todas.length} tope={TOPE_FILAS} />
      <div className="card sin-padding">
        {filas.length === 0 ? <Vacio>No hay facturas autorizadas con ese criterio.</Vacio> : (
          <div className="tabla-wrap">
            <table className="tabla tarjetas">
              <thead><tr><th>Fecha</th><th>Número</th><th>Cliente</th><th>Identificación</th><th>Forma de pago</th><th className="num">Base IVA</th><th className="num">Base 0 %</th><th className="num">IVA</th><th className="num">Total</th></tr></thead>
              <tbody>{filas.map((f) => (
                <tr key={f.id}>
                  <td data-r="sub2" className="nowrap">{f.fecha}</td>
                  <td data-r="sub" className="nowrap">{f.numero}</td>
                  <td data-r="titulo"><Link href={`/facturas/${f.id}`}>{f.cliente}</Link></td>
                  <td data-r="ocultar">{f.identificacion}</td>
                  <td data-r="extra">{f.forma_pago ?? '—'}</td>
                  <td data-r="ocultar" className="num">{money(f.base_iva)}</td>
                  <td data-r="ocultar" className="num">{money(f.base_cero + f.base_otros)}</td>
                  <td data-r="ocultar" className="num">{money(f.iva)}</td>
                  <td data-r="monto" className="num">{money(f.total)}</td>
                </tr>))}
              </tbody>
              <tfoot className="solo-escritorio"><tr><td colSpan={5}>Totales</td><td className="num">{money(suma('base_iva'))}</td><td className="num">{money(suma('base_cero') + suma('base_otros'))}</td><td className="num">{money(suma('iva'))}</td><td className="num">{money(suma('total'))}</td></tr></tfoot>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
