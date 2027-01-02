import Link from 'next/link';
import { leerParams, type SP } from '@/lib/params';
import { Cabecera, Vacio } from '@/components/ui';
import { hoyEcuadorISO } from '@/lib/formato';
import { sql } from '@/lib/db';
import { diario } from '@/lib/libros';
import { sincronizar, alertasCosto, desdeContable } from '@/lib/asientos';
import { planCuentas } from '@/lib/contabilidad';
import { NavLibros, conContabilidad, ORIGENES, $ } from '../libros/comun';
import { AsientoManual } from '../libros/AsientoManual';
import { eliminarAsientoManual } from '../libros/actions';

export const dynamic = 'force-dynamic';
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export default async function Diario({ searchParams }: { searchParams: SP }) {
  const { e, bloqueo } = await conContabilidad();
  if (bloqueo) return bloqueo;
  const p = await leerParams(searchParams);
  await sincronizar(e);
  const hoy = hoyEcuadorISO();
  const [ult] = await sql<{ f: string | null }[]>`select to_char(max(fecha), 'YYYY-MM-DD') f from asiento where id_emisor = ${e}`;
  const ref = ult?.f ?? hoy;
  const desde = ISO.test(p.desde ?? '') ? p.desde! : ref.slice(0, 8) + '01';
  const hasta = ISO.test(p.hasta ?? '') ? p.hasta! : ref;
  const origen = p.o && ORIGENES[p.o] ? p.o : '';
  const q = (p.q ?? '').trim();
  const [lista, alertas, cuentas, inicio] = await Promise.all([diario(e, desde, hasta, origen, q), alertasCosto(e), planCuentas(e), desdeContable(e)]);
  return (
    <>
      <Cabecera titulo="Libro diario" sub={`Asientos automáticos desde el ${inicio?.split('-').reverse().join('/') ?? '—'} y asientos manuales del contador`}>
        <AsientoManual cuentas={cuentas} hoy={hoy} />
      </Cabecera>
      <NavLibros activo="/contabilidad/diario" />
      {(alertas.sinCosto > 0 || alertas.negativos > 0) && (
        <div className="alerta aviso">
          <b>Corrija para que el costo de ventas sea correcto:</b>{' '}
          {alertas.sinCosto > 0 && <Link href="/contabilidad/cuentas#sin-costo">{alertas.sinCosto} artículos vendidos sin costo</Link>}
          {alertas.sinCosto > 0 && alertas.negativos > 0 && ' · '}
          {alertas.negativos > 0 && <Link href="/inventario-revision">{alertas.negativos} artículos con existencia negativa</Link>}
          . Después use «Reprocesar» en Cuentas de los asientos.
        </div>
      )}
      <form className="filtros cb-filtros-diario">
        <div className="campo"><label>Desde</label><input type="date" name="desde" defaultValue={desde} /></div>
        <div className="campo"><label>Hasta</label><input type="date" name="hasta" defaultValue={hasta} /></div>
        <div className="campo"><label>Origen</label><select name="o" defaultValue={origen}><option value="">Todos</option>{Object.entries(ORIGENES).map(([k, [t]]) => <option key={k} value={k}>{t}</option>)}</select></div>
        <div className="campo"><label>Buscar</label><input name="q" defaultValue={q} placeholder="Número, cliente o código de cuenta" /></div>
        <button className="btn primario">Ver</button>
      </form>
      <div className="alerta info">Los asientos automáticos se crean solos al autorizar o guardar cada documento y se quitan si el documento se anula. No se editan: para corregir, haga un asiento manual de ajuste.</div>
      <div className="card sin-padding">
        {lista.length === 0 ? <Vacio>No hay asientos en el periodo.</Vacio> : lista.map((a) => (
          <details key={a.id} className="cb-as">
            <summary>
              <div><b>#{a.numero}</b> · {a.fecha} <span className={`cb-cat ${ORIGENES[a.origen]?.[1] ?? ''}`}>{a.clase ?? ORIGENES[a.origen]?.[0] ?? a.origen}</span>
                <div className="chico">{a.concepto}</div></div>
              <b className="num">{$(a.total)}</b>
            </summary>
            <div className="tabla-wrap"><table className="tabla cb-as-tabla">
              <thead><tr><th>Cuenta</th><th className="num">Debe</th><th className="num">Haber</th></tr></thead>
              <tbody>{a.lineas.map((l, i) => (
                <tr key={i}><td><code>{l.codigo}</code> {l.nombre ?? ''}{l.detalle ? <span className="muted chico"> · {l.detalle}</span> : null}</td><td className="num">{$(l.debe)}</td><td className="num">{$(l.haber)}</td></tr>))}
              </tbody></table></div>
            {a.tipo === 'manual' && <form action={eliminarAsientoManual} className="cb-as-pie"><input type="hidden" name="id" value={a.id} /><button className="btn chico peligro">Eliminar asiento manual</button></form>}
          </details>
        ))}
      </div>
      {lista.length >= 500 && <p className="muted chico">Se muestran los 500 más recientes del periodo. Reduzca las fechas para ver el resto.</p>}
    </>
  );
}
