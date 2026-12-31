import Link from 'next/link';
import { requerirAdminSistema } from '@/lib/auth';
import { sql } from '@/lib/db';
import { leerParams, paginaDe, type SP } from '@/lib/params';
import { Cabecera, Paginacion, Vacio } from '@/components/ui';
import { fecha } from '@/lib/formato';
import type { ContactoEmpresa } from '@/lib/contactoEmpresa';
import { CerrarSesiones } from './CerrarSesiones';
import { FiltrosUsuarios, FiltroUsuariosPorDefecto, Contactar } from './ListaUsuarios';
import { FilaEmisor as FilaClic } from '../emisores/ListaEmisores';
import { ORDENES_USUARIOS, type OrdenUsuarios } from './orden';
import { ESTADOS_CUENTA, CLASE_ESTADO } from '../_comun/estados';

const POR_PAGINA = 50;

/** «Hoy 12:20», «Ayer», «Hace 5 días»… en hora de Ecuador */
function ingreso(d: Date | null) {
  if (!d) return null;
  const ec = (x: Date) => new Date(x.toLocaleString('en-US', { timeZone: 'America/Guayaquil' }));
  const a = ec(d), h = ec(new Date());
  const dias = Math.round((new Date(h.toDateString()).getTime() - new Date(a.toDateString()).getTime()) / 864e5);
  const hora = a.toTimeString().slice(0, 5);
  return dias <= 0 ? `Hoy ${hora}` : dias === 1 ? `Ayer ${hora}` : `Hace ${dias} días`;
}

export default async function Usuarios({ searchParams }: { searchParams: SP }) {
  const s = await requerirAdminSistema();
  const p = await leerParams(searchParams);
  const [def] = await sql<{ valor: { estado?: string; ord?: string; dir?: string; rol?: string } }[]>`
    select valor from config_sistema where clave = ${'filtro_usuarios:' + s.uid}`;
  if (p.q == null && p.estado == null && p.ord == null && p.rol == null && p.k == null && def) Object.assign(p, def.valor);
  const pagina = paginaDe(p);
  const q = (p.q ?? '').trim();
  const estado = p.estado ?? 'visibles';
  const rol = p.rol === '1' || p.rol === '2' ? p.rol : '';
  const k = p.k === 'nunca' ? 'nunca' : '';
  const ord: OrdenUsuarios = (p.ord && p.ord in ORDENES_USUARIOS ? p.ord : 'id') as OrdenUsuarios;
  const dir = p.dir === 'asc' ? 'asc' : 'desc';
  const filtro = sql`where true
    ${q ? sql`and (u.nombre_usuario ilike ${'%' + q + '%'} or u.nombre ilike ${'%' + q + '%'} or u.apellido ilike ${'%' + q + '%'} or u.correo ilike ${'%' + q + '%'} or e.razon_social ilike ${'%' + q + '%'} or e.nombre_comercial ilike ${'%' + q + '%'})` : sql``}
    ${estado === 'visibles' ? sql`and u.estado <> 3` : estado && estado !== 'todos' ? sql`and u.estado = ${Number(estado)}` : sql``}
    ${rol ? sql`and u.id_rol = ${Number(rol)}` : sql``}
    ${k === 'nunca' ? sql`and u.ultimo_ingreso is null` : sql``}`;
  const [{ total }] = await sql<{ total: number }[]>`select count(*) total from usuario u left join emisor e on e.id = u.id_emisor ${filtro}`;
  const [kp] = await sql<{ todos: number; activos: number; sin_confirmar: number; nunca: number }[]>`
    select count(*) filter (where estado <> 3) todos, count(*) filter (where estado = 1) activos,
      count(*) filter (where estado = 0) sin_confirmar, count(*) filter (where estado <> 3 and ultimo_ingreso is null) nunca from usuario`;
  const filas = await sql<{ id: number; nombre_usuario: string; nombre_completo: string; correo: string | null; telefono: string | null; estado: number; id_rol: number;
    empresa: string | null; razon_social: string | null; vencido: boolean; contacto: ContactoEmpresa | null; fecha_creacion: Date; ultimo_ingreso: Date | null }[]>`
    select * from (
      select u.id, u.nombre_usuario, trim(coalesce(u.nombre, '') || ' ' || coalesce(u.apellido, '')) nombre_completo, lower(u.correo) correo,
        u.numero_telefono telefono, u.estado, u.id_rol, coalesce(nullif(e.nombre_comercial, ''), e.razon_social) empresa, e.razon_social,
        coalesce(h.fecha_hasta::date < (now() at time zone 'America/Guayaquil')::date, false) vencido,
        e.contacto, u.fecha_creacion, u.ultimo_ingreso
      from usuario u left join emisor e on e.id = u.id_emisor left join emisor_habilitacion h on h.id_emisor = u.id_emisor
      ${filtro}
    ) x order by ${sql.unsafe(ORDENES_USUARIOS[ord])} ${sql.unsafe(dir)} nulls last, id desc
    limit ${POR_PAGINA} offset ${(pagina - 1) * POR_PAGINA}`;
  const [cierre] = await sql<{ por: string; fecha: Date }[]>`
    select valor->>'por' por, fecha from config_sistema where clave = 'sesiones_cerradas'`;
  const ultima = cierre ? `${cierre.fecha.toLocaleString('es-EC', { timeZone: 'America/Guayaquil', dateStyle: 'short', timeStyle: 'short' })} · por ${cierre.por}` : null;

  const base = { q, estado, rol, ord, dir };
  const url = (cambios: Record<string, string>) => {
    const n = new URLSearchParams();
    for (const [a, b] of Object.entries({ ...base, ...cambios })) if (b) n.set(a, b);
    return `?${n}`;
  };
  const Th = ({ c, t }: { c: OrdenUsuarios; t: string }) => (
    <th className={`th-orden${ord === c ? ' activo' : ''}`}>
      <Link href={url({ ord: c, dir: ord === c ? (dir === 'asc' ? 'desc' : 'asc') : c === 'ingreso' || c === 'creado' ? 'desc' : 'asc', k })}>
        {t} <span className="flecha">{ord === c ? (dir === 'asc' ? '▲' : '▼') : '↕'}</span></Link>
    </th>
  );
  const kpis: [string, string, number, Record<string, string>][] = [
    ['todos', 'Usuarios', kp.todos, { estado: 'visibles', k: '' }],
    ['activos', 'Activos', kp.activos, { estado: '1', k: '' }],
    ['sin', 'Sin confirmar', kp.sin_confirmar, { estado: '0', k: '' }],
    ['nunca', 'Nunca ingresaron', kp.nunca, { estado: 'visibles', k: 'nunca' }],
  ];
  const kpiActual = k === 'nunca' ? 'nunca' : estado === '1' ? 'activos' : estado === '0' ? 'sin' : estado === 'visibles' ? 'todos' : '';
  const inicio = (pagina - 1) * POR_PAGINA;
  return (
    <>
      <Cabecera titulo="Usuarios" sub="Cuentas de acceso de todas las empresas">
        <CerrarSesiones ultima={ultima} />
        <FiltroUsuariosPorDefecto actual={{ estado, ord, dir, rol }} />
        <Link href="/admin/usuarios/nuevo" className="btn primario">+ Nuevo usuario</Link>
      </Cabecera>
      {p.borrado && <div className="alerta ok">✓ Usuario borrado definitivamente.</div>}
      <div className="kpis-usuarios">
        {kpis.map(([id, t, n, c]) => (
          <Link key={id} href={url({ ...c, ord, dir })} className={`card kpi-usuario${kpiActual === id ? ' sel' : ''}`}>
            <b>{n}</b><span className="muted">{t}</span>
          </Link>
        ))}
      </div>
      <FiltrosUsuarios q={q} estado={estado} rol={rol} ord={ord} dir={dir} k={k} estados={ESTADOS_CUENTA} />
      <div className="card sin-padding">
        {filas.length === 0 ? <Vacio>No hay usuarios con ese criterio.</Vacio> : (
          <div className="tabla-wrap">
            <table className="tabla tarjetas lista-emisores lista-usuarios">
              <thead><tr>
                <th className="n-fila">#</th><Th c="usuario" t="Usuario" /><Th c="nombre" t="Nombre" /><th>Correo</th><Th c="empresa" t="Empresa" />
                <th>Rol</th><Th c="estado" t="Estado" /><Th c="ingreso" t="Último ingreso" /><Th c="creado" t="Creado" /><th></th>
              </tr></thead>
              <tbody>
                {filas.map((u, i) => {
                  const ing = ingreso(u.ultimo_ingreso);
                  return (
                    <FilaClic key={u.id} href={`/admin/usuarios/${u.id}`} clase={u.estado === 2 ? 'f-inactivo' : ''}>
                      <td className="n-fila" data-r="ocultar">{inicio + i + 1}</td>
                      <td className="nowrap" data-r="sub"><Link href={`/admin/usuarios/${u.id}`}>{u.nombre_usuario}</Link></td>
                      <td data-r="titulo"><span className="n-fila-movil">{inicio + i + 1}</span>{u.nombre_completo || u.nombre_usuario}</td>
                      <td data-r="sub2">{u.correo ?? '—'}</td>
                      <td data-r="extra">
                        {u.empresa ? <>{u.empresa}{u.razon_social && u.razon_social !== u.empresa && <div className="muted solo-escritorio-bloque">{u.razon_social}</div>}</> : <span className="muted">— (todas)</span>}
                        {u.vencido && <div className="txt-vencido" style={{ fontSize: 11 }}>Habilitación vencida</div>}
                      </td>
                      <td data-r="extra"><span className={`chip-rol ${u.id_rol === 1 ? 'sistema' : 'empresa'}`}>{u.id_rol === 1 ? 'Admin sistema' : 'Admin empresa'}</span></td>
                      <td data-r="estado"><span className={`badge ${CLASE_ESTADO[u.estado] ?? 'e1'}`}>{ESTADOS_CUENTA[u.estado] ?? u.estado}</span></td>
                      <td className="nowrap" data-r="extra" title={u.ultimo_ingreso ? u.ultimo_ingreso.toLocaleString('es-EC', { timeZone: 'America/Guayaquil' }) : ''}>
                        <span className="solo-movil">Último ingreso: </span>{ing ?? <span className="txt-porvencer" style={{ fontWeight: 400 }}>Nunca ha ingresado</span>}
                      </td>
                      <td className="nowrap" data-r="ocultar">{fecha(u.fecha_creacion)}</td>
                      <td className="nowrap" data-r="extra">
                        <Contactar nombre={u.nombre_completo || u.nombre_usuario} correo={u.correo} telefono={u.telefono} empresa={u.empresa} contacto={u.contacto} />
                      </td>
                    </FilaClic>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Paginacion pagina={pagina} total={total} porPagina={POR_PAGINA} params={{ ...base, k }} />
      </div>
    </>
  );
}
