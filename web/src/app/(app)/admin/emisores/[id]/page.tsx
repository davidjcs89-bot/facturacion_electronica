import Link from 'next/link';
import type { ContactoEmpresa } from '@/lib/contactoEmpresa';
import { ContactoCard } from '@/components/ContactoEmpresa';
import { notFound } from 'next/navigation';
import { requerirAdminSistema } from '@/lib/auth';
import { sql } from '@/lib/db';
import { fecha, fechaInput, hoyEcuadorISO, money } from '@/lib/formato';
import { Cabecera } from '@/components/ui';
import { FormHabilitacion } from '../FormHabilitacion';
import { trabajarConEmisor } from '../actions';

export default async function AdminEmisor({ params }: { params: Promise<{ id: string }> }) {
  await requerirAdminSistema();
  const id = Number((await params).id) || 0;
  const [e] = await sql`
    select e.*, a.descripcion_ambiente ambiente, h.fecha_desde, h.fecha_hasta,
      (select titular from firma_emisor f where f.id_emisor = e.id) firma_titular,
      (select valido_hasta from firma_emisor f where f.id_emisor = e.id) firma_hasta
    from emisor e join tipo_ambientes a on a.id = e.tipo_ambiente left join emisor_habilitacion h on h.id_emisor = e.id
    where e.id = ${id}`;
  if (!e) notFound();
  const usuarios = await sql<{ id: number; nombre_usuario: string; nombre: string; apellido: string; correo: string; estado: number }[]>`
    select id, nombre_usuario, nombre, apellido, correo, estado from usuario where id_emisor = ${id} order by id`;
  const [act] = await sql<{ n: number; total: number }[]>`
    select count(*) n, coalesce(sum(total), 0) total from factura
    where id_emisor = ${id} and estado = 6 and fecha_emision >= (now() at time zone 'America/Guayaquil') - interval '30 days'`;
  return (
    <>
      <Cabecera titulo={e.razon_social} sub={`RUC ${e.ruc} · ${e.nombre_comercial}`}>
        <form action={trabajarConEmisor}><input type="hidden" name="id" value={id} /><button className="btn primario">Trabajar con este emisor</button></form>
        <Link className="btn" href="/admin/emisores">Volver</Link>
      </Cabecera>
      <div className="grid c2">
        <div className="card">
          <h2>Datos</h2>
          <dl className="datos">
            <dt>Dirección</dt><dd>{e.direccion_matriz}</dd>
            <dt>Ambiente</dt><dd>{e.ambiente}</dd>
            <dt>Contabilidad</dt><dd>{e.obligado_conta ? 'Obligado' : 'No obligado'}</dd>
            <dt>Firma</dt><dd>{e.firma_titular ? `${e.firma_titular} (hasta ${fecha(e.firma_hasta)})` : 'No cargada en la app nueva'}</dd>
            <dt>Últimos 30 días</dt><dd>{act.n} facturas autorizadas · ${money(act.total)}</dd>
            <dt>Creado</dt><dd>{fecha(e.fecha_creacion)}</dd>
          </dl>
        </div>
        <FormHabilitacion id={id} estado={e.estado}
          desde={e.fecha_desde ? fechaInput(e.fecha_desde) : hoyEcuadorISO()}
          hasta={e.fecha_hasta ? fechaInput(e.fecha_hasta) : await (async () => { const { configSuscripcion, sumarDias } = await import('@/lib/suscripcion'); return sumarDias(hoyEcuadorISO(), (await configSuscripcion()).dias_prueba); })()} />
      </div>
      <ComprobantesEmisor id={id} demo={!e.firma_titular} />
      <ContactoCard c={(e.contacto as ContactoEmpresa | null) ?? null} />
      <div className="card sin-padding">
        <div style={{ padding: '14px 16px 0' }}><h2>Usuarios</h2></div>
        <table className="tabla">
          <thead><tr><th>Usuario</th><th>Nombre</th><th>Correo</th><th>Estado</th></tr></thead>
          <tbody>
            {usuarios.map((u) => (
              <tr key={u.id}>
                <td><Link href={`/admin/usuarios/${u.id}`}>{u.nombre_usuario}</Link></td>
                <td>{u.nombre} {u.apellido}</td><td>{u.correo?.toLowerCase()}</td>
                <td>{u.estado === 1 ? 'Activo' : u.estado === 2 ? 'Inactivo' : 'Eliminado'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}


/** Comprobantes autorizados por tipo: este mes y en total (con valor cuando el tipo lo tiene) */
async function ComprobantesEmisor({ id, demo }: { id: number; demo: boolean }) {
  const filas = await sql<{ tipo: string; mes: number; valor_mes: string | null; total: number; valor_total: string | null; desde: string | null; desde_orden: Date | null }[]>`
    with t as (
      select 'Facturas' tipo, 1 o, fecha_emision f, total v from factura where id_emisor = ${id} and estado = 6
      union all select 'Notas de crédito', 2, fecha_emision, total from nota_credito where id_emisor = ${id} and estado = 6
      union all select 'Notas de débito', 3, fecha_emision, total from nota_debito where id_emisior = ${id} and estado = 6
      union all select 'Retenciones', 4, fecha_emision, null from retencion where id_emisor = ${id} and estado = 6
      union all select 'Guías de remisión', 5, fecha_autorizacion, null from guia_remision where id_emisor = ${id} and estado = 6
      union all select 'Liquidaciones de compra', 6, fecha_emision, total from liquidacion_compra where id_emisor = ${id} and estado = 6
    )
    select tipo, count(*) filter (where f >= date_trunc('month', now() at time zone 'America/Guayaquil'))::int mes,
      sum(v) filter (where f >= date_trunc('month', now() at time zone 'America/Guayaquil'))::text valor_mes,
      count(*)::int total, sum(v)::text valor_total, to_char(min(f), 'DD/MM/YYYY') desde, min(f) desde_orden
    from t group by tipo, o order by o`;
  const nombres = ['Facturas', 'Notas de crédito', 'Notas de débito', 'Retenciones', 'Guías de remisión', 'Liquidaciones de compra'];
  const por = new Map(filas.map((f) => [f.tipo, f]));
  const m = (v: string | null | undefined) => (v == null ? '—' : `$${money(Number(v))}`);
  const mesTxt = new Date().toLocaleDateString('es-EC', { timeZone: 'America/Guayaquil', month: 'long', year: 'numeric' });
  return (
    <div className="card">
      <h2>🧾 Comprobantes autorizados</h2>
      {filas.length > 0 && (() => {
        const total = filas.reduce((a, f) => a + f.total, 0);
        const valor = filas.reduce((a, f) => a + Number(f.valor_total ?? 0), 0);
        const primero = [...filas].filter((f) => f.desde_orden).sort((a, b) => +a.desde_orden! - +b.desde_orden!)[0];
        return (
          <div className="total-historico">
            <div><span className="muted chico">Total en toda la historia</span><b>{total.toLocaleString('es-EC')} comprobantes</b></div>
            <div><span className="muted chico">Valor total</span><b>${money(valor)}</b></div>
            <div><span className="muted chico">Desde</span><b>{primero?.desde ?? '—'}</b></div>
          </div>
        );
      })()}
      {demo && <div className="aviso-demo" style={{ padding: 10 }}>🧪 Sin firma electrónica: esta empresa está en <b>modo demostración</b> (con topes de registros y sin envío de correos).</div>}
      <div className="tabla-wrap"><table className="tabla">
        <thead><tr><th>Tipo</th><th className="num">Este mes</th><th className="num">Valor mes</th><th className="num">Total</th><th className="num">Valor total</th></tr></thead>
        <tbody>{nombres.map((n) => {
          const f = por.get(n);
          return <tr key={n}><td>{n}</td><td className="num">{f?.mes ?? 0}</td><td className="num">{f?.mes ? m(f.valor_mes) : '—'}</td><td className="num">{(f?.total ?? 0).toLocaleString('es-EC')}</td><td className="num">{m(f?.valor_total)}</td></tr>;
        })}</tbody>
        <tfoot><tr><td><b>Total</b></td><td className="num"><b>{filas.reduce((a, f) => a + f.mes, 0)}</b></td>
          <td className="num"><b>${money(filas.reduce((a, f) => a + Number(f.valor_mes ?? 0), 0))}</b></td>
          <td className="num"><b>{filas.reduce((a, f) => a + f.total, 0).toLocaleString('es-EC')}</b></td>
          <td className="num"><b>${money(filas.reduce((a, f) => a + Number(f.valor_total ?? 0), 0))}</b></td></tr></tfoot>
      </table></div>
      <div className="muted chico" style={{ marginTop: 6 }}>«Este mes»: {mesTxt} (del 1 a hoy). Solo comprobantes autorizados por el SRI. El valor total suma los valores de cada tipo (las notas de crédito no se restan).</div>
    </div>
  );
}
