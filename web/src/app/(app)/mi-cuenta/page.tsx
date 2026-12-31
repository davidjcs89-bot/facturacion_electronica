import { requerirSesion } from '@/lib/auth';
import { sql } from '@/lib/db';
import { Cabecera } from '@/components/ui';
import Link from 'next/link';
import { FormMisDatos, FormMiClave } from './Formularios';
import { NOMBRE_LEGAL, type TipoLegal } from '@/lib/legal';

export const dynamic = 'force-dynamic';

export default async function MiCuenta() {
  const s = await requerirSesion();
  const [u] = await sql<{ nombre_usuario: string; nombre: string; apellido: string; correo: string | null; numero_telefono: string | null;
    direccion_dom_cuenta: string | null; ciudad: string | null; provincia: string | null }[]>`
    select nombre_usuario, nombre, apellido, correo, numero_telefono, direccion_dom_cuenta, ciudad, provincia from usuario where id = ${s.uid}`;
  const legales = await sql<{ tipo: TipoLegal; version: number; vigente_desde: string; aceptada: string | null }[]>`
    select distinct on (d.tipo) d.tipo, d.version, to_char(d.vigente_desde, 'DD/MM/YYYY') vigente_desde,
      (select to_char(a.fecha at time zone 'America/Guayaquil', 'DD/MM/YYYY HH24:MI') from aceptacion_legal a where a.id_documento = d.id and a.id_usuario = ${s.uid}) aceptada
    from documento_legal d where d.publicado order by d.tipo, d.version desc`;
  return (
    <>
      <Cabecera titulo="Mi cuenta" sub={`Usuario: ${u.nombre_usuario}`} />
      <FormMisDatos u={u} />
      <FormMiClave />
      <div className="card">
        <h2>Datos que cambia el administrador</h2>
        <div className="muted">Correo: {u.correo?.toLowerCase() || '—'} · Teléfono: {u.numero_telefono || '—'}</div>
        <div className="muted" style={{ fontSize: 13, marginTop: 6 }}>Para cambiar el usuario, el correo o el teléfono, pídalo al administrador del sistema.</div>
      </div>
      {legales.length > 0 && (
        <div className="card">
          <h2>📄 Documentos legales</h2>
          {legales.map((l) => (
            <div key={l.tipo} className="contacto-fila">
              <span>{NOMBRE_LEGAL[l.tipo]} · versión {l.version} ({l.vigente_desde}){l.aceptada ? <span className="muted"> · aceptada el {l.aceptada}</span> : ''}</span>
              <Link href={`/legal/${l.tipo}`} className="btn chico">Leer</Link>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
