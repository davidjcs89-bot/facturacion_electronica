import { requerirEmisor } from '@/lib/auth';
import { leerParams, type SP } from '@/lib/params';
import { Cabecera } from '@/components/ui';
import { hoyEcuadorISO } from '@/lib/formato';
import { datosAts } from '@/lib/ats';
import { NavDeclaraciones, opcionesPeriodo } from '../Periodo';

export const dynamic = 'force-dynamic';

export default async function Ats({ searchParams }: { searchParams: SP }) {
  const s = await requerirEmisor();
  const p = await leerParams(searchParams);
  const opciones = opcionesPeriodo(hoyEcuadorISO(), false);
  const periodo = p.p && /^\d{4}-\d{2}$/.test(p.p) ? p.p : opciones[1][0];
  const [a, m] = periodo.split('-').map(Number);
  const d = await datosAts(s.emisorId, a, m);
  return (
    <>
      <Cabecera titulo="Anexo transaccional simplificado (ATS)" sub="Archivo XML para cargar en el DIMM Anexos del SRI, validarlo allí y luego subirlo en SRI en Línea." />
      <NavDeclaraciones activo="/declaraciones/ats" />
      <form className="filtros rep-filtros">
        <div className="campo"><label>Periodo (mensual)</label><select name="p" defaultValue={periodo}>{opciones.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></div>
        <button className="btn primario">Revisar</button>
        <a className="btn" href={`/declaraciones/ats/xml?p=${periodo}`}>Descargar {d.nombre}</a>
      </form>
      <div className="card">
        <h2>Revisión antes de generar</h2>
        {d.revision.map((r) => <div key={r.texto} className="cb-chk">{r.ok ? '✔' : '⚠'} {r.texto}</div>)}
      </div>
      <div className="alerta info">
        <b>Qué lleva este ATS:</b> el módulo de compras con sus retenciones. Las retenciones de esta app se emiten en la versión 1.0 del SRI, por eso las compras se informan aquí.
        Antes de subirlo, ábralo en el <b>DIMM Anexos</b> del SRI (Cargar XML → Validar) y revíselo con su contador.
      </div>
    </>
  );
}
