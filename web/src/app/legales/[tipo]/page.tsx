import { notFound } from 'next/navigation';
import { sql } from '@/lib/db';
import { NOMBRE_LEGAL, type TipoLegal } from '@/lib/legal';
import { TextoLegal } from '@/components/legal/TextoLegal';

export const dynamic = 'force-dynamic';

/** Versión vigente de un documento legal, pública (para la página de ventas y el registro) */
export default async function LegalPublico({ params }: { params: Promise<{ tipo: string }> }) {
  const tipo = (await params).tipo as TipoLegal;
  if (!(tipo in NOMBRE_LEGAL)) notFound();
  const [d] = await sql<{ version: number; vigente_desde: string; texto: string }[]>`
    select version, to_char(vigente_desde, 'DD/MM/YYYY') vigente_desde, texto from documento_legal
    where tipo = ${tipo} and publicado order by version desc limit 1`;
  if (!d) notFound();
  return (
    <div className="aceptar-pagina">
      <div className="card aceptar-card">
        <h1 style={{ marginTop: 0 }}>{NOMBRE_LEGAL[tipo]}</h1>
        <p className="muted">Versión {d.version} · vigente desde {d.vigente_desde}</p>
        <TextoLegal texto={d.texto} />
      </div>
    </div>
  );
}
