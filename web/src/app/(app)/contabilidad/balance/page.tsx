import { leerParams, type SP } from '@/lib/params';
import { Cabecera, Vacio } from '@/components/ui';
import { hoyEcuadorISO } from '@/lib/formato';
import { balance } from '@/lib/libros';
import { sincronizar } from '@/lib/asientos';
import { NavLibros, conContabilidad, $ } from '../libros/comun';

export const dynamic = 'force-dynamic';
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export default async function Balance({ searchParams }: { searchParams: SP }) {
  const { e, bloqueo } = await conContabilidad();
  if (bloqueo) return bloqueo;
  const p = await leerParams(searchParams);
  await sincronizar(e);
  const hoy = hoyEcuadorISO();
  const desde = ISO.test(p.desde ?? '') ? p.desde! : hoy.slice(0, 5) + '01-01';
  const hasta = ISO.test(p.hasta ?? '') ? p.hasta! : hoy;
  const filas = await balance(e, desde, hasta);
  const t = filas.reduce((a, f) => ({ d: a.d + f.debe, h: a.h + f.haber, sd: a.sd + f.deudor, sa: a.sa + f.acreedor }), { d: 0, h: 0, sd: 0, sa: 0 });
  const cuadra = Math.abs(t.d - t.h) < 0.01;
  return (
    <>
      <Cabecera titulo="Balance de comprobación" sub="Sumas y saldos por cuenta. El debe y el haber deben ser iguales." />
      <NavLibros activo="/contabilidad/balance" />
      <form className="filtros rep-filtros">
        <div className="campo"><label>Desde</label><input type="date" name="desde" defaultValue={desde} /></div>
        <div className="campo"><label>Hasta</label><input type="date" name="hasta" defaultValue={hasta} /></div>
        <button className="btn primario">Ver</button>
        <a className="btn" href={`/contabilidad/libros/csv?l=balance&desde=${desde}&hasta=${hasta}`}>Descargar Excel</a>
      </form>
      {filas.length === 0 ? <div className="card"><Vacio>No hay movimientos en el periodo.</Vacio></div> : (
        <>
          <div className="card sin-padding"><div className="tabla-wrap"><table className="tabla tarjetas">
            <thead><tr><th>Código</th><th>Cuenta</th><th className="num">Debe</th><th className="num">Haber</th><th className="num">Saldo deudor</th><th className="num">Saldo acreedor</th></tr></thead>
            <tbody>
              {filas.map((f) => (
                <tr key={f.codigo}><td data-r="sub"><code>{f.codigo}</code></td><td data-r="titulo">{f.nombre}</td>
                  <td className="num" data-r="extra" data-p="Debe ">{$(f.debe)}</td><td className="num" data-r="extra" data-p="Haber ">{$(f.haber)}</td>
                  <td className="num" data-r="estado">{$(f.deudor)}</td><td className="num" data-r="estado">{$(f.acreedor)}</td></tr>))}
              <tr className="rep-total"><td colSpan={2} data-r="titulo">Totales</td><td className="num" data-r="extra" data-p="Debe ">{$(t.d)}</td><td className="num" data-r="extra" data-p="Haber ">{$(t.h)}</td><td className="num" data-r="extra" data-p="Deudor ">{$(t.sd)}</td><td className="num" data-r="extra" data-p="Acreedor ">{$(t.sa)}</td></tr>
            </tbody></table></div></div>
          <div className={`cb-cuadre ${cuadra ? 'ok' : 'mal'}`}><span>Debe {$(t.d)} · Haber {$(t.h)}</span><b>{cuadra ? '✔ El balance cuadra' : 'El balance no cuadra: revise los asientos manuales'}</b></div>
        </>
      )}
    </>
  );
}
