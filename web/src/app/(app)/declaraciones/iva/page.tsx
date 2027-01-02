import Link from 'next/link';
import { requerirEmisor } from '@/lib/auth';
import { leerParams, type SP } from '@/lib/params';
import { Cabecera } from '@/components/ui';
import { hoyEcuadorISO, money } from '@/lib/formato';
import { declaracionIva, rangoPeriodo } from '@/lib/declaraciones';
import { NavDeclaraciones, opcionesPeriodo } from '../Periodo';

export const dynamic = 'force-dynamic';
const $ = (n?: number) => (n == null ? '' : money(n));

export default async function DeclaracionIva({ searchParams }: { searchParams: SP }) {
  const s = await requerirEmisor();
  const p = await leerParams(searchParams);
  const hoy = hoyEcuadorISO();
  const semestral = p.tipo === 'semestral';
  const opciones = opcionesPeriodo(hoy, semestral);
  const periodo = p.p && rangoPeriodo(p.p) && (semestral ? p.p.includes('-S') : !p.p.includes('-S')) ? p.p : opciones[1]?.[0] ?? hoy.slice(0, 7);
  const r = rangoPeriodo(periodo)!;
  const n = (v?: string) => Math.max(0, Math.round((Number(String(v ?? '').replace(',', '.')) || 0) * 100) / 100);
  const s605 = n(p.s605), s606 = n(p.s606);
  const d = await declaracionIva(s.emisorId, r.desde, r.hasta, s605, s606);
  const q = `tipo=${semestral ? 'semestral' : 'mensual'}&p=${periodo}&s605=${s605}&s606=${s606}`;
  return (
    <>
      <Cabecera titulo="Declaración de IVA" sub={`Borrador con los casilleros del formulario del SRI · ${r.texto}. Revíselo con su contador antes de declarar en SRI en Línea.`} />
      <NavDeclaraciones activo="/declaraciones/iva" />
      <nav className="cb-tabs">
        <Link href="/declaraciones/iva" className={!semestral ? 'on' : ''}>Mensual</Link>
        <Link href="/declaraciones/iva?tipo=semestral" className={semestral ? 'on' : ''}>Semestral (RIMPE)</Link>
      </nav>
      <form className="filtros cb-filtros-decl">
        <input type="hidden" name="tipo" value={semestral ? 'semestral' : 'mensual'} />
        <div className="campo"><label>Periodo</label><select name="p" defaultValue={periodo}>{opciones.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></div>
        <div className="campo"><label>605 · saldo crédito adquisiciones anterior</label><input name="s605" inputMode="decimal" defaultValue={s605 || ''} placeholder="0,00" /></div>
        <div className="campo"><label>606 · saldo crédito retenciones anterior</label><input name="s606" inputMode="decimal" defaultValue={s606 || ''} placeholder="0,00" /></div>
        <button className="btn primario">Ver</button>
        <a className="btn" href={`/declaraciones/csv?f=iva&${q}`}>Descargar Excel</a>
      </form>
      {d.avisos.map((a) => <div key={a} className="alerta aviso">⚠ {a}</div>)}
      <div className="card sin-padding cb-decl"><div className="tabla-wrap"><table className="tabla">
        <thead><tr><th>Cas.</th><th>Concepto</th><th className="num">Bruto</th><th className="num">Neto</th><th className="num">Impuesto</th></tr></thead>
        <tbody>{d.filas.map((f, i) => f.seccion ? <tr key={i} className="cb-sec"><td /><td colSpan={4}>{f.texto}</td></tr> : (
          <tr key={i} className={f.total ? 'rep-total' : ''}><td className="cb-cas">{f.c}</td>
            <td>{f.texto}{f.enlace && <> · <Link className="chico" href={f.enlace.href}>{f.enlace.texto}</Link></>}</td>
            <td className="num">{$(f.bruto)}</td><td className="num">{$(f.neto)}</td><td className="num">{$(f.impuesto)}</td></tr>))}
        </tbody></table></div></div>
      <p className="muted chico">Borrador de apoyo: los casilleros 605 y 606 dependen de su declaración anterior y se ingresan arriba. Las ventas netas restan las notas de crédito del periodo. Confirme los valores con su contador y con el formulario vigente del SRI.</p>
    </>
  );
}
