import Link from 'next/link';
import { requerirEmisor } from '@/lib/auth';
import { leerParams, type SP } from '@/lib/params';
import { Cabecera, Alerta } from '@/components/ui';
import { Var, Volver, Kpis, $ } from '@/components/reportes';
import { periodosResumen, resumen, aniosConVentas, MESES, type Resumen } from '@/lib/reportes';
import { hoyEcuadorISO, money } from '@/lib/formato';

type Fila = { t: string; k: (r: Resumen) => number; neg?: boolean; total?: boolean; neutro?: boolean };
const SECCIONES: { t: string; filas: Fila[] }[] = [
  { t: 'Ventas', filas: [
    { t: 'Base gravada con IVA', k: (r) => r.base_iva },
    { t: 'Base 0 %', k: (r) => r.base_cero },
    { t: 'No objeto / exento de IVA', k: (r) => r.base_otros },
    { t: 'IVA cobrado', k: (r) => r.iva },
    { t: 'Total facturado', k: (r) => r.fac_total },
    { t: '(−) Notas de crédito', k: (r) => r.nc_total, neg: true, neutro: true },
    { t: 'Ventas netas', k: (r) => r.fac_total - r.nc_total, total: true },
  ] },
  { t: 'IVA de notas de crédito', filas: [{ t: 'IVA devuelto', k: (r) => r.nc_iva, neutro: true }] },
  { t: 'Compras', filas: [
    { t: 'Base (sin impuestos)', k: (r) => r.com_base, neutro: true },
    { t: 'IVA pagado', k: (r) => r.com_iva, neutro: true },
    { t: 'Total compras', k: (r) => r.com_total, neutro: true, total: true },
  ] },
  { t: 'Retenciones emitidas', filas: [
    { t: 'Renta', k: (r) => r.ret_renta, neutro: true },
    { t: 'IVA', k: (r) => r.ret_iva, neutro: true },
  ] },
];

export default async function ResumenMes({ searchParams }: { searchParams: SP }) {
  const s = await requerirEmisor();
  const p = await leerParams(searchParams);
  const comp = p.comp === 'mes' ? 'mes' : 'anio';
  const hoy = hoyEcuadorISO();
  const mesPedido = p.anio && p.m ? `${p.anio}-${String(p.m).padStart(2, '0')}` : p.mes;
  const per = periodosResumen(mesPedido, comp);
  const [a, b, anios] = await Promise.all([
    resumen(s.emisorId, per.actual.desde, per.actual.hasta),
    resumen(s.emisorId, per.anterior.desde, per.anterior.hasta),
    aniosConVentas(s.emisorId),
  ]);
  const netoA = a.fac_total - a.nc_total, netoB = b.fac_total - b.nc_total;
  const promA = a.fac_n ? a.fac_total / a.fac_n : 0, promB = b.fac_n ? b.fac_total / b.fac_n : 0;
  const [anioSel, mesSel] = per.mes.split('-').map(Number);
  const dif = (x: number, y: number) => {
    const d = x - y;
    if (!d) return <span className="muted">igual que {per.anterior.corto}</span>;
    return <span style={{ color: d > 0 ? 'var(--ok)' : 'var(--danger)' }}>{d > 0 ? '▲' : '▼'} {Math.abs(d)} {d > 0 ? 'más' : 'menos'}</span>;
  };
  const rangoTxt = (x: { desde: string; hasta: string }) => `del ${Number(x.desde.slice(8))} al ${Number(x.hasta.slice(8))}`;
  const qs = `mes=${per.mes}&comp=${comp}`;
  return (
    <>
      <Volver />
      <Cabecera titulo="Resumen del mes" sub="Solo comprobantes autorizados · sin pruebas">
        <a className="btn" href={`/reportes/csv?tipo=resumen&${qs}`}>Descargar Excel</a>
      </Cabecera>
      <form className="filtros rep-filtros">
        <div className="campo"><label>Mes</label>
          <select name="m" defaultValue={mesSel}>{MESES.map((n, i) => <option key={n} value={i + 1}>{n.charAt(0).toUpperCase() + n.slice(1)}</option>)}</select>
        </div>
        <div className="campo"><label>Año</label>
          <select name="anio" defaultValue={anioSel}>{anios.map((y) => <option key={y} value={y}>{y}</option>)}</select>
        </div>
        <div className="campo rep-ancho"><label>Comparar con</label>
          <select name="comp" defaultValue={comp}>
            <option value="anio">Mismo mes del año anterior</option>
            <option value="mes">Mes anterior</option>
          </select>
        </div>
        <button className="btn primario">Consultar</button>
      </form>
      {per.esActual && (
        <Alerta tipo="info">El mes está en curso: se comparan los mismos días ({rangoTxt(per.actual)}) de {per.actual.titulo} y {per.anterior.titulo}.</Alerta>
      )}
      {hoy.slice(0, 7) < per.mes && <Alerta tipo="aviso">Ese mes aún no llega.</Alerta>}
      <Kpis items={[
        { t: 'Ventas netas', v: $(netoA), sub: <><Var a={netoA} b={netoB} /> vs {per.anterior.corto}</> },
        { t: 'Facturas', v: a.fac_n.toLocaleString('es-EC'), sub: dif(a.fac_n, b.fac_n) },
        { t: 'Venta promedio', v: $(promA), sub: <Var a={promA} b={promB} /> },
        { t: 'Clientes atendidos', v: a.clientes.toLocaleString('es-EC'), sub: dif(a.clientes, b.clientes) },
      ]} />
      <div className="card sin-padding">
        <div className="tabla-wrap">
          <table className="tabla rep-resumen">
            <thead><tr><th></th><th className="num">{per.actual.corto}</th><th className="num">{per.anterior.corto}</th><th className="num">Var.</th></tr></thead>
            <tbody>
              {SECCIONES.map((sec) => (
                <Seccion key={sec.t} titulo={sec.t} filas={sec.filas} a={a} b={b} />
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <p className="muted chico">
        {per.actual.titulo.charAt(0).toUpperCase() + per.actual.titulo.slice(1)} ({rangoTxt(per.actual)}): {a.fac_n} facturas, {a.nc_n} notas de crédito, {a.com_n} compras y {a.ret_n} retenciones.
        {' '}{per.anterior.titulo.charAt(0).toUpperCase() + per.anterior.titulo.slice(1)} ({rangoTxt(per.anterior)}): {b.fac_n} facturas por ${money(b.fac_total)}.
      </p>
      <Alerta tipo="info">Sirve de apoyo para su declaración de IVA. Revíselo con su contador antes de declarar. Las compras son las registradas en el sistema.</Alerta>
      <p><Link href={`/reportes/anual?anio=${anioSel}`}>Ver comparativo de todo el año ›</Link></p>
    </>
  );
}

function Seccion({ titulo, filas, a, b }: { titulo: string; filas: Fila[]; a: Resumen; b: Resumen }) {
  return (
    <>
      <tr className="rep-sec"><td colSpan={4}>{titulo}</td></tr>
      {filas.map((f) => {
        const x = f.k(a), y = f.k(b);
        return (
          <tr key={f.t} className={f.total ? 'rep-total' : undefined}>
            <td>{f.t}</td>
            <td className="num">{f.neg && x ? '−' : ''}{$(x)}</td>
            <td className="num">{f.neg && y ? '−' : ''}{$(y)}</td>
            <td className="num">{x || y ? <Var a={x} b={y} neutro={f.neutro} /> : <span className="muted">—</span>}</td>
          </tr>
        );
      })}
    </>
  );
}
