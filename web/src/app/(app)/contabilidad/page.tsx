import Link from 'next/link';
import { requerirEmisor } from '@/lib/auth';
import { leerParams, type SP } from '@/lib/params';
import { Cabecera, Vacio } from '@/components/ui';
import { money, hoyEcuadorISO } from '@/lib/formato';
import { resumen, porCobrar, porPagar, listaGastos, categorias, anual, INICIO_COBROS, estadoContabilidad, planCuentas, cuentasDeCategorias, CONT } from '@/lib/contabilidad';
import { MESES, MESES_CORTOS, aniosConVentas, variacion } from '@/lib/reportes';
import { NuevoGasto, RegistrarCobro, RegistrarPago } from './Ventanas';
import { anularGasto } from './actions';
import { PlanCuentas, CuentasCategorias, Solicitud } from './Plan';

const TABS = [['resumen', 'Resumen'], ['gastos', 'Gastos'], ['cobrar', 'Por cobrar'], ['pagar', 'Por pagar'], ['anual', 'Reporte anual'], ['plan', 'Plan de cuentas']] as const;
const $ = (n: number) => `$${money(n)}`;
const ultimo = (a: number, m: number) => new Date(Date.UTC(a, m, 0)).getUTCDate();

export default async function Contabilidad({ searchParams }: { searchParams: SP }) {
  const s = await requerirEmisor();
  const e = s.emisorId;
  const est = await estadoContabilidad(e);
  if (est.estado !== CONT.ACTIVA) return (
    <>
      <Cabecera titulo="Contabilidad" sub="Ingresos y gastos, por cobrar, por pagar y plan de cuentas" />
      <Solicitud estado={est.estado} fecha={est.fecha} motivo={est.motivo} />
    </>
  );
  const p = await leerParams(searchParams);
  const t = (TABS.find(([k]) => k === p.t)?.[0] ?? 'resumen') as (typeof TABS)[number][0];
  const hoy = hoyEcuadorISO();
  const [ha, hm] = hoy.split('-').map(Number);
  const anio = Number(p.anio) || ha;
  const mes = Number(p.m) || (anio === ha ? hm : 12);
  return (
    <>
      <Cabecera titulo={t === 'plan' ? 'Plan de cuentas' : 'Ingresos y gastos'} sub="Registro de ingresos, gastos, cobros y pagos de la empresa">
        {t === 'gastos' && <NuevoGasto categorias={await categorias(e)} />}
      </Cabecera>
      <nav className="cb-tabs">
        {TABS.map(([k, n]) => <Link key={k} href={k === 'resumen' ? '/contabilidad' : `/contabilidad?t=${k}`} className={t === k ? 'on' : ''}>{n}</Link>)}
      </nav>
      {t === 'resumen' && <Resumen e={e} anio={anio} mes={mes} hoy={hoy} />}
      {t === 'gastos' && <Gastos e={e} p={p} hoy={hoy} />}
      {t === 'cobrar' && <Cobrar e={e} />}
      {t === 'pagar' && <Pagar e={e} />}
      {t === 'anual' && <Anual e={e} anio={anio} hoy={hoy} />}
      {t === 'plan' && <Plan e={e} />}
    </>
  );
}

async function Resumen({ e, anio, mes, hoy }: { e: number; anio: number; mes: number; hoy: string }) {
  const actual = `${anio}-${String(mes).padStart(2, '0')}`;
  const esActual = hoy.startsWith(actual);
  const desde = `${actual}-01`;
  const hasta = esActual ? hoy : `${actual}-${ultimo(anio, mes)}`;
  const dia = Number(hasta.slice(8));
  const antD = `${anio - 1}-${String(mes).padStart(2, '0')}`;
  const [r, ant, anios] = await Promise.all([
    resumen(e, desde, hasta),
    resumen(e, `${antD}-01`, `${antD}-${String(Math.min(dia, ultimo(anio - 1, mes))).padStart(2, '0')}`),
    aniosConVentas(e),
  ]);
  const gastos = r.compras + r.gastos;
  const res = r.ingresos - gastos;
  const resAnt = ant.ingresos - ant.compras - ant.gastos;
  const v = variacion(res, resAnt);
  return (
    <>
      <form className="filtros rep-filtros">
        <div className="campo"><label>Mes</label><select name="m" defaultValue={mes}>{MESES.map((n, i) => <option key={n} value={i + 1}>{n[0].toUpperCase() + n.slice(1)}</option>)}</select></div>
        <div className="campo"><label>Año</label><select name="anio" defaultValue={anio}>{anios.map((y) => <option key={y}>{y}</option>)}</select></div>
        <button className="btn primario">Ver</button>
      </form>
      <div className="cb-kpis">
        <div className="card"><span className="muted chico">Ingresos</span><strong className="cb-verde">{$(r.ingresos)}</strong><span className="muted chico">ventas − notas de crédito, sin IVA</span></div>
        <div className="card"><span className="muted chico">Gastos</span><strong className="cb-rojo">{$(gastos)}</strong><span className="muted chico">compras + gastos sin factura, sin IVA</span></div>
        <div className="card"><span className="muted chico">Resultado{esActual ? ' (hasta hoy)' : ''}</span><strong>{$(res)}</strong>
          {v != null && <span className="chico" style={{ color: v >= 0 ? 'var(--ok)' : 'var(--danger)' }}>{v >= 0 ? '▲' : '▼'} {Math.abs(v)} % vs {MESES_CORTOS[mes - 1]}. {anio - 1}</span>}</div>
      </div>
      <div className="cb-dos">
        <div className="card"><h2>Gastos por categoría</h2>
          {r.por_categoria.length ? r.por_categoria.map((c) => <div key={c.nombre} className="cb-fila"><span>{c.nombre}</span><b>{$(c.valor)}</b></div>)
            : <p className="muted chico">Sin gastos en el mes. <Link href="/contabilidad?t=gastos">Registrar un gasto</Link></p>}
        </div>
        <div className="card"><h2>Pendiente y referencial</h2>
          <div className="cb-fila"><Link href="/contabilidad?t=cobrar">Por cobrar a clientes<br /><span className="muted chico">{r.n_cobrar} facturas a crédito</span></Link><b>{$(r.por_cobrar)}</b></div>
          <div className="cb-fila"><Link href="/contabilidad?t=pagar">Por pagar<br /><span className="muted chico">{r.n_pagar} compras y gastos</span></Link><b>{$(r.por_pagar)}</b></div>
          <div className="cb-fila"><span>IVA cobrado − IVA pagado<br /><span className="muted chico">{$(r.iva_cobrado)} − {$(r.iva_pagado)} · referencial</span></span><b>{$(r.iva_cobrado - r.iva_pagado)}</b></div>
        </div>
      </div>
      <p className="muted chico">Es un registro de apoyo para sus declaraciones. Revíselo con su contador.</p>
    </>
  );
}

async function Gastos({ e, p, hoy }: { e: number; p: Record<string, string | undefined>; hoy: string }) {
  const per = p.per ?? 'mes';
  const [a, m] = hoy.split('-').map(Number);
  const r = per === 'anterior' ? { d: `${m === 1 ? a - 1 : a}-${String(m === 1 ? 12 : m - 1).padStart(2, '0')}-01`, h: '' } : per === 'anio' ? { d: `${a}-01-01`, h: hoy } : { d: hoy.slice(0, 8) + '01', h: hoy };
  if (per === 'anterior') { const [ya, ym] = r.d.split('-').map(Number); r.h = `${r.d.slice(0, 8)}${ultimo(ya, ym)}`; }
  const lista = await listaGastos(e, r.d, r.h);
  const total = lista.reduce((x, g) => x + g.valor, 0);
  return (
    <>
      <div className="cb-chips" style={{ marginBottom: 10 }}>
        {[['mes', 'Este mes'], ['anterior', 'Mes anterior'], ['anio', 'Este año']].map(([k, n]) => <Link key={k} href={`/contabilidad?t=gastos&per=${k}`} className={`cb-chip${per === k ? ' on' : ''}`}>{n}</Link>)}
      </div>
      <div className="alerta info">Las <b>compras</b> (con factura o XML) ya se cuentan como gasto. Aquí registra lo que <b>no tiene factura</b>: arriendo, sueldos, servicios. Total del periodo: <b>{$(total)}</b> sin IVA.</div>
      <div className="card sin-padding">
        {lista.length === 0 ? <Vacio>No hay gastos en el periodo.</Vacio> : lista.map((g) => (
          <div key={`${g.tipo}-${g.id}`} className="cb-mov">
            <div><b>{g.detalle}</b> <span className="cb-cat">{g.categoria}</span>{g.por_pagar && <span className="cb-cat cb-pend">Por pagar</span>}
              <div className="muted chico">{g.fecha} · {g.forma}</div></div>
            <div className="cb-der"><b>{$(g.valor)}</b>
              {g.tipo === 'gasto'
                ? <form action={anularGasto}><input type="hidden" name="id" value={g.id} /><button className="btn chico peligro">Anular</button></form>
                : <Link className="btn chico" href={`/compras/${g.id}`}>Ver</Link>}</div>
          </div>
        ))}
      </div>
    </>
  );
}

async function Cobrar({ e }: { e: number }) {
  const lista = await porCobrar(e);
  const total = lista.reduce((x, c) => x + c.saldo, 0);
  return (
    <>
      <div className="alerta info">Facturas autorizadas desde el {INICIO_COBROS.split('-').reverse().join('/')} con <b>plazo</b> en la forma de pago (venta a crédito). Total por cobrar: <b>{$(total)}</b>.</div>
      <div className="card sin-padding">
        {lista.length === 0 ? <Vacio>No hay facturas por cobrar. Para una venta a crédito, ponga el plazo en la forma de pago de la factura.</Vacio> : lista.map((c) => (
          <div key={c.id} className="cb-mov">
            <div><b>{c.cliente}</b><div className="muted chico"><Link href={`/facturas/${c.id}`}>{c.numero}</Link> · {c.fecha} · vence {c.vence}{c.vencida ? <span className="cb-rojo"> · vencida hace {c.vencida} días</span> : null}</div>
              {c.cobrado > 0 && <div className="muted chico">Abonado {$(c.cobrado)} de {$(c.credito)}</div>}</div>
            <div className="cb-der"><b>{$(c.saldo)}</b><RegistrarCobro id={c.id} texto={`${c.cliente} · ${c.numero}`} saldo={c.saldo} /></div>
          </div>
        ))}
      </div>
    </>
  );
}

async function Pagar({ e }: { e: number }) {
  const lista = await porPagar(e);
  const total = lista.reduce((x, c) => x + c.saldo, 0);
  return (
    <>
      <div className="alerta info">Compras marcadas «por pagar» y gastos con forma de pago «Por pagar». Total: <b>{$(total)}</b>.</div>
      <div className="card sin-padding">
        {lista.length === 0 ? <Vacio>No hay nada por pagar.</Vacio> : lista.map((x) => (
          <div key={`${x.tipo}-${x.id}`} className="cb-mov">
            <div><b>{x.proveedor || x.detalle}</b><div className="muted chico">{x.detalle} · {x.fecha}{x.pagado > 0 ? ` · pagado ${$(x.pagado)} de ${$(x.total)}` : ''}</div></div>
            <div className="cb-der"><b>{$(x.saldo)}</b><RegistrarPago tipo={x.tipo} id={x.id} texto={`${x.proveedor || ''} ${x.detalle}`.trim()} saldo={x.saldo} /></div>
          </div>
        ))}
      </div>
    </>
  );
}

async function Anual({ e, anio, hoy }: { e: number; anio: number; hoy: string }) {
  const [filas, anios] = await Promise.all([anual(e, anio), aniosConVentas(e)]);
  const max = Math.max(1, ...filas.map((f) => Math.max(f.ingresos, f.gastos)));
  const ti = filas.reduce((a, f) => a + f.ingresos, 0), tg = filas.reduce((a, f) => a + f.gastos, 0);
  return (
    <>
      <form className="filtros rep-filtros">
        <input type="hidden" name="t" value="anual" />
        <div className="campo"><label>Año</label><select name="anio" defaultValue={anio}>{anios.map((y) => <option key={y}>{y}</option>)}</select></div>
        <button className="btn primario">Ver</button>
        <a className="btn" href={`/contabilidad/csv?anio=${anio}`}>Descargar Excel</a>
      </form>
      <div className="card">
        <div className="rep-leyenda"><span><i className="cb-ing" />Ingresos</span><span><i className="cb-gas" />Gastos</span></div>
        <div className="rep-barras">{filas.map((f, i) => (
          <div key={i} className="rep-mes" title={`${MESES[i]}: ingresos ${$(f.ingresos)} · gastos ${$(f.gastos)}`}>
            <span className="rep-pareja"><i className="cb-ing" style={{ height: `${(Math.max(f.ingresos, 0) / max) * 100}%` }} /><i className="cb-gas" style={{ height: `${(f.gastos / max) * 100}%` }} /></span>
            <small>{MESES_CORTOS[i]}</small></div>))}</div>
      </div>
      <div className="card sin-padding"><div className="tabla-wrap"><table className="tabla rep-resumen">
        <thead><tr><th>Mes</th><th className="num">Ingresos</th><th className="num">Gastos</th><th className="num">Resultado</th></tr></thead>
        <tbody>{filas.map((f, i) => (
          <tr key={i}><td>{MESES[i][0].toUpperCase() + MESES[i].slice(1)}</td><td className="num">{$(f.ingresos)}</td><td className="num">{$(f.gastos)}</td><td className="num">{$(f.ingresos - f.gastos)}</td></tr>))}
          <tr className="rep-total"><td>Total {anio}</td><td className="num">{$(ti)}</td><td className="num">{$(tg)}</td><td className="num">{$(ti - tg)}</td></tr>
        </tbody></table></div></div>
      <p className="muted chico">Base para la declaración anual del impuesto a la renta o del RIMPE{anio === Number(hoy.slice(0, 4)) ? ' (año en curso)' : ''}. Revísela con su contador.</p>
    </>
  );
}

async function Plan({ e }: { e: number }) {
  const [cuentas, cats] = await Promise.all([planCuentas(e), cuentasDeCategorias(e)]);
  return (
    <>
      <div className="alerta info">Base: plan de cuentas de la <b>Superintendencia de Compañías, Valores y Seguros</b> (archivo oficial del 20/01/2023, {cuentas.filter((c) => !c.propia).length} cuentas). Puede agregar subcuentas propias debajo de cualquier cuenta.</div>
      <PlanCuentas cuentas={cuentas} />
      <CuentasCategorias filas={cats} cuentas={cuentas} />
    </>
  );
}
