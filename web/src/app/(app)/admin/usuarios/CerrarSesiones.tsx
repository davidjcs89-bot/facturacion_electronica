'use client';
import { useActionState, useEffect, useState } from 'react';
import { cerrarTodasSesiones } from './actions';
import type { EstadoForm } from '../_comun/Msg';

/** Recuadro «Cerrar todas las sesiones» con confirmación (escribir CERRAR) */
export function CerrarSesiones({ ultima }: { ultima: string | null }) {
  const [e, accion, pend] = useActionState<EstadoForm, FormData>(cerrarTodasSesiones, {});
  const [abierto, setAbierto] = useState(false);
  const [conf, setConf] = useState('');
  useEffect(() => { if (e.ok) { setAbierto(false); setConf(''); } }, [e]);
  return (
    <>
      <button type="button" className="btn peligro" onClick={() => setAbierto(true)}>🔒 Cerrar todas las sesiones</button>
      {e.ok && <span className="aviso-guardado">✓ {e.mensaje}</span>}
      {abierto && (
        <div className="excel-fondo" onClick={() => !pend && setAbierto(false)}>
          <form action={accion} className="excel-ventana" onClick={(ev) => ev.stopPropagation()}>
            <strong style={{ fontSize: 16 }}>¿Cerrar todas las sesiones del sistema?</strong>
            <div className="muted" style={{ fontSize: 13 }}>Todos los usuarios de todas las empresas saldrán del sistema. Lo que tengan sin guardar se pierde. Podrán volver a ingresar de inmediato.</div>
            <div className="muted" style={{ fontSize: 12 }}>Última vez: {ultima ?? 'nunca'}</div>
            {e.mensaje && !e.ok && <div className="alerta error">{e.mensaje}</div>}
            <div className="campo"><label>Mensaje que verán al volver a ingresar</label>
              <textarea name="mensaje" rows={2} maxLength={160} defaultValue="Estamos actualizando: vuelva a ingresar en unos minutos." /></div>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}><input type="checkbox" name="incluirme" /> Cerrar también mi sesión</label>
            <div className="campo"><label>Para confirmar escriba CERRAR</label>
              <input name="confirmar" value={conf} onChange={(ev) => setConf(ev.target.value)} autoComplete="off" /></div>
            <div className="acciones cerrar-sesiones-acc">
              <button type="button" className="btn" disabled={pend} onClick={() => setAbierto(false)}>Cancelar</button>
              <button className="btn peligro-lleno" disabled={pend || conf.trim().toUpperCase() !== 'CERRAR'}>{pend ? 'Cerrando…' : 'Sí, cerrar todas'}</button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
