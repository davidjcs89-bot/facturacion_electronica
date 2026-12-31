import { requerirEmisor } from '@/lib/auth';
import { sql } from '@/lib/db';
import { Cabecera } from '@/components/ui';
import { estadoSuscripcion, configSuscripcion, fechaCorta } from '@/lib/suscripcion';
import { AvisoSuscripcion } from '@/components/suscripcion/Aviso';
import { ElegirPlan } from './ElegirPlan';

export default async function MiSuscripcion() {
  const s = await requerirEmisor();
  const [e, cfg] = await Promise.all([estadoSuscripcion(s.emisorId), configSuscripcion()]);
  const pagos = await sql<{ id: number; estado: string; plan: string; valor: string; medio: string; fecha_pago: string | null; hasta_nuevo: string | null; fecha: Date }[]>`
    select id, estado, plan, valor::text, medio, to_char(fecha_pago, 'YYYY-MM-DD') fecha_pago, to_char(hasta_nuevo, 'YYYY-MM-DD') hasta_nuevo, fecha
    from pago_suscripcion where id_emisor = ${s.emisorId} order by fecha desc limit 30`;
  const estadoTxt = !e ? 'Sin fecha de habilitación' : e.vencida ? 'Vencida (días de gracia)' : e.enPrueba ? 'Período de prueba' : `Activa${e.plan ? ` · plan ${e.plan.toLowerCase()}` : ''}`;
  return (
    <>
      <Cabecera titulo="Mi suscripción" sub="Su plan, la fecha de vencimiento y cómo renovar" />
      <AvisoSuscripcion e={e} cfg={cfg} />
      <div className="card">
        <div className="grid c3">
          <div><div className="muted chico">Estado</div><b>{estadoTxt}</b></div>
          <div><div className="muted chico">Habilitado hasta</div><b>{fechaCorta(e?.hasta ?? null)}</b></div>
          <div><div className="muted chico">Quedan</div><b>{!e || e.dias == null ? '—' : e.vencida ? 'Vencida' : e.dias === 0 ? 'Vence hoy' : `${e.dias} días`}</b></div>
        </div>
      </div>
      <ElegirPlan planes={cfg.planes} ivaIncluido={cfg.iva_incluido} hasta={fechaCorta(e?.hasta ?? null)} />
      <div className="card sin-padding">
        <div style={{ padding: '14px 16px 0' }}><h2>Historial de pagos</h2></div>
        {pagos.length === 0 ? <p className="muted" style={{ padding: '0 16px 14px', margin: 0 }}>Aún no hay pagos registrados.</p> : (
          <div className="tabla-wrap"><table className="tabla">
            <thead><tr><th>Fecha</th><th>Plan</th><th className="num">Valor</th><th>Medio</th><th>Hasta</th></tr></thead>
            <tbody>{pagos.map((p) => (
              <tr key={p.id}>
                <td className="nowrap">{p.fecha_pago ? fechaCorta(p.fecha_pago) : p.fecha.toLocaleDateString('es-EC', { timeZone: 'America/Guayaquil' })}</td>
                <td>{p.plan}</td><td className="num">${Number(p.valor).toFixed(2)}</td>
                <td>{p.medio}{p.estado === 'aviso' && <span className="badge e1" style={{ marginLeft: 6 }}>Por confirmar</span>}</td>
                <td className="nowrap">{p.hasta_nuevo ? fechaCorta(p.hasta_nuevo) : '—'}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </div>
    </>
  );
}
