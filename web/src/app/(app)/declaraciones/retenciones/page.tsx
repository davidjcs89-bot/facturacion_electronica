import { requerirEmisor } from '@/lib/auth';
import { leerParams, type SP } from '@/lib/params';
import { Cabecera, Vacio } from '@/components/ui';
import { hoyEcuadorISO, money } from '@/lib/formato';
import { declaracionRetenciones, rangoPeriodo } from '@/lib/declaraciones';
import { NavDeclaraciones, opcionesPeriodo } from '../Periodo';

export const dynamic = 'force-dynamic';

export default async function DeclaracionRetenciones({ searchParams }: { searchParams: SP }) {
  const s = await requerirEmisor();
  const p = await leerParams(searchParams);
  const opciones = opcionesPeriodo(hoyEcuadorISO(), false);
  const periodo = p.p && /^\d{4}-\d{2}$/.test(p.p) ? p.p : opciones[1][0];
  const r = rangoPeriodo(periodo)!;
  const d = await declaracionRetenciones(s.emisorId, r.desde, r.hasta);
  const tb = d.filas.reduce((a, f) => a + f.base, 0), tr = d.filas.reduce((a, f) => a + f.retenido, 0);
  return (
    <>
      <Cabecera titulo="Declaración de retenciones en la fuente" sub={`Retenciones de renta que hizo su empresa · ${r.texto}. Borrador para revisar con su contador.`} />
      <NavDeclaraciones activo="/declaraciones/retenciones" />
      <form className="filtros rep-filtros">
        <div className="campo"><label>Periodo</label><select name="p" defaultValue={periodo}>{opciones.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></div>
        <button className="btn primario">Ver</button>
        <a className="btn" href={`/declaraciones/csv?f=103&p=${periodo}`}>Descargar Excel</a>
      </form>
      <div className="card sin-padding cb-decl">
        {d.filas.length === 0 && !d.sinRetencion.n ? <Vacio>No hay retenciones ni compras en el periodo.</Vacio> : (
          <div className="tabla-wrap"><table className="tabla tarjetas">
            <thead><tr><th>Código</th><th>Concepto</th><th className="num">Base imponible</th><th className="num">Valor retenido</th><th className="num">Retenciones</th></tr></thead>
            <tbody>
              {d.filas.map((f) => (
                <tr key={f.codigo}><td className="cb-cas" data-r="sub">{f.codigo}</td><td data-r="titulo">{f.concepto}</td><td className="num" data-r="extra" data-p="Base $">{money(f.base)}</td>
                  <td className="num" data-r="monto">{money(f.retenido)}</td><td className="num" data-r="ocultar">{f.docs}</td></tr>))}
              {d.sinRetencion.n > 0 && <tr><td className="cb-cas" data-r="sub">332</td><td data-r="titulo">Compras del periodo sin retención de renta (revisar si son no sujetas) · {d.sinRetencion.n} compras</td>
                <td className="num" data-r="extra" data-p="Base $">{money(d.sinRetencion.base)}</td><td className="num" data-r="monto">0,00</td><td data-r="ocultar" /></tr>}
              <tr className="rep-total"><td /><td data-r="titulo">Total retenido de renta</td><td className="num" data-r="extra" data-p="Base $">{money(tb + d.sinRetencion.base)}</td><td className="num" data-r="monto">{money(tr)}</td><td data-r="ocultar" /></tr>
            </tbody></table></div>
        )}
      </div>
      <p className="muted chico">Las retenciones de IVA que hizo su empresa van en la declaración de IVA (casilleros 721 a 731).</p>
    </>
  );
}
