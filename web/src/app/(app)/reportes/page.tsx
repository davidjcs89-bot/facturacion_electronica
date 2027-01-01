import Link from 'next/link';
import { requerirEmisor } from '@/lib/auth';
import { Cabecera } from '@/components/ui';

const REPORTES = [
  { href: '/reportes/resumen', ic: '📊', t: 'Resumen del mes', d: 'Ventas, notas de crédito, compras e IVA, comparado con el año anterior' },
  { href: '/reportes/anual', ic: '📈', t: 'Comparativo por año', d: 'Mes a mes, este año contra el anterior' },
  { href: '/reportes/facturas', ic: '🧾', t: 'Facturas autorizadas', d: 'Con totales, filtro por cliente y forma de pago' },
  { href: '/reportes/notas-credito', ic: '↩️', t: 'Notas de crédito', d: 'Autorizadas en el periodo, con la factura que modifican' },
  { href: '/reportes/compras', ic: '🛒', t: 'Compras', d: 'Base, IVA y total por proveedor' },
  { href: '/reportes/retenciones', ic: '📄', t: 'Retenciones emitidas', d: 'Renta e IVA retenidos por proveedor' },
  { href: '/reportes/kardex', ic: '📦', t: 'Kardex de producto', d: 'Movimientos de un artículo' },
];

export default async function Reportes() {
  await requerirEmisor();
  return (
    <>
      <Cabecera titulo="Reportes" sub="Solo comprobantes autorizados, sin los de pruebas" />
      <div className="rep-hub">
        {REPORTES.map((r) => (
          <Link key={r.href} href={r.href} className="card">
            <span className="rep-ic" aria-hidden="true">{r.ic}</span>
            <span><b>{r.t}</b><small>{r.d}</small></span>
          </Link>
        ))}
      </div>
    </>
  );
}
