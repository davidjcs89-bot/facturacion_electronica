import Link from 'next/link';
import { requerirEmisor } from '@/lib/auth';
import { leerParams, type SP } from '@/lib/params';
import { Cabecera } from '@/components/ui';
import { Var, Volver, $ } from '@/components/reportes';
import { ventasPorMes, aniosConVentas, MESES, MESES_CORTOS } from '@/lib/reportes';
import { hoyEcuadorISO } from '@/lib/formato';

export default async function Anual({ searchParams }: { searchParams: SP }) {
  const s = await requerirEmisor();
  const p = await leerParams(searchParams);
  const anios = await aniosConVentas(s.emisorId);
  const anio = anios.includes(Number(p.anio)) ? Number(p.anio) : anios[0];
  const contra = Number(p.contra) && Number(p.contra) !== anio ? Number(p.contra) : anio - 1;
  const { actual, contra: prev } = await ventasPorMes(s.emisorId, anio, contra);
  const [ha, hm] = hoyEcuadorISO().split('-').map(Number);
  const hastaMes = anio === ha ? hm : 12; // en el año en curso, los totales comparan hasta el mes actual
  const totA = actual.slice(0, hastaMes).reduce((x, m) => x + m.neto, 0);
  const totB = prev.slice(0, hastaMes).reduce((x, m) => x + m.neto, 0);
  const max = Math.max(1, ...actual.map((m) => m.neto), ...prev.map((m) => m.neto));
  const opcionesContra = Array.from(new Set([...anios, anio - 1])).filter((y) => y !== anio).sort((x, y) => y - x);
  return (
    <>
      <Volver />
      <Cabecera titulo="Comparativo por año" sub="Ventas netas autorizadas (facturas − notas de crédito) por mes">
        <a className="btn" href={`/reportes/csv?tipo=anual&anio=${anio}&contra=${contra}`}>Descargar Excel</a>
      </Cabecera>
      <form className="filtros rep-filtros">
        <div className="campo"><label>Año</label><select name="anio" defaultValue={anio}>{anios.map((y) => <option key={y} value={y}>{y}</option>)}</select></div>
        <div className="campo"><label>Contra</label><select name="contra" defaultValue={contra}>{opcionesContra.map((y) => <option key={y} value={y}>{y}</option>)}</select></div>
        <button className="btn primario">Consultar</button>
      </form>
      <div className="card">
        <div className="rep-leyenda"><span><i className="rep-a" />{anio}</span><span><i className="rep-b" />{contra}</span></div>
        <div className="rep-barras" role="img" aria-label={`Ventas netas por mes de ${anio} y ${contra}`}>
          {actual.map((m, i) => (
            <Link key={i} href={`/reportes/resumen?mes=${anio}-${String(i + 1).padStart(2, '0')}&comp=anio`} className="rep-mes"
              title={`${MESES[i]}: ${anio} ${$(m.neto)} · ${contra} ${$(prev[i].neto)}`}>
              <span className="rep-pareja">
                <i className="rep-a" style={{ height: `${(Math.max(m.neto, 0) / max) * 100}%` }} />
                <i className="rep-b" style={{ height: `${(Math.max(prev[i].neto, 0) / max) * 100}%` }} />
              </span>
              <small>{MESES_CORTOS[i]}</small>
            </Link>
          ))}
        </div>
        <span className="muted chico">Toque un mes para ver su resumen.</span>
      </div>
      <div className="card sin-padding">
        <div className="tabla-wrap">
          <table className="tabla rep-resumen">
            <thead><tr><th>Mes</th><th className="num">{anio}</th><th className="num">{contra}</th><th className="num">Var.</th></tr></thead>
            <tbody>
              {actual.map((m, i) => (
                <tr key={i}>
                  <td><Link href={`/reportes/resumen?mes=${anio}-${String(i + 1).padStart(2, '0')}&comp=anio`}>{MESES[i].charAt(0).toUpperCase() + MESES[i].slice(1)}</Link></td>
                  <td className="num">{i < hastaMes ? $(m.neto) : <span className="muted">—</span>}</td><td className="num">{$(prev[i].neto)}</td>
                  <td className="num">{i < hastaMes && (m.neto || prev[i].neto) ? <Var a={m.neto} b={prev[i].neto} /> : <span className="muted">—</span>}</td>
                </tr>
              ))}
              <tr className="rep-total">
                <td>Total{hastaMes < 12 ? ` (ene–${MESES_CORTOS[hastaMes - 1]})` : ''}</td>
                <td className="num">{$(totA)}</td><td className="num">{$(totB)}</td><td className="num"><Var a={totA} b={totB} /></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      {hastaMes < 12 && <p className="muted chico">El año {anio} está en curso: el total compara de enero a {MESES[hastaMes - 1]} en ambos años.</p>}
    </>
  );
}
