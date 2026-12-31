import Link from 'next/link';
import { requerirAdminSistema } from '@/lib/auth';
import { sql } from '@/lib/db';
import { leerParams, paginaDe, type SP } from '@/lib/params';
import { Cabecera, Paginacion, Vacio } from '@/components/ui';
import { fecha } from '@/lib/formato';
import { trabajarConEmisor, salirDelEmisor } from './actions';
import { ESTADOS_CUENTA, CLASE_ESTADO } from '../_comun/estados';
import { FiltrosEmisores, FilaEmisor, FiltroPorDefecto } from './ListaEmisores';
import { ORDENES, type OrdenEmisores } from './orden';

const POR_PAGINA = 50;

export default async function Emisores({ searchParams }: { searchParams: SP }) {
  const s = await requerirAdminSistema();
  const p = await leerParams(searchParams);
  // Sin filtros en la dirección: se usa el filtro por defecto que guardó este administrador
  const [def] = await sql<{ valor: { estado?: string; ord?: string; dir?: string } }[]>`
    select valor from config_sistema where clave = ${'filtro_emisores:' + s.uid}`;
  const sinParams = p.q == null && p.estado == null && p.ord == null && p.dir == null && p.k == null;
  if (sinParams && def) Object.assign(p, { estado: def.valor.estado ?? 'visibles', ord: def.valor.ord, dir: def.valor.dir });
  const pagina = paginaDe(p);
  const q = (p.q ?? '').trim();
  const estado = p.estado ?? 'visibles';
  const ord: OrdenEmisores = (p.ord && p.ord in ORDENES ? p.ord : 'id') as OrdenEmisores;
  const dir = p.dir === 'asc' ? 'asc' : 'desc';
  const k = ['prueba', 'porvencer', 'vencidos'].includes(p.k ?? '') ? p.k! : '';
  const HOY = sql`(now() at time zone 'America/Guayaquil')::date`;
  const filtro = sql`where true
    ${k === 'prueba' ? sql`and e.fecha_creacion >= '2026-12-31'::date and not exists (select 1 from pago_suscripcion ps where ps.id_emisor = e.id and ps.estado = 'registrado')
      and exists (select 1 from emisor_habilitacion hh where hh.id_emisor = e.id and hh.fecha_hasta::date >= ${HOY})` : sql``}
    ${k === 'porvencer' ? sql`and exists (select 1 from emisor_habilitacion hh where hh.id_emisor = e.id and hh.fecha_hasta::date between ${HOY} and ${HOY} + 30)` : sql``}
    ${k === 'vencidos' ? sql`and exists (select 1 from emisor_habilitacion hh where hh.id_emisor = e.id and hh.fecha_hasta::date < ${HOY})` : sql``}
    ${q ? sql`and (e.ruc like ${q + '%'} or e.razon_social ilike ${'%' + q + '%'} or e.nombre_comercial ilike ${'%' + q + '%'})` : sql``}
    ${estado === 'visibles' ? sql`and e.estado <> 3` : estado && estado !== 'todos' ? sql`and e.estado = ${Number(estado)}` : sql``}`;
  const [{ total }] = await sql<{ total: number }[]>`select count(*) total from emisor e ${filtro}`;
  const [kp] = await sql<{ todos: number; activos: number; prueba: number; porvencer: number; vencidos: number; inactivos: number }[]>`
    select count(*) filter (where e.estado <> 3) todos, count(*) filter (where e.estado = 1) activos,
      count(*) filter (where e.estado <> 3 and e.fecha_creacion >= '2026-12-31'::date and h.fecha_hasta::date >= ${HOY} and not exists (select 1 from pago_suscripcion ps where ps.id_emisor = e.id and ps.estado = 'registrado')) prueba,
      count(*) filter (where e.estado <> 3 and h.fecha_hasta::date between ${HOY} and ${HOY} + 30) porvencer,
      count(*) filter (where e.estado <> 3 and h.fecha_hasta::date < ${HOY}) vencidos,
      count(*) filter (where e.estado = 2) inactivos
    from emisor e left join emisor_habilitacion h on h.id_emisor = e.id`;
  const kpis: [string, string, number, Record<string, string>][] = [
    ['todos', 'Emisores', kp.todos, { estado: 'visibles', k: '' }], ['activos', 'Activos', kp.activos, { estado: '1', k: '' }],
    ['prueba', 'En prueba', kp.prueba, { estado: 'visibles', k: 'prueba' }], ['porvencer', 'Vencen en 30 días', kp.porvencer, { estado: 'visibles', k: 'porvencer' }],
    ['vencidos', 'Vencidos', kp.vencidos, { estado: 'visibles', k: 'vencidos' }], ['inactivos', 'Inactivos', kp.inactivos, { estado: '2', k: '' }],
  ];
  const filas = await sql<{ id: number; ruc: string; razon_social: string; nombre_comercial: string; estado: number; ambiente: string;
    fecha_hasta: Date | null; vencido: boolean; por_vencer: boolean; desde: Date | null; usuarios: number; ultima: Date | null }[]>`
    select * from (
      select e.id, e.ruc, e.razon_social, e.nombre_comercial, e.estado, a.descripcion_ambiente ambiente, h.fecha_hasta,
        coalesce(h.fecha_hasta::date < (now() at time zone 'America/Guayaquil')::date, false) vencido,
        coalesce(h.fecha_hasta::date between (now() at time zone 'America/Guayaquil')::date
          and (now() at time zone 'America/Guayaquil')::date + 30, false) por_vencer,
        e.fecha_creacion desde,
        (select count(*) from usuario u where u.id_emisor = e.id and u.estado = 1) usuarios,
        (select max(f.fecha_emision) from factura f where f.id_emisor = e.id) ultima
      from emisor e join tipo_ambientes a on a.id = e.tipo_ambiente
      left join emisor_habilitacion h on h.id_emisor = e.id
      ${filtro}
    ) x
    order by ${sql.unsafe(ORDENES[ord])} ${sql.unsafe(dir)} nulls last, id desc
    limit ${POR_PAGINA} offset ${(pagina - 1) * POR_PAGINA}`;

  const enlaceOrden = (c: OrdenEmisores) => {
    const n = new URLSearchParams();
    if (q) n.set('q', q);
    n.set('estado', estado);
    n.set('ord', c);
    n.set('dir', ord === c ? (dir === 'asc' ? 'desc' : 'asc') : c === 'nombre' || c === 'ambiente' || c === 'estado' ? 'asc' : 'desc');
    return `?${n}`;
  };
  const Th = ({ c, t }: { c: OrdenEmisores; t: string }) => (
    <th className={`th-orden${ord === c ? ' activo' : ''}`}>
      <Link href={enlaceOrden(c)}>{t} <span className="flecha">{ord === c ? (dir === 'asc' ? '▲' : '▼') : '↕'}</span></Link>
    </th>
  );
  const inicio = (pagina - 1) * POR_PAGINA;
  return (
    <>
      <Cabecera titulo="Emisores" sub="Empresas registradas en el sistema">
        <FiltroPorDefecto actual={{ estado, ord, dir }} />
        {s.emisorId && <form action={salirDelEmisor}><button className="btn">Salir del emisor actual</button></form>}
      </Cabecera>
      <div className="kpis-usuarios kpis-emisores">
        {kpis.map(([id, t, n, c]) => {
          const sel = k ? k === id : (id === 'todos' && estado === 'visibles') || (id === 'activos' && estado === '1') || (id === 'inactivos' && estado === '2');
          const u = new URLSearchParams({ ...(q ? { q } : {}), estado: c.estado, ord, dir, ...(c.k ? { k: c.k } : {}) });
          return <Link key={id} href={`?${u}`} className={`card kpi-usuario${sel ? ' sel' : ''}`}><b>{n}</b><span className="muted">{t}</span></Link>;
        })}
      </div>
      <FiltrosEmisores q={q} estado={estado} ord={ord} dir={dir} estados={ESTADOS_CUENTA} />
      <div className="leyenda-emisores">
        <span><i className="l-vencido" />Vencido</span><span><i className="l-porvencer" />Vence en 30 días o menos</span>
        <span>Toque cualquier parte de la fila para abrir el emisor</span>
      </div>
      <div className="card sin-padding">
        {filas.length === 0 ? <Vacio>No hay emisores con ese criterio.</Vacio> : (
          <div className="tabla-wrap">
            <table className="tabla tarjetas lista-emisores">
              <thead><tr>
                <th className="n-fila">#</th><th>RUC</th><Th c="nombre" t="Razón social" /><Th c="ambiente" t="Ambiente" /><Th c="estado" t="Estado" />
                <Th c="hasta" t="Habilitado hasta" /><Th c="desde" t="Cliente desde" /><th className="num">Usuarios</th><Th c="ultima" t="Última factura" /><th></th>
              </tr></thead>
              <tbody>
                {filas.map((e, i) => (
                  <FilaEmisor key={e.id} href={`/admin/emisores/${e.id}`}
                    clase={`${e.vencido ? 'f-vencido' : e.por_vencer ? 'f-porvencer' : ''}${e.estado !== 1 ? ' f-inactivo' : ''}`}>
                    <td className="n-fila" data-r="ocultar">{inicio + i + 1}</td>
                    <td className="nowrap" data-r="sub"><Link href={`/admin/emisores/${e.id}`}>{e.ruc}</Link></td>
                    <td data-r="titulo"><span className="n-fila-movil">{inicio + i + 1}</span>{e.razon_social}
                      {e.nombre_comercial && e.nombre_comercial !== e.razon_social && <div className="muted" style={{ fontWeight: 400 }}>{e.nombre_comercial}</div>}</td>
                    <td data-r="sub2">{e.ambiente}</td>
                    <td data-r="estado"><span className={`badge ${CLASE_ESTADO[e.estado] ?? 'e1'}`}>{ESTADOS_CUENTA[e.estado] ?? e.estado}</span></td>
                    <td className="nowrap" data-r="extra">
                      <span className="solo-movil">Habilitado hasta </span>
                      <span className={e.vencido ? 'txt-vencido' : e.por_vencer ? 'txt-porvencer' : ''}>{e.fecha_hasta ? fecha(e.fecha_hasta) : '—'}</span>
                    </td>
                    <td className="nowrap" data-r="extra"><span className="solo-movil">Cliente desde </span>{e.desde ? fecha(e.desde) : '—'}</td>
                    <td className="num" data-r="ocultar">{e.usuarios}</td>
                    <td className="nowrap" data-r="extra"><span className="solo-movil">Última factura </span>{e.ultima ? fecha(e.ultima) : '—'}</td>
                    <td className="nowrap" data-r="extra">
                      {s.emisorId === e.id ? <span className="badge e4">Actual</span> : (
                        <form action={trabajarConEmisor}><input type="hidden" name="id" value={e.id} /><button className="btn chico">Trabajar con este</button></form>
                      )}
                    </td>
                  </FilaEmisor>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Paginacion pagina={pagina} total={total} porPagina={POR_PAGINA} params={{ ...p, q, estado, ord, dir, k }} />
      </div>
    </>
  );
}
