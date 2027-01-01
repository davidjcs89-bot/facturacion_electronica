import { requerirAdminSistema } from '@/lib/auth';
import { Cabecera, Vacio } from '@/components/ui';
import { emisoresSinUso, usuariosSinUso } from '@/lib/limpieza';
import { ESTADOS_CUENTA } from '../_comun/estados';
import { BotonLimpiar } from './Boton';

export const dynamic = 'force-dynamic';

export default async function Limpieza() {
  await requerirAdminSistema();
  const [emisores, usuarios] = await Promise.all([emisoresSinUso(), usuariosSinUso()]);
  return (
    <>
      <Cabecera titulo="Limpieza de datos sin uso" sub="Se borran solos cada noche. Nunca se borra un emisor con comprobantes autorizados o pagos." />
      <div className="alerta info">
        <b>Condición:</b> emisor creado hace más de 3 meses, ningún usuario suyo entró en 3 meses, <b>sin comprobantes autorizados</b> y sin pagos.
        Usuarios: sin empresa, creados hace más de 3 meses y sin ingresar en 3 meses.
      </div>
      <div className="card sin-padding">
        <div style={{ padding: '12px 16px 0' }}><h2>Emisores que se borrarán ({emisores.length})</h2></div>
        {emisores.length === 0 ? <Vacio>No hay emisores sin uso.</Vacio> : (
          <div className="tabla-wrap"><table className="tabla tarjetas">
            <thead><tr><th>#</th><th>RUC</th><th>Nombre</th><th>Estado</th><th>Creado</th><th>Último ingreso</th><th className="num">Documentos sin autorizar</th><th className="num">Usuarios</th></tr></thead>
            <tbody>{emisores.map((e) => (
              <tr key={e.id}>
                <td data-r="ocultar">{e.id}</td>
                <td data-r="sub">{e.ruc ?? <span className="rojo">sin RUC</span>}</td>
                <td data-r="titulo">{e.nombre}</td>
                <td data-r="estado">{ESTADOS_CUENTA[e.estado] ?? e.estado}</td>
                <td data-r="sub2" data-p="Creado ">{e.creado}</td>
                <td data-r="ocultar">{e.ultimo ?? 'nunca'}</td>
                <td data-r="extra" data-p="Documentos sin autorizar: " className="num">{e.documentos}</td>
                <td data-r="ocultar" className="num">{e.usuarios}</td>
              </tr>))}
            </tbody>
          </table></div>
        )}
      </div>
      <div className="card sin-padding">
        <div style={{ padding: '12px 16px 0' }}><h2>Usuarios sin empresa que se borrarán ({usuarios.length})</h2></div>
        {usuarios.length === 0 ? <Vacio>No hay usuarios sin uso.</Vacio> : (
          <div className="tabla-wrap"><table className="tabla tarjetas">
            <thead><tr><th>Usuario</th><th>Nombre</th><th>Creado</th><th>Último ingreso</th></tr></thead>
            <tbody>{usuarios.map((u) => (
              <tr key={u.id}><td data-r="sub">{u.usuario}</td><td data-r="titulo">{u.nombre || '—'}</td><td data-r="sub2" data-p="Creado ">{u.creado ?? '—'}</td><td data-r="ocultar">{u.ultimo ?? 'nunca'}</td></tr>))}
            </tbody>
          </table></div>
        )}
      </div>
      <BotonLimpiar total={emisores.length + usuarios.length} />
    </>
  );
}
