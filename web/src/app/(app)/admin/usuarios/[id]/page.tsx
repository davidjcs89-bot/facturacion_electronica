import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requerirAdminSistema } from '@/lib/auth';
import { sql } from '@/lib/db';
import { leerParams, type SP } from '@/lib/params';
import { Alerta, Cabecera } from '@/components/ui';
import { FormUsuario } from '../FormUsuario';
import { opcionesUsuario } from '../datos';
import { eliminarUsuario } from '../actions';
import { BotonBorrar } from '../../_comun/BotonBorrar';
import { BorrarDefinitivo } from '../BorrarDefinitivo';
import { motivosParaNoBorrar, motivoParaNoEliminar } from '@/lib/historialUsuario';
import { ContactoCard } from '@/components/ContactoEmpresa';
import type { ContactoEmpresa } from '@/lib/contactoEmpresa';

export default async function EditarUsuario({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const s = await requerirAdminSistema();
  const id = Number((await params).id) || 0;
  const p = await leerParams(searchParams);
  const [u] = await sql`
    select id, nombre_usuario, nombre, apellido, correo, numero_telefono, direccion_dom_cuenta, ciudad, provincia,
      estado, id_categoria, id_rol, id_emisor, notificaciones
    from usuario where id = ${id}`;
  if (!u) notFound();
  const op = await opcionesUsuario();
  const motivos = await motivosParaNoBorrar(id, s.uid);
  const noEliminar = await motivoParaNoEliminar(id, s.uid);
  const historial = await sql<{ id: number; campo: string; antes: string | null; despues: string | null; motivo: string | null; por: string; avisado: boolean; fecha: Date }[]>`
    select id, campo, antes, despues, motivo, por, avisado, fecha from usuario_historial where id_usuario = ${id} order by fecha desc, id desc limit 100`;
  const [emp] = u.id_emisor ? await sql<{ empresa: string; contacto: ContactoEmpresa | null }[]>`
    select coalesce(nullif(nombre_comercial, ''), razon_social) empresa, contacto from emisor where id = ${u.id_emisor}` : [];
  return (
    <>
      <Cabecera titulo={u.nombre_usuario} sub={`${u.nombre} ${u.apellido}`}><Link className="btn" href="/admin/usuarios">Volver</Link></Cabecera>
      {p.guardado && <Alerta tipo="ok">Usuario guardado.</Alerta>}
      {p.error === 'propio' && <Alerta tipo="error">No puede eliminar su propio usuario.</Alerta>}
      {p.error === 'registros' && <Alerta tipo="error">No se puede eliminar: su empresa tiene comprobantes y registros. Póngalo en estado Inactivo.</Alerta>}
      <FormUsuario u={u} {...op} />
      {emp && <ContactoCard c={emp.contacto} titulo={`📇 Contacto de la empresa · ${emp.empresa}`} />}
      <div className="card historial-usuario">
        <h2>🕘 Historial de cambios del usuario</h2>
        {historial.length === 0 ? <p className="muted" style={{ margin: 0 }}>Sin cambios registrados (el historial empezó el 31/12/2026).</p> : historial.map((h) => (
          <div className="hu-fila" key={h.id}>
            <div>
              {h.antes != null && <><span className="hu-antes">{h.antes}</span> → </>}<b>{h.despues ?? '—'}</b>
            </div>
            <div className="muted" style={{ fontSize: 12 }}>
              {h.campo} · {h.fecha.toLocaleString('es-EC', { timeZone: 'America/Guayaquil', dateStyle: 'short', timeStyle: 'short' })} · por {h.por}
              {h.motivo ? ` · Motivo: ${h.motivo}` : ''}{h.avisado ? ' · se avisó por correo' : ''}
            </div>
          </div>
        ))}
      </div>
<div className="acciones-borrar">
        {noEliminar ? <div className="muted borrar-def-no">🔒 No se puede eliminar: {noEliminar}</div> : (
              <form action={eliminarUsuario}><input type="hidden" name="id" value={id} /><BotonBorrar texto="Eliminar usuario" pregunta="¿Dar de baja este usuario? No podrá ingresar." /></form>
        )}
        {!noEliminar && <BorrarDefinitivo id={id} usuario={u.nombre_usuario} motivos={motivos} />}
      </div>
    </>
  );
}
