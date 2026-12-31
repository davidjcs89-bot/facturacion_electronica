'use client';
import { useActionState, useState } from 'react';
import { guardarConfiguracion } from './actions';
import { Msg, type EstadoForm } from '../_comun/Msg';
import type { ConfigSuscripcion } from '@/lib/suscripcion';

export function FormConfig({ c }: { c: ConfigSuscripcion }) {
  const [e, accion, pend] = useActionState<EstadoForm, FormData>(guardarConfiguracion, {});
  const [planes, setPlanes] = useState(c.planes.map((p, i) => ({ ...p, k: i })));
  return (
    <form action={accion}>
      <Msg e={e} />
      <div className="card">
        <h2>🎁 Período de prueba</h2>
        <div className="form-grid">
          <div className="campo"><label>Días de prueba para empresas nuevas</label><input name="dias_prueba" defaultValue={c.dias_prueba} inputMode="numeric" /></div>
          <div className="muted chico" style={{ alignSelf: 'end' }}>Se aplica a las empresas que se registren desde ahora. Al registrarse reciben un mensaje y un correo de bienvenida con su período de prueba.</div>
        </div>
      </div>
      <div className="card">
        <h2>💲 Planes</h2>
        <p className="muted chico" style={{ marginTop: 0 }}>Nombre · meses · precio. Puede agregar o quitar planes.</p>
        {planes.map((p) => (
          <div className="linea-plan" key={p.k}>
            <input name="plan_nombre" defaultValue={p.nombre} placeholder="Nombre" maxLength={40} />
            <input name="plan_meses" defaultValue={p.meses} placeholder="Meses" inputMode="numeric" />
            <input name="plan_precio" defaultValue={p.precio} placeholder="Precio" inputMode="decimal" />
            <button type="button" className="btn chico peligro" onClick={() => setPlanes(planes.filter((x) => x.k !== p.k))}>Quitar</button>
          </div>
        ))}
        <button type="button" className="btn chico boton-agregar" onClick={() => setPlanes([...planes, { nombre: '', meses: 1, precio: 0, k: Date.now() }])}>+ Agregar plan</button>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 400, marginTop: 12 }}>
          <input type="checkbox" name="iva_incluido" defaultChecked={c.iva_incluido} style={{ width: 'auto' }} /> Los precios incluyen IVA
        </label>
      </div>
      <div className="card">
        <h2>🔔 Avisos de vencimiento</h2>
        <div className="form-grid">
          <div className="campo"><label>Indicador en ámbar y recuadro en Inicio desde (días antes)</label><input name="aviso_desde" defaultValue={c.aviso_desde} inputMode="numeric" /></div>
          <div className="campo"><label>Ventana al ingresar desde (días antes, una vez por día)</label><input name="ventana_desde" defaultValue={c.ventana_desde} inputMode="numeric" /></div>
          <div className="campo"><label>Correos automáticos (días antes, separados por comas)</label><input name="correos" defaultValue={c.correos.join(', ')} /></div>
          <div className="campo"><label>Días de gracia al vencer (puede entrar y pagar, no emitir)</label><input name="gracia" defaultValue={c.gracia} inputMode="numeric" /></div>
        </div>
      </div>
      <div className="card">
        <h2>💳 Payphone</h2>
        <p className="muted" style={{ margin: 0 }}>Estado: <b>sin conectar</b>. Cuando tenga su cuenta Payphone Business se conectan aquí sus claves y se activa «Pagar con tarjeta» en Mi suscripción.</p>
      </div>
      <div className="acciones" style={{ justifyContent: 'flex-end' }}>
        <button className="btn primario boton-guardar-enlaces" disabled={pend}>{pend ? 'Guardando…' : 'Guardar'}</button>
      </div>
    </form>
  );
}
