import Link from 'next/link';
import { notFound } from 'next/navigation';
import { leerParams, type SP } from '@/lib/params';
import { Cabecera, Vacio, Alerta } from '@/components/ui';
import { sql } from '@/lib/db';
import { money, hoyEcuadorISO } from '@/lib/formato';
import { candidatos, sugerir } from '@/lib/conciliacion';
import { categorias, porCobrar } from '@/lib/contabilidad';
import { conContabilidad } from '../../contabilidad/libros/comun';
import { conciliar, cambiarEstado, crearGastoDesdeMov, cobroDesdeMov } from '../actions';

export const dynamic = 'force-dynamic';
const sumaDias = (f: string, d: number) => { const x = new Date(f + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + d); return x.toISOString().slice(0, 10); };

export default async function Cruce({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const { e, bloqueo } = await conContabilidad();
  if (bloqueo) return bloqueo;
  const id = Number((await params).id) || 0;
  const p = await leerParams(searchParams);
  const [cta] = await sql<{ nombre: string }[]>`select nombre from cuenta_bancaria where id = ${id} and id_emisor = ${e}`;
  if (!cta) notFound();
  const mes = /^\d{4}-\d{2}$/.test(p.mes ?? '') ? p.mes! : hoyEcuadorISO().slice(0, 7);
  const desde = `${mes}-01`, hasta = sumaDias(`${sumaDias(desde, 32).slice(0, 7)}-01`, -1);
  const f = p.f === 'ok' ? 'ok' : p.f === 'todos' ? 'todos' : 'pend';
  const movs = await sql<{ id: number; fecha: string; fechaTxt: string; detalle: string; valor: number; estado: string; origen: string | null; id_origen: number | null }[]>`
    select id, to_char(fecha, 'YYYY-MM-DD') fecha, to_char(fecha, 'DD/MM') "fechaTxt", detalle, valor::float valor, estado, origen, id_origen
    from extracto_mov where id_cuenta = ${id} and fecha between ${desde}::date and ${hasta}::date order by fecha, id`;
  const cands = await candidatos(e, sumaDias(desde, -10), sumaDias(hasta, 10));
  const pend = movs.filter((m) => m.estado === 'pendiente');
  const sug = sugerir(pend, cands);
  const textoDe = new Map((await sql<{ k: string; t: string }[]>`
    select 'cobro:' || x.id k, 'Cobro factura ' || f.numero t from cobro x join factura f on f.id = x.id_factura where x.id_emisor = ${e}
    union all select 'factura:' || f.id, 'Factura ' || f.numero from factura f where f.id in (select id_origen from extracto_mov where id_cuenta = ${id} and origen = 'factura')
    union all select 'gasto:' || g.id, 'Gasto: ' || g.detalle from gasto g where g.id in (select id_origen from extracto_mov where id_cuenta = ${id} and origen = 'gasto')
    union all select 'compra:' || k.id, 'Compra ' || k.numero from compra k where k.id in (select id_origen from extracto_mov where id_cuenta = ${id} and origen = 'compra')
    union all select 'pago:' || x.id, 'Pago ' || x.valor from pago x where x.id in (select id_origen from extracto_mov where id_cuenta = ${id} and origen = 'pago')`).map((r) => [r.k, r.t]));
  const [cats, cobrar] = await Promise.all([categorias(e), porCobrar(e)]);
  const lista = movs.filter((m) => (f === 'pend' ? m.estado === 'pendiente' : f === 'ok' ? m.estado !== 'pendiente' : true));
  const ok = movs.filter((m) => m.estado === 'conciliado').length;
  const porRevisar = pend.reduce((a, m) => a + m.valor, 0);
  const q = (x: string) => `/conciliacion/${id}?mes=${mes}&f=${x}`;
  return (
    <>
      <Cabecera titulo={`Conciliación · ${cta.nombre}`} sub="La app sugiere la pareja de cada movimiento por valor y fecha; usted confirma.">
        <Link className="btn" href="/conciliacion">Subir otro estado</Link>
      </Cabecera>
      {p.cargados && <Alerta tipo="ok">Se cargaron {p.cargados} movimientos nuevos{Number(p.repetidos) ? ` (${p.repetidos} ya estaban y no se repitieron)` : ''}.</Alerta>}
      <form className="filtros rep-filtros"><div className="campo"><label>Mes</label><input type="month" name="mes" defaultValue={mes} /></div><input type="hidden" name="f" value={f} /><button className="btn primario">Ver</button></form>
      <div className="cb-kpis cb-kpis4">
        <div className="card"><span className="muted chico">Movimientos</span><strong>{movs.length}</strong></div>
        <div className="card"><span className="muted chico">Conciliados</span><strong className="cb-verde">{ok}</strong></div>
        <div className="card"><span className="muted chico">Por revisar</span><strong>{pend.length}</strong><span className="muted chico">{sug.size} con sugerencia</span></div>
        <div className="card"><span className="muted chico">Monto por revisar</span><strong className={porRevisar ? 'cb-rojo' : ''}>{money(porRevisar)}</strong></div>
      </div>
      <nav className="cb-tabs"><Link href={q('pend')} className={f === 'pend' ? 'on' : ''}>Por revisar</Link><Link href={q('ok')} className={f === 'ok' ? 'on' : ''}>Conciliados e ignorados</Link><Link href={q('todos')} className={f === 'todos' ? 'on' : ''}>Todos</Link></nav>
      <div className="card sin-padding">
        {lista.length === 0 ? <Vacio>{f === 'pend' ? 'No hay movimientos por revisar en el mes. ✔' : 'Nada aquí.'}</Vacio> : lista.map((m) => {
          const s = sug.get(m.id);
          const otros = cands.filter((c) => Math.sign(c.valor) === Math.sign(m.valor) && (!s || c.origen !== s.origen || c.id !== s.id))
            .sort((a, b) => Math.abs(Math.abs(a.valor) - Math.abs(m.valor)) - Math.abs(Math.abs(b.valor) - Math.abs(m.valor))).slice(0, 25);
          return (
            <div key={m.id} className="cb-conc">
              <span className="chico">{m.fechaTxt}</span>
              <span className="cb-conc-det">{m.detalle}</span>
              <b className={`num ${m.valor > 0 ? 'cb-verde' : 'cb-rojo'}`}>{m.valor > 0 ? '+' : '−'}{money(Math.abs(m.valor))}</b>
              <div>
                {m.estado === 'conciliado' ? (<>
                  <div className="cb-sug ok">✔ {textoDe.get(`${m.origen}:${m.id_origen}`) ?? `${m.origen} #${m.id_origen}`}</div>
                  <form action={cambiarEstado} className="cb-acc"><input type="hidden" name="id" value={m.id} /><button className="btn chico">Deshacer</button></form>
                </>) : m.estado === 'ignorado' ? (<>
                  <div className="cb-sug">Ignorado</div>
                  <form action={cambiarEstado} className="cb-acc"><input type="hidden" name="id" value={m.id} /><button className="btn chico">Volver a revisar</button></form>
                </>) : (<>
                  {s ? <div className="cb-sug">Sugerido: {s.texto} · {money(Math.abs(s.valor))} · {s.fecha.split('-').reverse().join('/')}</div>
                    : <div className="cb-sug no">⚠ Sin pareja con el mismo valor en la app</div>}
                  <div className="cb-acc">
                    {s && <form action={conciliar}><input type="hidden" name="id" value={m.id} /><input type="hidden" name="pareja" value={`${s.origen}:${s.id}`} /><button className="btn chico primario">Confirmar</button></form>}
                    {otros.length > 0 && <form action={conciliar} className="cb-elegir"><input type="hidden" name="id" value={m.id} />
                      <select name="pareja" defaultValue="" aria-label="Elegir otro"><option value="" disabled>{s ? 'Elegir otro…' : 'Elegir de la app…'}</option>{otros.map((c) => <option key={`${c.origen}:${c.id}`} value={`${c.origen}:${c.id}`}>{c.texto} · {money(Math.abs(c.valor))} · {c.fecha.split('-').reverse().join('/')}</option>)}</select>
                      <button className="btn chico">Unir</button></form>}
                    {m.valor < 0 && <form action={crearGastoDesdeMov} className="cb-elegir"><input type="hidden" name="id" value={m.id} />
                      <select name="id_categoria" defaultValue={cats.find((c) => c.nombre === 'Otros')?.id ?? cats[0]?.id} aria-label="Categoría">{cats.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select>
                      <button className="btn chico">Crear gasto</button></form>}
                    {m.valor > 0 && cobrar.some((c) => c.saldo + 0.004 >= m.valor) && <form action={cobroDesdeMov} className="cb-elegir"><input type="hidden" name="id" value={m.id} />
                      <select name="id_factura" defaultValue="" aria-label="Factura"><option value="" disabled>Registrar cobro de…</option>{cobrar.filter((c) => c.saldo + 0.004 >= m.valor).map((c) => <option key={c.id} value={c.id}>{c.numero} · {c.cliente} · saldo {money(c.saldo)}</option>)}</select>
                      <button className="btn chico">Registrar cobro</button></form>}
                    <form action={cambiarEstado}><input type="hidden" name="id" value={m.id} /><input type="hidden" name="estado" value="ignorado" /><button className="btn chico">Ignorar</button></form>
                  </div>
                </>)}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
