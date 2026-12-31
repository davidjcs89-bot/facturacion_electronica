'use client';
import { useActionState, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { registrarPago } from './actions';
import type { EstadoForm } from '../_comun/Msg';

type Plan = { nombre: string; meses: number; precio: number };

/** Ventana «Registrar pago»: extiende la fecha de habilitación */
export function RegistrarPago({ idEmisor, empresa, planes, planSugerido, hoy }: { idEmisor: number; empresa: string; planes: Plan[]; planSugerido?: string | null; hoy: string }) {
  const [abierto, setAbierto] = useState(false);
  const [e, accion, pend] = useActionState<EstadoForm, FormData>(registrarPago, {});
  const router = useRouter();
  useEffect(() => { if (e.ok) { setAbierto(false); router.refresh(); } }, [e, router]);
  return (
    <>
      <button type="button" className="btn chico" onClick={() => setAbierto(true)}>Registrar pago</button>
      {e.ok && <div className="alerta ok" style={{ marginTop: 6, fontSize: 12 }}>✓ {e.mensaje}</div>}
      {abierto && (
        <div className="excel-fondo" onClick={() => !pend && setAbierto(false)}>
          <form action={accion} className="excel-ventana" style={{ maxWidth: 480 }} onClick={(ev) => ev.stopPropagation()}>
            <input type="hidden" name="id_emisor" value={idEmisor} />
            <strong style={{ fontSize: 16 }}>Registrar pago · {empresa}</strong>
            {e.mensaje && !e.ok && <div className="alerta error">{e.mensaje}</div>}
            <div className="form-grid">
              <div className="campo"><label>Plan</label><select name="plan" defaultValue={planSugerido ?? planes[0]?.nombre}>
                {planes.map((p) => <option key={p.nombre} value={p.nombre}>{p.nombre} · ${p.precio.toFixed(2)}</option>)}</select></div>
              <div className="campo"><label>Medio</label><select name="medio">
                {['Transferencia', 'Efectivo', 'Depósito', 'Tarjeta (Payphone)', 'Otro'].map((m) => <option key={m}>{m}</option>)}</select></div>
              <div className="campo"><label>Fecha de pago</label><input type="date" name="fecha_pago" defaultValue={hoy} /></div>
              <div className="campo"><label>Referencia (opcional)</label><input name="referencia" maxLength={80} placeholder="N.º de comprobante" /></div>
            </div>
            <div className="muted chico">La habilitación se extiende desde su vencimiento (o desde hoy si ya venció), sin perder días.</div>
            <div className="acciones cerrar-sesiones-acc">
              <button type="button" className="btn" disabled={pend} onClick={() => setAbierto(false)}>Cancelar</button>
              <button className="btn primario" disabled={pend}>{pend ? 'Registrando…' : 'Registrar'}</button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
