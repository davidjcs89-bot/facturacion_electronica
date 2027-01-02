import { NextResponse } from 'next/server';
import { sesionActual } from '@/lib/session';
import { datosAts } from '@/lib/ats';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const s = await sesionActual();
  if (!s?.emisorId) return NextResponse.json({ error: 'Sesión no válida' }, { status: 401 });
  const p = new URL(req.url).searchParams.get('p') ?? '';
  if (!/^\d{4}-\d{2}$/.test(p)) return NextResponse.json({ error: 'Periodo no válido' }, { status: 400 });
  const [a, m] = p.split('-').map(Number);
  const d = await datosAts(s.emisorId, a, m);
  return new Response(d.xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Content-Disposition': `attachment; filename="${d.nombre}"` } });
}
