import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { configSuscripcion, fechaCorta } from '@/lib/suscripcion';
import { enviarCorreo, registrarLog } from '@/lib/correo';
import type { ContactoEmpresa } from '@/lib/contactoEmpresa';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Correos automáticos de vencimiento (Vercel Cron, una vez al día).
 * A cada empresa le llega un correo por tramo (p. ej. 15, 7, 3, 1 y 0 días antes); nunca dos del mismo tramo.
 */
export async function GET(req: Request) {
  const secreto = process.env.CRON_SECRET;
  if (!secreto || req.headers.get('authorization') !== `Bearer ${secreto}`) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  const cfg = await configSuscripcion(true);
  const tramos = [...cfg.correos].sort((a, b) => a - b);
  if (!tramos.length) return NextResponse.json({ enviados: 0 });
  const max = tramos[tramos.length - 1];
  const filas = await sql<{ id: number; empresa: string; hasta: string; dias: number; contacto: ContactoEmpresa | null; correos: string[] | null; pagos: number }[]>`
    select e.id, coalesce(nullif(e.nombre_comercial, ''), e.razon_social) empresa, to_char(h.fecha_hasta, 'YYYY-MM-DD') hasta,
      (h.fecha_hasta::date - (now() at time zone 'America/Guayaquil')::date) dias, e.contacto,
      (select array_agg(distinct lower(u.correo)) from usuario u where u.id_emisor = e.id and u.estado = 1 and u.correo like '%@%') correos,
      (case when e.fecha_creacion < '2026-12-31'::date then 1 else (select count(*) from pago_suscripcion p where p.id_emisor = e.id and p.estado = 'registrado') end)::int pagos
    from emisor e join emisor_habilitacion h on h.id_emisor = e.id
    where e.estado = 1 and h.fecha_hasta::date between (now() at time zone 'America/Guayaquil')::date and (now() at time zone 'America/Guayaquil')::date + ${max}::int`;
  let enviados = 0;
  const planes = cfg.planes.map((p) => `<b>${p.nombre} $${p.precio.toFixed(2)}</b>`).join(' · ');
  for (const f of filas) {
    const tramo = tramos.find((t) => t >= f.dias);
    if (tramo == null) continue;
    const ya = await sql`select 1 from aviso_suscripcion where id_emisor = ${f.id} and fecha_hasta = ${f.hasta} and dias = ${tramo}`;
    if (ya.length) continue;
    const destinos = [...new Set([...(f.contacto?.correos ?? []).map((c) => c.correo), ...(f.correos ?? [])].filter(Boolean))].slice(0, 3);
    if (!destinos.length) continue;
    const quien = (f.contacto?.nombre ?? '').replace(/[<>&]/g, '');
    const que = f.pagos === 0 ? 'Su período de prueba' : 'Su suscripción';
    const cuando = f.dias === 0 ? '<b>vence hoy</b>' : `vence en <b>${f.dias} día${f.dias === 1 ? '' : 's'}</b>, el <b>${fechaCorta(f.hasta)}</b>`;
    const html = `<p>Hola${quien ? ' ' + quien : ''} (${f.empresa.replace(/[<>&]/g, '')}),</p><p>${que} ${cuando}.</p>` +
      `<p>Renueve para seguir emitiendo sus facturas sin interrupciones: ${planes}${cfg.iva_incluido ? ' (IVA incluido)' : ' + IVA'}.</p>` +
      `<p>Ingrese al sistema y vaya a <b>Configuración › Mi suscripción</b>. Si ya pagó, puede avisarnos desde ahí.</p>`;
    let ok = false;
    for (const d of destinos) {
      const err = await enviarCorreo(d, `${que} vence ${f.dias === 0 ? 'hoy' : `en ${f.dias} días`} - Facturación Electrónica`, html);
      if (err) await registrarLog(`Aviso suscripción ${f.id} a ${d}: ${err}`); else ok = true;
    }
    if (ok) {
      await sql`insert into aviso_suscripcion (id_emisor, fecha_hasta, dias) values (${f.id}, ${f.hasta}, ${tramo}) on conflict do nothing`;
      enviados++;
    }
  }
  return NextResponse.json({ revisados: filas.length, enviados });
}
