import Link from 'next/link';
import { Cabecera, Vacio } from '@/components/ui';
import { sql } from '@/lib/db';
import { conContabilidad } from '../contabilidad/libros/comun';
import { SubirExtracto } from './Subir';

export const dynamic = 'force-dynamic';

export default async function Conciliacion() {
  const { e, bloqueo } = await conContabilidad();
  if (bloqueo) return bloqueo;
  const cuentas = await sql<{ id: number; nombre: string; movs: number; pend: number; ultimo: string | null; mes: string | null }[]>`
    select c.id, c.nombre, count(m.id)::int movs, count(m.id) filter (where m.estado = 'pendiente')::int pend,
      to_char(max(m.fecha), 'DD/MM/YYYY') ultimo, to_char(max(m.fecha), 'YYYY-MM') mes
    from cuenta_bancaria c left join extracto_mov m on m.id_cuenta = c.id
    where c.id_emisor = ${e} and c.activa group by c.id, c.nombre order by c.nombre`;
  return (
    <>
      <Cabecera titulo="Conciliación bancaria" sub="Suba el estado de cuenta del banco y la app lo cruza con cobros, pagos, compras y gastos. La app sugiere; usted confirma." />
      <SubirExtracto cuentas={cuentas.map((c) => ({ id: c.id, nombre: c.nombre }))} />
      <div className="card sin-padding">
        <div style={{ padding: '12px 16px 0' }}><h2>Cuentas</h2></div>
        {cuentas.length === 0 ? <Vacio>Todavía no hay cuentas. Suba el primer estado de cuenta.</Vacio> : cuentas.map((c) => (
          <Link key={c.id} href={`/conciliacion/${c.id}${c.mes ? `?mes=${c.mes}` : ''}`} className="cb-mov cb-link">
            <div><b>{c.nombre}</b><div className="muted chico">{c.movs} movimientos{c.ultimo ? ` · hasta el ${c.ultimo}` : ''}</div></div>
            <div className="cb-der">{c.pend > 0 ? <span className="cb-cat cb-pend">{c.pend} por revisar</span> : c.movs > 0 ? <span className="cb-cat cb-e-act">Al día</span> : null}<span className="muted">›</span></div>
          </Link>
        ))}
      </div>
      <p className="muted chico">Los movimientos repetidos (si sube dos veces el mismo archivo) no se duplican.</p>
    </>
  );
}
