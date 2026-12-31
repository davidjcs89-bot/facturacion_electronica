'use client';
import { useActionState, useState } from 'react';
import { borrarUsuarioDefinitivo } from './actions';
import type { EstadoForm } from '../_comun/Msg';

/** «Borrar definitivamente»: solo para usuarios sin ningún registro; se confirma escribiendo BORRAR */
export function BorrarDefinitivo({ id, usuario, motivos }: { id: number; usuario: string; motivos: string[] }) {
  const [e, accion, pend] = useActionState<EstadoForm, FormData>(borrarUsuarioDefinitivo, {});
  const [abierto, setAbierto] = useState(false);
  const [conf, setConf] = useState('');
  if (motivos.length) {
    return (
      <div className="muted borrar-def-no">
        No se puede borrar definitivamente: {motivos.join('; ')}. Use «Eliminar usuario» para darlo de baja.
      </div>
    );
  }
  return (
    <>
      <button type="button" className="btn peligro" onClick={() => setAbierto(true)}>🗑 Borrar definitivamente</button>
      {abierto && (
        <div className="excel-fondo" onClick={() => !pend && setAbierto(false)}>
          <form action={accion} className="excel-ventana" style={{ maxWidth: 460 }} onClick={(ev) => ev.stopPropagation()}>
            <input type="hidden" name="id" value={id} />
            <strong style={{ fontSize: 16 }}>¿Borrar definitivamente a «{usuario}»?</strong>
            <div className="muted" style={{ fontSize: 13 }}>
              Este usuario no tiene ningún registro: su empresa no tiene comprobantes, no tiene datos de clientes y nunca ingresó.
              Se borra por completo junto con su historial. <b>No se puede deshacer.</b>
            </div>
            {e.mensaje && <div className="alerta error">{e.mensaje}</div>}
            <div className="campo"><label>Para confirmar escriba BORRAR</label>
              <input name="confirmar" value={conf} onChange={(ev) => setConf(ev.target.value)} autoComplete="off" /></div>
            <div className="acciones cerrar-sesiones-acc">
              <button type="button" className="btn" disabled={pend} onClick={() => setAbierto(false)}>Cancelar</button>
              <button className="btn peligro-lleno" disabled={pend || conf.trim().toUpperCase() !== 'BORRAR'}>{pend ? 'Borrando…' : 'Sí, borrar'}</button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
