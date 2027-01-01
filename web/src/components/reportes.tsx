import Link from 'next/link';
import { money } from '@/lib/formato';
import { variacion } from '@/lib/reportes';
import { Alerta } from '@/components/ui';

/** ▲ 12 % / ▼ 5 % en verde o rojo. «neutro»: para compras y retenciones, subir no es bueno ni malo (gris). */
export function Var({ a, b, neutro }: { a: number; b: number; neutro?: boolean }) {
  const v = variacion(a, b);
  if (v == null) return <span className="muted">{a ? 'nuevo' : '—'}</span>;
  const color = neutro ? 'var(--muted)' : v >= 0 ? 'var(--ok)' : 'var(--danger)';
  return <span style={{ color, whiteSpace: 'nowrap' }}>{v >= 0 ? '▲' : '▼'} {Math.abs(v)} %</span>;
}

export function Volver() {
  return <Link href="/reportes" className="rep-volver">‹ Reportes</Link>;
}

export function Kpis({ items }: { items: { t: string; v: string; sub?: React.ReactNode }[] }) {
  return (
    <div className="rep-kpis">
      {items.map((k) => (
        <div key={k.t} className="card"><span className="muted chico">{k.t}</span><strong>{k.v}</strong>{k.sub && <span className="chico">{k.sub}</span>}</div>
      ))}
    </div>
  );
}

/** Filtros de periodo comunes: Desde | Hasta, búsqueda y campos extra */
export function FiltrosPeriodo({ desde, hasta, q, placeholder, children }: {
  desde: string; hasta: string; q?: string; placeholder?: string; children?: React.ReactNode;
}) {
  return (
    <form className="filtros rep-filtros">
      <div className="campo"><label>Desde</label><input type="date" name="desde" defaultValue={desde} /></div>
      <div className="campo"><label>Hasta</label><input type="date" name="hasta" defaultValue={hasta} /></div>
      {placeholder != null && <div className="campo rep-ancho"><label>Buscar</label><input name="q" defaultValue={q} placeholder={placeholder} /></div>}
      {children}
      <button className="btn primario">Consultar</button>
    </form>
  );
}

export const $ = (n: number) => `$${money(n)}`;

export function Tope({ n, tope }: { n: number; tope: number }) {
  if (n <= tope) return null;
  return <Alerta tipo="aviso">Se muestran los primeros {tope.toLocaleString('es-EC')} registros. Reduzca el periodo para ver todos.</Alerta>;
}
