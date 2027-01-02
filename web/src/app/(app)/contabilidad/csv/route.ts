import { NextResponse } from 'next/server';
import { sesionActual } from '@/lib/session';
import { anual } from '@/lib/contabilidad';
import { csv, MESES } from '@/lib/reportes';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const s = await sesionActual();
  if (!s?.emisorId) return NextResponse.json({ error: 'Sesión no válida' }, { status: 401 });
  const anio = Number(new URL(req.url).searchParams.get('anio')) || new Date().getFullYear();
  const filas = (await anual(s.emisorId, anio)).map((f, i) => ({ mes: MESES[i], ingresos: f.ingresos, gastos: f.gastos, resultado: f.ingresos - f.gastos }));
  return csv([['mes', 'Mes'], ['ingresos', 'Ingresos (sin IVA)', true], ['gastos', 'Gastos (sin IVA)', true], ['resultado', 'Resultado', true]], filas, `ingresos-gastos-${anio}`);
}
