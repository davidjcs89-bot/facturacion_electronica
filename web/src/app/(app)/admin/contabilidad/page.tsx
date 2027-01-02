import Link from 'next/link';
import { requerirAdminSistema } from '@/lib/auth';
import { leerParams, type SP } from '@/lib/params';
import { Cabecera, Vacio } from '@/components/ui';
import { sql } from '@/lib/db';
import { activarContabilidad, desactivarContabilidad } from './actions';
import { Rechazar } from './Rechazar';

export const dynamic = 'force-dynamic';
const ESTADO: Record<number, [string, string]> = { 0: ['Sin contabilidad', 'cb-e-no'], 1: ['Solicitada', 'cb-pend'], 2: ['Activa', 'cb-e-act'], 3: ['Rechazada', 'cb-e-rec'] };

export default async function ContabilidadEmpresas({ searchParams }: { searchParams: SP }) {
  await requerirAdminSistema();
  const f = (await leerParams(searchParams)).f ?? '';
  const filas = await sql<{ id: number; ruc: string | null; nombre: string; estado: number; comentario: string | null; motivo: string | null; fecha: string | null }[]>`
    select id, ruc, coalesce(nullif(trim(nombre_comercial), ''), razon_social) || case when trim(coalesce(nombre_comercial, '')) not in ('', razon_social) then ' · ' || razon_social else '' end nombre,
      cont_estado estado, cont_comentario comentario, cont_motivo motivo, to_char(cont_fecha at time zone 'America/Guayaquil', 'DD/MM/YYYY HH24:MI') fecha
    from emisor where estado <> 3 order by cont_estado = 1 desc, cont_estado = 2 desc, razon_social`;
  const n = (e: number) => filas.filter((x) => x.estado === e).length;
  const lista = filas.filter((x) => (f === 'sol' ? x.estado === 1 : f === 'act' ? x.estado === 2 : true));
  return (
    <>
      <Cabecera titulo="Contabilidad por empresa" sub="Solo el administrador activa la contabilidad. Las empresas pueden solicitarla desde su menú." />
      <div className="cb-chips" style={{ marginBottom: 10 }}>
        <Link href="/admin/contabilidad" className={`cb-chip${!f ? ' on' : ''}`}>Todas ({filas.length})</Link>
        <Link href="/admin/contabilidad?f=sol" className={`cb-chip${f === 'sol' ? ' on' : ''}`}>Solicitudes ({n(1)})</Link>
        <Link href="/admin/contabilidad?f=act" className={`cb-chip${f === 'act' ? ' on' : ''}`}>Activas ({n(2)})</Link>
      </div>
      <div className="card sin-padding">
        {lista.length === 0 ? <Vacio>Nada aquí.</Vacio> : lista.map((x) => (
          <div key={x.id} className="cb-mov cb-emi">
            <div><b>{x.nombre}</b> <span className={`cb-cat ${ESTADO[x.estado]?.[1] ?? ''}`}>{ESTADO[x.estado]?.[0] ?? x.estado}</span>
              <div className="muted chico">RUC {x.ruc ?? '—'}{x.fecha ? ` · ${x.estado === 1 ? 'solicitó' : 'último cambio'} el ${x.fecha}` : ''}</div>
              {x.estado === 1 && x.comentario && <div className="chico">«{x.comentario}»</div>}
              {x.estado === 3 && x.motivo && <div className="chico muted">Motivo: {x.motivo}</div>}
            </div>
            <div className="cb-acc">
              {x.estado === 2
                ? <form action={desactivarContabilidad}><input type="hidden" name="id" value={x.id} /><button className="btn chico">Desactivar</button></form>
                : <form action={activarContabilidad}><input type="hidden" name="id" value={x.id} /><button className={`btn chico${x.estado === 1 ? ' primario' : ''}`}>{x.estado === 1 ? 'Aprobar y activar' : 'Activar'}</button></form>}
              {x.estado === 1 && <Rechazar id={x.id} empresa={x.nombre} />}
            </div>
          </div>
        ))}
      </div>
      <p className="muted chico">Al activar, la empresa ve el menú Contabilidad con el plan de cuentas de la Superintendencia de Compañías y se le avisa por correo. Desactivar oculta el menú pero no borra nada.</p>
    </>
  );
}
