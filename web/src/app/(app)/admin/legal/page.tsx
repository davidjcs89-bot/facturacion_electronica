import Link from 'next/link';
import { requerirAdminSistema } from '@/lib/auth';
import { sql } from '@/lib/db';
import { Cabecera, Alerta } from '@/components/ui';
import { NOMBRE_LEGAL, vigentes, type TipoLegal } from '@/lib/legal';
import { leerParams, type SP } from '@/lib/params';

export default async function AdminLegal({ searchParams }: { searchParams: SP }) {
  await requerirAdminSistema();
  const p = await leerParams(searchParams);
  const docs = await sql<{ id: number; tipo: TipoLegal; version: number; vigente_desde: string; publicado: boolean; aceptaciones: number }[]>`
    select d.id, d.tipo, d.version, to_char(d.vigente_desde, 'DD/MM/YYYY') vigente_desde, d.publicado,
      (select count(*) from aceptacion_legal a where a.id_documento = d.id)::int aceptaciones
    from documento_legal d order by d.tipo desc, d.version desc`;
  const vig = await vigentes();
  const [act] = await sql<{ n: number }[]>`select count(*)::int n from usuario where estado = 1 and id_rol <> 1`;
  return (
    <>
      <Cabecera titulo="Documentos legales" sub="Términos y condiciones y política de privacidad: cada usuario debe aceptar la versión vigente para usar el sistema" />
      {p.publicado && <Alerta tipo="ok">Versión publicada: los usuarios deberán aceptarla la próxima vez que ingresen.</Alerta>}
      {p.guardado && <Alerta tipo="ok">Borrador guardado (todavía no se pide aceptar).</Alerta>}
      {vig.length > 0 && (
        <div className="grid c2">
          {vig.map((v) => {
            const n = docs.find((d) => d.id === v.id)?.aceptaciones ?? 0;
            return <div key={v.id} className="card kpi-usuario"><b>{n} de {act.n}</b><span className="muted">usuarios activos aceptaron {NOMBRE_LEGAL[v.tipo]} v{v.version} · <Link href={`/admin/legal/${v.id}`}>ver quién</Link></span></div>;
          })}
        </div>
      )}
      {(['terminos', 'privacidad'] as TipoLegal[]).map((t) => {
        const lista = docs.filter((d) => d.tipo === t);
        const vigente = vig.find((v) => v.tipo === t);
        return (
          <div key={t} className="card">
            <div className="tab-fila" style={{ flexWrap: 'wrap', gap: 8 }}><h2 style={{ margin: 0 }}>{NOMBRE_LEGAL[t]}</h2>
              <Link href={`/admin/legal/nueva?tipo=${t}`} className="btn primario">{lista.length ? 'Nueva versión' : 'Crear primera versión'}</Link></div>
            {lista.length === 0 ? <p className="muted">Aún no existe. Mientras no se publique, no se pide aceptarlo.</p> : lista.map((d) => (
              <div key={d.id} className="contacto-fila">
                <span>Versión {d.version} · vigente desde {d.vigente_desde} {d.publicado ? (vigente?.id === d.id ? <span className="badge e6">Vigente</span> : <span className="badge e1">Anterior</span>) : <span className="badge e1">Borrador</span>}
                  {d.publicado && <span className="muted"> · {d.aceptaciones} aceptaciones</span>}</span>
                <span className="cf-botones">
                  {d.publicado ? <Link href={`/admin/legal/${d.id}`} className="btn chico">Ver y quién aceptó</Link> : <Link href={`/admin/legal/nueva?tipo=${t}&id=${d.id}`} className="btn chico">Editar borrador</Link>}
                </span>
              </div>
            ))}
          </div>
        );
      })}
    </>
  );
}
