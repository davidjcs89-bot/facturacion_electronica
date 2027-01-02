import Link from 'next/link';
import { requerirEmisor } from '@/lib/auth';
import { estadoContabilidad, CONT } from '@/lib/contabilidad';
import { Cabecera } from '@/components/ui';
import { Solicitud } from '../Plan';

export const LIBROS = [
  ['/contabilidad/diario', 'Diario'], ['/contabilidad/mayor', 'Mayor'], ['/contabilidad/balance', 'Balance de comprobación'],
  ['/contabilidad/estados', 'Estados financieros'], ['/contabilidad/cuentas', 'Cuentas de los asientos'],
] as const;

export function NavLibros({ activo }: { activo: string }) {
  return (
    <nav className="cb-tabs">
      <Link href="/contabilidad">Ingresos y gastos</Link>
      {LIBROS.map(([h, t]) => <Link key={h} href={h} className={activo === h ? 'on' : ''}>{t}</Link>)}
    </nav>
  );
}

/** Empresa con contabilidad activa; si no, devuelve la pantalla de solicitud */
export async function conContabilidad() {
  const s = await requerirEmisor();
  const est = await estadoContabilidad(s.emisorId);
  if (est.estado === CONT.ACTIVA) return { e: s.emisorId, bloqueo: null };
  return { e: s.emisorId, bloqueo: (
    <>
      <Cabecera titulo="Contabilidad" sub="Diario, mayor, balances y estados financieros" />
      <Solicitud estado={est.estado} fecha={est.fecha} motivo={est.motivo} />
    </>
  ) };
}

export const $ = (n: number) => (n ? n.toLocaleString('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '');
export const ORIGENES: Record<string, [string, string]> = {
  factura: ['Factura', 'cb-o-fac'], nota_credito: ['Nota de crédito', 'cb-o-fac'], compra: ['Compra', 'cb-o-com'], pago_contado: ['Pago contado', 'cb-o-com'],
  retencion: ['Retención', 'cb-o-ret'], gasto: ['Gasto', 'cb-o-gas'], cobro: ['Cobro', 'cb-o-cob'], pago: ['Pago', 'cb-o-com'], retencion_recibida: ['Retención recibida', 'cb-o-ret'], manual: ['Manual', 'cb-o-man'],
};
