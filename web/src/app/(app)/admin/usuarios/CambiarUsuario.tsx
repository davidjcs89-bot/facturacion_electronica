'use client';
import { useActionState, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createPortal } from 'react-dom';
import { cambiarNombreUsuario, usuarioDisponible } from './actions';
import type { EstadoForm } from '../_comun/Msg';

/** Botón «Cambiar…» del nombre de usuario (solo administrador del sistema) */
export function CambiarUsuario({ id, actual, correo }: { id: number; actual: string; correo: string | null }) {
  const [abierto, setAbierto] = useState(false);
  const [e, accion, pend] = useActionState<EstadoForm, FormData>(cambiarNombreUsuario, {});
  const [nuevo, setNuevo] = useState('');
  const [chequeo, setChequeo] = useState<{ v: string; error: string | null } | null>(null);
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  const router = useRouter();
  useEffect(() => { if (e.ok) { setAbierto(false); router.refresh(); } }, [e, router]);
  const escribir = (v: string) => {
    setNuevo(v);
    if (t.current) clearTimeout(t.current);
    const s = v.trim();
    if (!s) return setChequeo(null);
    t.current = setTimeout(async () => setChequeo({ v: s, error: await usuarioDisponible(s, id) }), 300);
  };
  const listo = chequeo && chequeo.v === nuevo.trim() && !chequeo.error;
  return (
    <>
      <button type="button" className="btn" onClick={() => { setNuevo(''); setChequeo(null); setAbierto(true); }}>Cambiar…</button>
      {e.ok && <div className="alerta ok" style={{ gridColumn: '1 / -1', marginTop: 8 }}>✓ {e.mensaje}</div>}
      {abierto && (
        <div className="excel-fondo" onClick={() => !pend && setAbierto(false)}>
          {/* Formulario aparte (no anidado en el de la ficha) gracias a form="…" en los campos */}
          <div className="excel-ventana" style={{ maxWidth: 480 }} onClick={(ev) => ev.stopPropagation()}>
            <strong style={{ fontSize: 16 }}>Cambiar nombre de usuario</strong>
            <div className="muted" style={{ fontSize: 13 }}>Usuario actual: <b>{actual}</b></div>
            {e.mensaje && !e.ok && <div className="alerta error">{e.mensaje}</div>}
            <div className="campo"><label>Nuevo nombre de usuario</label>
              <input form="f-cambiar-usuario" name="nuevo" value={nuevo} onChange={(ev) => escribir(ev.target.value)} maxLength={15} autoComplete="off" placeholder="3 a 15 caracteres, sin espacios" autoFocus />
              {chequeo && chequeo.v === nuevo.trim() && (
                <div style={{ fontSize: 12, marginTop: 4, color: chequeo.error ? 'var(--danger)' : '#1e7a45' }}>{chequeo.error ?? '✓ Disponible'}</div>
              )}
            </div>
            <div className="campo"><label>Motivo (opcional)</label>
              <textarea form="f-cambiar-usuario" name="motivo" rows={2} maxLength={150} placeholder="Ej.: pidió usar el nombre de su empresa" /></div>
            {correo
              ? <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, fontWeight: 400 }}><input form="f-cambiar-usuario" type="checkbox" name="avisar" defaultChecked style={{ width: 'auto' }} /> Avisar al usuario por correo ({correo})</label>
              : <div className="muted" style={{ fontSize: 12 }}>El usuario no tiene correo: avísele por otro medio.</div>}
            <div className="alerta aviso" style={{ margin: 0 }}>Desde ahora deberá ingresar con el nuevo nombre; la clave no cambia. Si tiene la sesión abierta, puede seguir trabajando.</div>
            <div className="acciones cerrar-sesiones-acc">
              <button type="button" className="btn" disabled={pend} onClick={() => setAbierto(false)}>Cancelar</button>
              <button form="f-cambiar-usuario" className="btn primario" disabled={pend || !listo}>{pend ? 'Cambiando…' : 'Cambiar usuario'}</button>
            </div>
          </div>
        </div>
      )}
      {abierto && typeof document !== 'undefined' && <FormFuera id={id} accion={accion} />}
    </>
  );
}

/** El formulario real va fuera del formulario de la ficha (HTML no permite formularios anidados) */
function FormFuera({ id, accion }: { id: number; accion: (f: FormData) => void }) {
  return createPortal(<form id="f-cambiar-usuario" action={accion}><input type="hidden" name="id" value={id} /></form>, document.body);
}
