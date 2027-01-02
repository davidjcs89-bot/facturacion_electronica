'use client';
import { useActionState, useState } from 'react';
import { rechazarContabilidad, type Estado } from './actions';

export function Rechazar({ id, empresa }: { id: number; empresa: string }) {
  const [abierto, setAbierto] = useState(false);
  const [r, accion, pend] = useActionState<Estado, FormData>(rechazarContabilidad, {});
  return (
    <>
      <button type="button" className="btn chico" onClick={() => setAbierto(true)}>Rechazar</button>
      {abierto && !r.ok && (
        <div className="excel-fondo" onClick={() => setAbierto(false)}>
          <section className="excel-ventana cb-ventana" role="dialog" aria-label="Rechazar solicitud" onClick={(e) => e.stopPropagation()}>
            <div className="excel-cab"><strong>Rechazar solicitud</strong><button type="button" className="btn" onClick={() => setAbierto(false)} aria-label="Cerrar">✕</button></div>
            <form action={accion} className="cb-form">
              <input type="hidden" name="id" value={id} />
              <p className="muted chico" style={{ margin: 0 }}>{empresa}</p>
              <div className="campo"><label>Motivo (se le envía a la empresa)</label>
                <textarea name="motivo" maxLength={300} defaultValue="Su empresa no está obligada a llevar contabilidad. Puede seguir usando sus reportes de ventas y compras." /></div>
              {r.mensaje && <div className="alerta error">{r.mensaje}</div>}
              <div className="cb-pie"><button type="button" className="btn" onClick={() => setAbierto(false)}>Cancelar</button><button className="btn peligro-lleno" disabled={pend}>{pend ? 'Guardando…' : 'Rechazar'}</button></div>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
