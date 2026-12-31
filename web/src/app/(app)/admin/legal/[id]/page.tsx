import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requerirAdminSistema } from '@/lib/auth';
import { sql } from '@/lib/db';
import { Cabecera } from '@/components/ui';
import { NOMBRE_LEGAL, type TipoLegal } from '@/lib/legal';
import { TextoLegal } from '@/components/legal/TextoLegal';

/** Una versión publicada: su texto y quién la aceptó (con fecha e IP); descargable en CSV */
export default async function VersionLegal({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ver?: string }> }) {
  await requerirAdminSistema();
  const id = Number((await params).id);
  const ver = (await searchParams).ver === 'texto';
  const [d] = await sql<{ tipo: TipoLegal; version: number; vigente_desde: string; resumen: string | null; texto: string; publicado: boolean }[]>`
    select tipo, version, to_char(vigente_desde, 'DD/MM/YYYY') vigente_desde, resumen, texto, publicado from documento_legal where id = ${id}`;
  if (!d || !d.publicado) notFound();
  const filas = await sql<{ usuario: string; empresa: string | null; fecha: string | null; ip: string | null; anterior: number | null }[]>`
    select u.nombre_usuario usuario, coalesce(nullif(e.nombre_comercial, ''), e.razon_social) empresa,
      to_char(a.fecha at time zone 'America/Guayaquil', 'DD/MM/YYYY HH24:MI') fecha, a.ip,
      (select max(d2.version) from aceptacion_legal a2 join documento_legal d2 on d2.id = a2.id_documento where a2.id_usuario = u.id and d2.tipo = ${d.tipo}) anterior
    from usuario u left join emisor e on e.id = u.id_emisor left join aceptacion_legal a on a.id_usuario = u.id and a.id_documento = ${id}
    where u.estado = 1 and u.id_rol <> 1 order by a.fecha is null desc, a.fecha desc, u.nombre_usuario`;
  return (
    <>
      <Cabecera titulo={`${NOMBRE_LEGAL[d.tipo]} · v${d.version}`} sub={`Vigente desde ${d.vigente_desde}`}>
        <Link href={ver ? `?` : `?ver=texto`} className="btn">{ver ? 'Ver quién aceptó' : 'Ver texto'}</Link>
        <a href={`/api/admin/legal/${id}`} className="btn">Descargar (Excel CSV)</a>
        <Link href="/admin/legal" className="btn">Volver</Link>
      </Cabecera>
      {ver ? <div className="card">{d.resumen && <div className="cambios-legal"><b>Qué cambió:</b><br />{d.resumen}</div>}<TextoLegal texto={d.texto} /></div> : (
        <div className="card sin-padding"><div className="tabla-wrap"><table className="tabla">
          <thead><tr><th>Usuario</th><th>Empresa</th><th>Estado</th><th>Fecha</th><th>IP</th></tr></thead>
          <tbody>{filas.map((f) => (
            <tr key={f.usuario}><td>{f.usuario}</td><td>{f.empresa ?? '—'}</td>
              <td>{f.fecha ? <span className="badge e6">Aceptó</span> : f.anterior ? <span className="badge e1">Aceptó v{f.anterior}</span> : <span className="badge e5">Pendiente</span>}</td>
              <td className="nowrap">{f.fecha ?? '—'}</td><td>{f.ip ?? '—'}</td></tr>
          ))}</tbody>
        </table></div></div>
      )}
    </>
  );
}
