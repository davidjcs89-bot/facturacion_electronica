import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requerirSesion } from '@/lib/auth';
import { sql } from '@/lib/db';
import { Cabecera } from '@/components/ui';
import { NOMBRE_LEGAL, type TipoLegal } from '@/lib/legal';
import { TextoLegal } from '@/components/legal/TextoLegal';

/** Leer un documento legal en cualquier momento (versión vigente o una anterior con ?v=) */
export default async function DocumentoLegal({ params, searchParams }: { params: Promise<{ tipo: string }>; searchParams: Promise<{ v?: string }> }) {
  const s = await requerirSesion();
  const tipo = (await params).tipo as TipoLegal;
  if (!(tipo in NOMBRE_LEGAL)) notFound();
  const versiones = await sql<{ id: number; version: number; vigente_desde: string; texto: string; aceptado: string | null }[]>`
    select d.id, d.version, to_char(d.vigente_desde, 'DD/MM/YYYY') vigente_desde, d.texto,
      (select to_char(a.fecha at time zone 'America/Guayaquil', 'DD/MM/YYYY HH24:MI') from aceptacion_legal a where a.id_documento = d.id and a.id_usuario = ${s.uid}) aceptado
    from documento_legal d where d.tipo = ${tipo} and d.publicado order by d.version desc`;
  if (!versiones.length) return <><Cabecera titulo={NOMBRE_LEGAL[tipo]} /><p className="muted">Aún no se ha publicado este documento.</p></>;
  const v = Number((await searchParams).v);
  const doc = versiones.find((x) => x.version === v) ?? versiones[0];
  return (
    <>
      <Cabecera titulo={NOMBRE_LEGAL[tipo]} sub={`Versión ${doc.version} · vigente desde ${doc.vigente_desde}${doc.aceptado ? ` · usted la aceptó el ${doc.aceptado}` : ''}`}>
        <Link href="/mi-cuenta" className="btn">Volver</Link>
      </Cabecera>
      <div className="card"><TextoLegal texto={doc.texto} /></div>
      {versiones.length > 1 && (
        <div className="card"><h2>Versiones</h2>
          {versiones.map((x) => (
            <div key={x.id} className="contacto-fila"><span>Versión {x.version} · {x.vigente_desde}{x === versiones[0] ? ' (vigente)' : ''}</span>
              <Link href={`/legal/${tipo}?v=${x.version}`} className="btn chico">Leer</Link></div>
          ))}
        </div>
      )}
    </>
  );
}
