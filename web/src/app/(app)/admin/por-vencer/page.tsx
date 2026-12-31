import Link from 'next/link';
import { requerirAdminSistema } from '@/lib/auth';
import { sql } from '@/lib/db';
import { Cabecera, Vacio } from '@/components/ui';
import { configSuscripcion, fechaCorta, hoyEc } from '@/lib/suscripcion';
import { numeroWhatsapp, type ContactoEmpresa } from '@/lib/contactoEmpresa';
import { RegistrarPago } from './RegistrarPago';

/** Empresas cuya suscripción vence pronto o ya venció (últimos 60 días), y avisos de pago por confirmar */
export default async function PorVencer() {
  await requerirAdminSistema();
  const cfg = await configSuscripcion();
  const filas = await sql<{ id: number; empresa: string; hasta: string; dias: number; contacto: ContactoEmpresa | null; usuario: string | null; telefono: string | null;
    plan: string | null; pagos: number; aviso: { plan: string; referencia: string | null; fecha: string } | null }[]>`
    select e.id, coalesce(nullif(e.nombre_comercial, ''), e.razon_social) empresa, to_char(h.fecha_hasta, 'YYYY-MM-DD') hasta,
      (h.fecha_hasta::date - (now() at time zone 'America/Guayaquil')::date) dias, e.contacto,
      (select trim(u.nombre || ' ' || u.apellido) from usuario u where u.id_emisor = e.id and u.estado = 1 order by u.id limit 1) usuario,
      (select u.numero_telefono from usuario u where u.id_emisor = e.id and u.estado = 1 order by u.id limit 1) telefono,
      (select p.plan from pago_suscripcion p where p.id_emisor = e.id and p.estado = 'registrado' order by p.fecha desc limit 1) plan,
      (case when e.fecha_creacion < '2026-12-31'::date then 1 else (select count(*) from pago_suscripcion p where p.id_emisor = e.id and p.estado = 'registrado') end)::int pagos,
      (select json_build_object('plan', p.plan, 'referencia', p.referencia, 'fecha', to_char(p.fecha at time zone 'America/Guayaquil', 'DD/MM/YYYY HH24:MI'))
         from pago_suscripcion p where p.id_emisor = e.id and p.estado = 'aviso' order by p.fecha desc limit 1) aviso
    from emisor e join emisor_habilitacion h on h.id_emisor = e.id
    where e.estado = 1 and (
      h.fecha_hasta::date between (now() at time zone 'America/Guayaquil')::date - 60 and (now() at time zone 'America/Guayaquil')::date + ${Math.max(cfg.aviso_desde, 30)}::int
      or exists (select 1 from pago_suscripcion p where p.id_emisor = e.id and p.estado = 'aviso'))
    order by (exists (select 1 from pago_suscripcion p where p.id_emisor = e.id and p.estado = 'aviso')) desc, h.fecha_hasta`;
  const hoy = hoyEc();
  const mensaje = (f: (typeof filas)[number]) => {
    const quien = f.contacto?.nombre?.split(' ')[0] || f.usuario?.split(' ')[0] || '';
    const cuando = f.dias < 0 ? `venció el ${fechaCorta(f.hasta)}` : f.dias === 0 ? 'vence hoy' : `vence el ${fechaCorta(f.hasta)}`;
    const planes = cfg.planes.map((p) => `${p.nombre} $${p.precio % 1 ? p.precio.toFixed(2) : p.precio}`).join(' o ');
    return `Hola ${quien}, te saludamos de Facturación Electrónica. La suscripción de ${f.empresa} ${cuando}. Puedes renovar con el plan ${planes} desde Configuración › Mi suscripción. ¡Gracias!`;
  };
  const whatsapp = (f: (typeof filas)[number]) => {
    const t = f.contacto?.telefonos?.find((x) => x.whatsapp && numeroWhatsapp(x.numero));
    return numeroWhatsapp(t?.numero ?? f.telefono ?? '');
  };
  return (
    <>
      <Cabecera titulo="Suscripciones por vencer" sub={`Vencen en los próximos ${Math.max(cfg.aviso_desde, 30)} días o vencieron hace menos de 60 días · avisos de pago`}>
        <Link href="/admin/configuracion" className="btn">⚙ Configuración</Link>
      </Cabecera>
      <div className="card sin-padding">
        {filas.length === 0 ? <Vacio>No hay suscripciones por vencer.</Vacio> : (
          <div className="tabla-wrap">
            <table className="tabla tarjetas lista-emisores">
              <thead><tr><th>Empresa</th><th>Vence</th><th>Plan</th><th></th></tr></thead>
              <tbody>
                {filas.map((f) => {
                  const wa = whatsapp(f);
                  const clase = f.dias < 0 ? 'p-rojo' : f.dias <= cfg.ventana_desde ? 'p-rojo' : f.dias <= cfg.aviso_desde ? 'p-amb' : 'p-gris';
                  const vence = f.dias < 0 ? (-f.dias <= cfg.gracia ? `Venció hace ${-f.dias} días · gracia` : `Venció hace ${-f.dias} días`) : f.dias === 0 ? 'Vence hoy' : `${f.dias} días`;
                  return (
                    <tr key={f.id}>
                      <td data-r="titulo"><Link href={`/admin/emisores/${f.id}`}>{f.empresa}</Link>
                        <div className="muted" style={{ fontWeight: 400 }}>{f.contacto?.nombre ?? f.usuario ?? ''}</div>
                        {f.aviso && <div className="aviso-pago">💬 Avisó que pagó el plan {f.aviso.plan}{f.aviso.referencia ? ` (ref. ${f.aviso.referencia})` : ''} · {f.aviso.fecha}</div>}
                      </td>
                      <td data-r="extra"><span className={`pill-sus ${clase}`} style={{ margin: 0 }}>{vence}</span><div className="muted chico">{fechaCorta(f.hasta)}</div></td>
                      <td data-r="extra">{f.pagos === 0 ? 'Prueba' : f.plan ?? '—'}</td>
                      <td data-r="extra" className="nowrap">
                        <span className="cf-botones">
                          {wa && <a className="btn chico boton-wa" href={`https://wa.me/${wa}?text=${encodeURIComponent(mensaje(f))}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
                          <RegistrarPago idEmisor={f.id} empresa={f.empresa} planes={cfg.planes} planSugerido={f.aviso?.plan ?? f.plan} hoy={hoy} />
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
