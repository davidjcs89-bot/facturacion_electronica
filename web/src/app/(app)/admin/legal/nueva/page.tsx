import { requerirAdminSistema } from '@/lib/auth';
import { sql } from '@/lib/db';
import { Cabecera } from '@/components/ui';
import { NOMBRE_LEGAL, type TipoLegal } from '@/lib/legal';
import { hoyEcuadorISO } from '@/lib/formato';
import { FormVersion } from './FormVersion';

export default async function NuevaVersion({ searchParams }: { searchParams: Promise<{ tipo?: string; id?: string }> }) {
  await requerirAdminSistema();
  const sp = await searchParams;
  const tipo: TipoLegal = sp.tipo === 'privacidad' ? 'privacidad' : 'terminos';
  const [borrador] = sp.id ? await sql<{ id: number; resumen: string | null; texto: string; vigente_desde: string }[]>`
    select id, resumen, texto, to_char(vigente_desde, 'YYYY-MM-DD') vigente_desde from documento_legal where id = ${Number(sp.id)} and not publicado` : [];
  const [ultima] = await sql<{ texto: string; version: number }[]>`select texto, version from documento_legal where tipo = ${tipo} and publicado order by version desc limit 1`;
  return (
    <>
      <Cabecera titulo={`${borrador ? 'Borrador' : ultima ? 'Nueva versión' : 'Primera versión'} · ${NOMBRE_LEGAL[tipo]}`}
        sub={ultima ? `La versión vigente es la ${ultima.version}; el texto viene copiado para que solo cambie lo necesario.` : 'Escriba o pegue el texto completo.'} />
      <FormVersion tipo={tipo} id={borrador?.id} resumen={borrador?.resumen ?? ''} texto={borrador?.texto ?? ultima?.texto ?? ''}
        vigente={borrador?.vigente_desde ?? hoyEcuadorISO()} primera={!ultima} />
    </>
  );
}
