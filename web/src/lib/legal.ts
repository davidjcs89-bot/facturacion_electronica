import 'server-only';
import { sql } from './db';

/** Términos y condiciones y política de privacidad: versiones publicadas y aceptación de cada usuario */
export type TipoLegal = 'terminos' | 'privacidad';
export const NOMBRE_LEGAL: Record<TipoLegal, string> = {
  terminos: 'Términos y condiciones de servicio',
  privacidad: 'Política de privacidad y tratamiento de datos',
};
export type DocLegal = { id: number; tipo: TipoLegal; version: number; resumen: string | null; texto: string; vigente_desde: string };

/** Versión publicada vigente de cada documento */
export async function vigentes(): Promise<DocLegal[]> {
  return sql<DocLegal[]>`
    select distinct on (tipo) id, tipo, version, resumen, texto, to_char(vigente_desde, 'DD/MM/YYYY') vigente_desde
    from documento_legal where publicado order by tipo, version desc`;
}

/** Documentos vigentes que este usuario aún no ha aceptado (vacío = puede usar el sistema) */
export async function pendientes(uid: number): Promise<DocLegal[]> {
  return sql<DocLegal[]>`
    select v.* from (
      select distinct on (tipo) id, tipo, version, resumen, texto, to_char(vigente_desde, 'DD/MM/YYYY') vigente_desde
      from documento_legal where publicado order by tipo, version desc) v
    where not exists (select 1 from aceptacion_legal a where a.id_usuario = ${uid} and a.id_documento = v.id)
    order by v.tipo desc`;
}

/** ¿Ya aceptó alguna versión anterior? (para mostrar «Actualizamos nuestros términos») */
export async function aceptoAntes(uid: number, tipo: TipoLegal): Promise<boolean> {
  const [r] = await sql`select 1 from aceptacion_legal a join documento_legal d on d.id = a.id_documento where a.id_usuario = ${uid} and d.tipo = ${tipo}`;
  return !!r;
}
