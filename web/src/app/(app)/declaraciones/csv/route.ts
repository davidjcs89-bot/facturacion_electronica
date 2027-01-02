import { NextResponse } from 'next/server';
import { sesionActual } from '@/lib/session';
import { declaracionIva, declaracionRetenciones, rangoPeriodo } from '@/lib/declaraciones';
import { csv } from '@/lib/reportes';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const s = await sesionActual();
  if (!s?.emisorId) return NextResponse.json({ error: 'Sesión no válida' }, { status: 401 });
  const q = new URL(req.url).searchParams;
  const r = rangoPeriodo(q.get('p') ?? '');
  if (!r) return NextResponse.json({ error: 'Periodo no válido' }, { status: 400 });
  const n = (v: string | null) => Math.max(0, Number(String(v ?? '').replace(',', '.')) || 0);
  if (q.get('f') === 'iva') {
    const d = await declaracionIva(s.emisorId, r.desde, r.hasta, n(q.get('s605')), n(q.get('s606')));
    return csv([['c', 'Casillero'], ['texto', 'Concepto'], ['bruto', 'Bruto', true], ['neto', 'Neto', true], ['impuesto', 'Impuesto', true]],
      d.filas.filter((f) => !f.seccion).map((f) => ({ c: f.c, texto: f.texto, bruto: f.bruto ?? null, neto: f.neto ?? null, impuesto: f.impuesto ?? null })), `iva-${q.get('p')}`);
  }
  if (q.get('f') === '103') {
    const d = await declaracionRetenciones(s.emisorId, r.desde, r.hasta);
    const filas = d.filas.map((f) => ({ ...f }));
    if (d.sinRetencion.n) filas.push({ codigo: '332', concepto: 'Compras sin retención de renta (revisar)', base: d.sinRetencion.base, retenido: 0, docs: d.sinRetencion.n });
    return csv([['codigo', 'Código'], ['concepto', 'Concepto'], ['base', 'Base imponible', true], ['retenido', 'Valor retenido', true], ['docs', 'Documentos']], filas, `retenciones-${q.get('p')}`);
  }
  return NextResponse.json({ error: 'Formulario no válido' }, { status: 400 });
}
