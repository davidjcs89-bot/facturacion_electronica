import Link from 'next/link';
import { requerirEmisor } from '@/lib/auth';
import { leerParams, type SP } from '@/lib/params';
import { Cabecera, Vacio } from '@/components/ui';
import { money } from '@/lib/formato';
import { Volver, Kpis, FiltrosPeriodo, Tope, $ } from '@/components/reportes';
import { rango, listaCompras, TOPE_FILAS } from '@/lib/reportes';

export default async function ReporteCompras({ searchParams }: { searchParams: SP }) {
  const s = await requerirEmisor();
  const p = await leerParams(searchParams);
  const { desde, hasta } = rango(p);
  const q = (p.q ?? '').trim();
  const todas = await listaCompras(s.emisorId, desde, hasta, q);
  const filas = todas.slice(0, TOPE_FILAS);
  const suma = (k: 'base' | 'iva' | 'total') => filas.reduce((a, f) => a + f[k], 0);
  // Resumen por proveedor (los 5 de mayor compra)
  const porProv = new Map<string, { n: number; t: number }>();
  for (const f of filas) { const x = porProv.get(f.proveedor) ?? { n: 0, t: 0 }; x.n++; x.t += f.total; porProv.set(f.proveedor, x); }
  const top = [...porProv.entries()].sort((a, b) => b[1].t - a[1].t).slice(0, 5);
  const qs = new URLSearchParams({ tipo: 'compras', desde, hasta, q }).toString();
  return (
    <>
      <Volver />
      <Cabecera titulo="Compras" sub={`${filas.length.toLocaleString('es-EC')} ${filas.length === 1 ? 'compra' : 'compras'} · total ${$(suma('total'))}`}>
        <a className="btn" href={`/reportes/csv?${qs}`}>Descargar Excel</a>
      </Cabecera>
      <FiltrosPeriodo desde={desde} hasta={hasta} q={q} placeholder="Proveedor, RUC o número" />
      <Kpis items={[
        { t: 'Compras', v: filas.length.toLocaleString('es-EC'), sub: <span className="muted">{porProv.size} proveedores</span> },
        { t: 'Base (sin impuestos)', v: $(suma('base')) },
        { t: 'IVA pagado', v: $(suma('iva')) },
        { t: 'Total', v: $(suma('total')) },
      ]} />
      {top.length > 1 && (
        <div className="card">
          <span className="tab-et">Mayores proveedores del periodo</span>
          {top.map(([n, x]) => (
            <div key={n} className="tab-fila"><span className="tab-nombre">{n} <span className="muted chico">· {x.n}</span></span><strong>{$(x.t)}</strong></div>
          ))}
        </div>
      )}
      <Tope n={todas.length} tope={TOPE_FILAS} />
      <div className="card sin-padding">
        {filas.length === 0 ? <Vacio>No hay compras registradas en el periodo.</Vacio> : (
          <div className="tabla-wrap">
            <table className="tabla tarjetas">
              <thead><tr><th>Fecha</th><th>Número</th><th>Proveedor</th><th>RUC / Cédula</th><th className="num">Base</th><th className="num">IVA</th><th className="num">Total</th></tr></thead>
              <tbody>{filas.map((f) => (
                <tr key={f.id}>
                  <td data-r="sub2" className="nowrap">{f.fecha}</td>
                  <td data-r="sub" className="nowrap">{f.numero}</td>
                  <td data-r="titulo"><Link href={`/compras/${f.id}`}>{f.proveedor}</Link></td>
                  <td data-r="ocultar">{f.identificacion}</td>
                  <td data-r="ocultar" className="num">{money(f.base)}</td>
                  <td data-r="extra" data-p="IVA $" className="num">{money(f.iva)}</td>
                  <td data-r="monto" className="num">{money(f.total)}</td>
                </tr>))}
              </tbody>
              <tfoot className="solo-escritorio"><tr><td colSpan={4}>Totales</td><td className="num">{money(suma('base'))}</td><td className="num">{money(suma('iva'))}</td><td className="num">{money(suma('total'))}</td></tr></tfoot>
            </table>
          </div>
        )}
      </div>
      <p className="muted chico">El IVA de cada compra se calcula como total − base sin impuestos.</p>
    </>
  );
}
