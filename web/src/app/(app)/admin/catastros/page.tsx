import { requerirAdminSistema } from '@/lib/auth';
import { Cabecera, Vacio } from '@/components/ui';
import { sql } from '@/lib/db';
import { SubirCatastro } from './Subir';

export const dynamic = 'force-dynamic';
const TIPOS = [
  ['gc', 'Grandes contribuyentes', 'Catastros › Catastro de Grandes Contribuyentes (Excel).'],
  ['ce', 'Contribuyentes especiales', 'Opcional. También se leen solos de cada XML de compra importado.'],
  ['ar', 'Agentes de retención', 'Opcional. También se leen solos de cada XML de compra importado.'],
] as const;

export default async function Catastros() {
  await requerirAdminSistema();
  const [cuentas] = await sql<{ gc: number; ce: number; ar: number; ri: number }[]>`
    select count(*) filter (where gran_contribuyente)::int gc, count(*) filter (where contribuyente_especial)::int ce,
      count(*) filter (where agente_retencion)::int ar, count(*) filter (where rimpe)::int ri from sri_contribuyente`;
  const cargas = await sql<{ tipo: string; archivo: string | null; total: number; nuevos: number; salen: number; fecha: string; usuario: string | null }[]>`
    select c.tipo, c.archivo, c.total, c.nuevos, c.salen, to_char(c.fecha at time zone 'America/Guayaquil', 'DD/MM/YYYY HH24:MI') fecha, u.nombre_usuario usuario
    from catastro_carga c left join usuario u on u.id = c.id_usuario order by c.id desc limit 30`;
  const ultima = (t: string) => cargas.find((c) => c.tipo === t);
  const n = { gc: cuentas.gc, ce: cuentas.ce, ar: cuentas.ar } as Record<string, number>;
  return (
    <>
      <Cabecera titulo="Catastros del SRI" sub="Listas oficiales que la app usa para avisar retenciones en las compras de todas las empresas." />
      <div className="alerta info">Descargue los archivos en sri.gob.ec › Catastros. Primero se revisa el archivo (cuántos RUC entran y salen) y luego se confirma. RIMPE: {cuentas.ri} RUC leídos de los XML de compras.</div>
      <div className="grid c3 cb-catastros">
        {TIPOS.map(([t, titulo, ayuda]) => {
          const u = ultima(t);
          return (
            <div key={t} className="card">
              <h2>{titulo}</h2>
              <div className="chico"><b>{n[t]}</b> RUC registrados{u ? <> · última carga {u.fecha}</> : ' · sin carga'}</div>
              <p className="muted chico">{ayuda}</p>
              <SubirCatastro tipo={t} titulo={titulo} />
            </div>
          );
        })}
      </div>
      <div className="card sin-padding">
        <div style={{ padding: '12px 16px 0' }}><h2>Historial</h2></div>
        {cargas.length === 0 ? <Vacio>Todavía no se ha cargado ningún catastro.</Vacio> : (
          <div className="tabla-wrap"><table className="tabla tarjetas">
            <thead><tr><th>Fecha</th><th>Catastro</th><th>Archivo</th><th className="num">RUC</th><th className="num">Nuevos</th><th className="num">Salen</th><th>Usuario</th></tr></thead>
            <tbody>{cargas.map((c, i) => (
              <tr key={i}><td data-r="sub">{c.fecha}</td><td data-r="titulo">{TIPOS.find((x) => x[0] === c.tipo)?.[1] ?? c.tipo}</td><td data-r="ocultar">{c.archivo}</td>
                <td className="num" data-r="extra" data-p="RUC: ">{c.total}</td><td className="num" data-r="extra" data-p="Nuevos: ">{c.nuevos}</td><td className="num" data-r="extra" data-p="Salen: ">{c.salen}</td><td data-r="sub2">{c.usuario}</td></tr>))}
            </tbody></table></div>
        )}
      </div>
    </>
  );
}
