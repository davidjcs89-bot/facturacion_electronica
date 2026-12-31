import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { comprimirXml } from '@/lib/comprobantes/xmlGuardado';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Mantenimiento de espacio (protegido con CRON_SECRET; también corre cada día con el cron):
 * comprime los XML autorizados guardados en texto y borra los XML firmados de comprobantes ya autorizados.
 * Trabaja por lotes durante ~45 s; se puede llamar varias veces hasta que «pendientes» sea 0.
 */
export async function GET(req: Request) {
  const secreto = process.env.CRON_SECRET;
  if (!secreto || req.headers.get('authorization') !== `Bearer ${secreto}`) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  const inicio = Date.now();
  let comprimidos = 0;
  while (Date.now() - inicio < 45_000) {
    const filas = await sql<{ id: number; xml: string }[]>`
      select id, xml_retornado::text xml from documentos_electronicos where xml_retornado is not null order by id limit 200`;
    if (!filas.length) break;
    for (const f of filas) {
      const gz = comprimirXml(f.xml); // comprueba que se recupera idéntico
      await sql`update documentos_electronicos set xml_retornado_gz = ${gz}, xml_retornado = null where id = ${f.id} and xml_retornado is not null`;
      comprimidos++;
    }
  }
  const firmados = await sql`
    update documentos_electronicos set xml_firmado = null
    where xml_firmado is not null and (xml_retornado is not null or xml_retornado_gz is not null)`;
  const [p] = await sql<{ n: number }[]>`select count(*)::int n from documentos_electronicos where xml_retornado is not null`;
  return NextResponse.json({ comprimidos, firmadosBorrados: firmados.count, pendientes: p.n });
}
