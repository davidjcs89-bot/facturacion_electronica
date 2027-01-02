import { leerParams, type SP } from '@/lib/params';
import { Cabecera, Vacio } from '@/components/ui';
import { hoyEcuadorISO } from '@/lib/formato';
import { mayor } from '@/lib/libros';
import { sincronizar } from '@/lib/asientos';
import { planCuentas } from '@/lib/contabilidad';
import { NavLibros, conContabilidad, $ } from '../libros/comun';

export const dynamic = 'force-dynamic';
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export default async function Mayor({ searchParams }: { searchParams: SP }) {
  const { e, bloqueo } = await conContabilidad();
  if (bloqueo) return bloqueo;
  const p = await leerParams(searchParams);
  await sincronizar(e);
  const hoy = hoyEcuadorISO();
  const desde = ISO.test(p.desde ?? '') ? p.desde! : hoy.slice(0, 5) + '01-01';
  const hasta = ISO.test(p.hasta ?? '') ? p.hasta! : hoy;
  const cuentas = await planCuentas(e);
  const codigo = (p.c ?? '').split(' ')[0];
  const cuenta = cuentas.find((c) => c.codigo === codigo);
  const m = cuenta ? await mayor(e, cuenta.codigo, desde, hasta) : null;
  return (
    <>
      <Cabecera titulo="Libro mayor" sub="Movimientos y saldo de una cuenta (incluye sus subcuentas)" />
      <NavLibros activo="/contabilidad/mayor" />
      <form className="filtros cb-filtros-mayor">
        <datalist id="cb-cuentas-m">{cuentas.map((c) => <option key={c.codigo} value={`${c.codigo} ${c.nombre}`} />)}</datalist>
        <div className="campo"><label>Cuenta</label><input name="c" list="cb-cuentas-m" defaultValue={cuenta ? `${cuenta.codigo} ${cuenta.nombre}` : ''} placeholder="Escriba código o nombre, ej.: 1010103" /></div>
        <div className="campo"><label>Desde</label><input type="date" name="desde" defaultValue={desde} /></div>
        <div className="campo"><label>Hasta</label><input type="date" name="hasta" defaultValue={hasta} /></div>
        <button className="btn primario">Ver</button>
        {m && <a className="btn" href={`/contabilidad/libros/csv?l=mayor&c=${cuenta!.codigo}&desde=${desde}&hasta=${hasta}`}>Descargar Excel</a>}
      </form>
      {!cuenta ? <div className="card"><Vacio>Elija una cuenta para ver sus movimientos.</Vacio></div> : (
        <div className="card sin-padding"><div className="tabla-wrap"><table className="tabla tarjetas">
          <thead><tr><th>Fecha</th><th>Asiento</th><th>Detalle</th><th className="num">Debe</th><th className="num">Haber</th><th className="num">Saldo</th></tr></thead>
          <tbody>
            <tr className="rep-total"><td colSpan={5} data-r="titulo">Saldo inicial al {desde.split('-').reverse().join('/')}</td><td className="num" data-r="extra">{$(m!.inicial) || '0,00'}</td></tr>
            {m!.movs.map((x, i) => (
              <tr key={i}><td data-r="sub">{x.fecha}</td><td data-r="ocultar">#{x.numero}</td><td data-r="titulo">{x.concepto}{x.codigo !== cuenta.codigo ? <span className="muted chico"> · {x.codigo}</span> : null}</td>
                <td className="num" data-r="extra" data-p="Debe ">{$(x.debe)}</td><td className="num" data-r="extra" data-p="Haber ">{$(x.haber)}</td><td className="num" data-r="estado">{$(x.saldo) || '0,00'}</td></tr>))}
            <tr className="rep-total"><td colSpan={3} data-r="titulo">Saldo final</td><td className="num" data-r="ocultar">{$(m!.movs.reduce((a, x) => a + x.debe, 0))}</td><td className="num" data-r="ocultar">{$(m!.movs.reduce((a, x) => a + x.haber, 0))}</td><td className="num" data-r="extra">{$(m!.final) || '0,00'}</td></tr>
          </tbody></table></div></div>
      )}
    </>
  );
}
