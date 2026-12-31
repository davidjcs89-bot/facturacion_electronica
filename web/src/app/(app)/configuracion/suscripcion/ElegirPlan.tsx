'use client';
import { useActionState, useState } from 'react';
import { avisarPago } from './actions';
import type { EstadoForm } from '../../admin/_comun/Msg';

type Plan = { nombre: string; meses: number; precio: number };

/** Planes, pago con tarjeta (Payphone, se conecta al final) y aviso de pago por transferencia */
export function ElegirPlan({ planes, ivaIncluido, hasta }: { planes: Plan[]; ivaIncluido: boolean; hasta: string }) {
  const base = planes.find((p) => p.meses === 1);
  const [sel, setSel] = useState(planes[planes.length - 1]?.nombre ?? '');
  const [e, accion, pend] = useActionState<EstadoForm, FormData>(avisarPago, {});
  const plan = planes.find((p) => p.nombre === sel);
  return (
    <>
      <h2 style={{ margin: '4px 0 10px' }}>Elija su plan</h2>
      <div className="planes-sus">
        {planes.map((p) => {
          const ahorro = base && p.meses > 1 ? base.precio * p.meses - p.precio : 0;
          return (
            <button type="button" key={p.nombre} className={`plan-sus${sel === p.nombre ? ' sel' : ''}`} onClick={() => setSel(p.nombre)}>
              {ahorro > 0 && <span className="plan-tag">Ahorra ${ahorro.toFixed(0)}</span>}
              <span className="muted">{p.nombre}</span>
              <span className="plan-precio">${p.precio % 1 ? p.precio.toFixed(2) : p.precio}</span>
              <span className="muted chico">
                {p.meses === 1 ? 'por mes' : `por ${p.meses} meses (equivale a $${(p.precio / p.meses).toFixed(2)}/mes)`} · {ivaIncluido ? 'IVA incluido' : '+ IVA'}
              </span>
            </button>
          );
        })}
      </div>
      <div className="card" style={{ marginTop: 14 }}>
        <p className="muted chico" style={{ marginTop: 0 }}>Al pagar, su habilitación se extiende desde el {hasta} (no pierde los días que le quedan).</p>
        <div className="payphone-caja">
          <b>💳 Pagar con tarjeta (Payphone)</b>
          <div className="muted chico" style={{ margin: '4px 0 10px' }}>Se pagará en la página segura de Payphone; nuestro sistema nunca ve los datos de su tarjeta.</div>
          <button type="button" className="btn primario" style={{ width: '100%' }} disabled title="Disponible pronto">
            Pagar ${plan ? plan.precio.toFixed(2) : ''} con tarjeta · disponible pronto
          </button>
        </div>
        <form action={accion} style={{ marginTop: 12 }}>
          <input type="hidden" name="plan" value={sel} />
          {e.mensaje && <div className={`alerta ${e.ok ? 'ok' : 'error'}`}>{e.mensaje}</div>}
          <div className="campo"><label>¿Ya pagó por transferencia? Número de comprobante (opcional)</label><input name="referencia" maxLength={80} /></div>
          <button className="btn" style={{ width: '100%' }} disabled={pend || !plan}>{pend ? 'Enviando…' : `Ya pagué el plan ${sel.toLowerCase()}: avisar al administrador`}</button>
        </form>
      </div>
    </>
  );
}
