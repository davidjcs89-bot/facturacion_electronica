import { NextResponse } from 'next/server';
import { ejecutarLimpieza } from '@/lib/limpieza';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Cada noche: borra los emisores y usuarios sin uso (ver lib/limpieza.ts). Protegido con CRON_SECRET. */
export async function GET(req: Request) {
  const secreto = process.env.CRON_SECRET;
  if (!secreto || req.headers.get('authorization') !== `Bearer ${secreto}`) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  return NextResponse.json(await ejecutarLimpieza('automática'));
}
