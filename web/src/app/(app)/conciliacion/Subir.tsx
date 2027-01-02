'use client';
import { useActionState, useState, startTransition } from 'react';
import { subirExtracto, type Estado } from './actions';

const FORMATOS = [['pichincha', 'Banco Pichincha (Excel)'], ['bancos', 'Produbanco / Guayaquil / Austro'], ['coop', 'Cooperativa (JEP, Jardín Azuayo…)'], ['auto', 'Otro banco']];

export function SubirExtracto({ cuentas }: { cuentas: { id: number; nombre: string }[] }) {
  const [r, accion, pend] = useActionState<Estado, FormData>(subirExtracto, {});
  const [cuenta, setCuenta] = useState(cuentas[0]?.id ? String(cuentas[0].id) : '');
  const [archivo, setArchivo] = useState('');
  const [debCre, setDebCre] = useState(false);
  const cols = r.columnas ?? [];
  const Sel = ({ n, opc }: { n: string; opc?: boolean }) => (
    <select name={n} defaultValue=""><option value="">{opc ? '—' : 'Elegir'}</option>{cols.map((c, i) => <option key={i} value={i}>{c}</option>)}</select>);
  return (
    <form className="card cb-form" onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => accion(fd)); }}>
      <h2>Subir estado de cuenta</h2>
      <div className="cb-grid">
        <div className="campo"><label>Cuenta</label>
          <select name="id_cuenta" value={cuenta} onChange={(e) => setCuenta(e.target.value)}>
            {cuentas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}<option value="">+ Nueva cuenta bancaria</option>
          </select></div>
        <div className="campo"><label>Banco / formato</label><select name="formato" defaultValue="auto">{FORMATOS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></div>
        {!cuenta && <div className="campo cb-ancho"><label>Nombre de la cuenta *</label><input name="nombre_cuenta" placeholder="Ej.: Banco Pichincha cta. cte. 2100…45" /></div>}
      </div>
      <label className="cb-drop"><input type="file" name="archivo" accept=".xlsx,.csv,.txt" onChange={(e) => setArchivo(e.target.files?.[0]?.name ?? '')} />
        {archivo ? <>📄 {archivo}</> : 'Toque para elegir el Excel o CSV del estado de cuenta'}</label>
      {cols.length > 0 && (
        <div className="cb-mapeo">
          <b>¿Qué columna es cada dato?</b> <span className="muted chico">Se recuerda para la próxima vez.</span>
          <input type="hidden" name="fila_titulos" value={r.filaTitulos ?? 0} />
          <div className="cb-grid">
            <div className="campo"><label>Fecha</label><Sel n="col_fecha" /></div>
            <div className="campo"><label>Detalle</label><Sel n="col_detalle" /></div>
            <label className="campo check cb-ancho"><input type="checkbox" checked={debCre} onChange={(e) => setDebCre(e.target.checked)} /> El banco separa débitos y créditos en dos columnas</label>
            {debCre ? <>
              <div className="campo"><label>Débito (sale)</label><Sel n="col_debito" /></div>
              <div className="campo"><label>Crédito (entra)</label><Sel n="col_credito" /></div>
            </> : <div className="campo"><label>Valor (negativo = sale)</label><Sel n="col_valor" /></div>}
          </div>
        </div>
      )}
      {r.mensaje && <div className={`alerta ${r.ok ? 'ok' : cols.length ? 'info' : 'error'}`}>{r.mensaje}</div>}
      <div><button className="btn primario" disabled={pend || !archivo}>{pend ? 'Leyendo…' : 'Subir y cruzar'}</button></div>
    </form>
  );
}
