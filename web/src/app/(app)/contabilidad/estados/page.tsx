import Link from 'next/link';
import { leerParams, type SP } from '@/lib/params';
import { Cabecera, Vacio } from '@/components/ui';
import { hoyEcuadorISO } from '@/lib/formato';
import { estados, type FilaEstado } from '@/lib/libros';
import { sincronizar } from '@/lib/asientos';
import { NavLibros, conContabilidad, $ } from '../libros/comun';

export const dynamic = 'force-dynamic';
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const m = (n: number) => (n < 0 ? `(${$(-n)})` : $(n) || '0,00');

function Tabla({ filas, extra }: { filas: FilaEstado[]; extra?: React.ReactNode }) {
  return (
    <div className="card sin-padding cb-ef"><div className="tabla-wrap"><table className="tabla">
      <tbody>
        {filas.map((f) => <tr key={f.codigo} className={`n${f.nivel}`}><td><code>{f.codigo}</code></td><td>{f.nombre}</td><td className="num">{m(f.valor)}</td></tr>)}
        {extra}
      </tbody></table></div></div>
  );
}

export default async function Estados({ searchParams }: { searchParams: SP }) {
  const { e, bloqueo } = await conContabilidad();
  if (bloqueo) return bloqueo;
  const p = await leerParams(searchParams);
  await sincronizar(e);
  const hasta = ISO.test(p.hasta ?? '') ? p.hasta! : hoyEcuadorISO();
  const v = p.v === 'ri' ? 'ri' : 'sf';
  const r = await estados(e, hasta);
  const anio = hasta.slice(0, 4);
  return (
    <>
      <Cabecera titulo="Estados financieros" sub="Con los códigos del plan de cuentas de la Superintendencia de Compañías, para el formulario de la Superintendencia y el formulario 101 del SRI." />
      <NavLibros activo="/contabilidad/estados" />
      <nav className="cb-tabs">
        <Link href={`/contabilidad/estados?hasta=${hasta}`} className={v === 'sf' ? 'on' : ''}>Situación financiera</Link>
        <Link href={`/contabilidad/estados?v=ri&hasta=${hasta}`} className={v === 'ri' ? 'on' : ''}>Resultados</Link>
      </nav>
      <form className="filtros rep-filtros">
        <input type="hidden" name="v" value={v} />
        <div className="campo"><label>{v === 'sf' ? 'Al' : 'Del 01/01 al'}</label><input type="date" name="hasta" defaultValue={hasta} /></div>
        <button className="btn primario">Ver</button>
        <a className="btn" href={`/contabilidad/libros/csv?l=${v}&hasta=${hasta}`}>Descargar Excel</a>
      </form>
      {v === 'sf' ? (r.sf.length === 0 && !r.resAnio ? <div className="card"><Vacio>No hay saldos a esa fecha.</Vacio></div> : (
        <>
          <Tabla filas={r.sf} extra={<>
            {r.resAnt !== 0 && <tr className="n3"><td><code>{r.resAnt >= 0 ? '30601' : '30602'}</code></td><td>Resultados de años anteriores sin cerrar</td><td className="num">{m(r.resAnt)}</td></tr>}
            <tr className="n3"><td><code>{r.resAnio >= 0 ? '30701' : '30702'}</code></td><td>{r.resAnio >= 0 ? 'GANANCIA' : 'PÉRDIDA'} NETA DEL PERIODO {anio}</td><td className="num">{m(r.resAnio)}</td></tr>
            <tr className="rep-total"><td /><td>Total activo</td><td className="num">{m(r.activo)}</td></tr>
            <tr className="rep-total"><td /><td>Total pasivo + patrimonio</td><td className="num">{m(r.pasivo + r.patrimonio)}</td></tr>
          </>} />
          <div className={`cb-cuadre ${r.cuadra ? 'ok' : 'mal'}`}><span>Activo {m(r.activo)} · Pasivo {m(r.pasivo)} · Patrimonio {m(r.patrimonio)}</span><b>{r.cuadra ? '✔ Cuadra' : 'No cuadra: revise el asiento de apertura'}</b></div>
        </>
      )) : (r.ri.length === 0 ? <div className="card"><Vacio>No hay ingresos ni gastos en {anio}.</Vacio></div> : (
        <Tabla filas={r.ri} extra={<tr className="rep-total"><td><code>600</code></td><td>GANANCIA (PÉRDIDA) ANTES DE 15% A TRABAJADORES E IMPUESTO A LA RENTA</td><td className="num">{m(r.ingresos - r.gastos)}</td></tr>} />
      ))}
      <p className="muted chico">Borrador de apoyo generado con los asientos: el contador lo revisa y firma antes de presentarlo. Los valores entre paréntesis son negativos.</p>
    </>
  );
}
