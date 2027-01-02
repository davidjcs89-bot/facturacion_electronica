'use client';
import { useActionState, useEffect, useMemo, useState } from 'react';
import { crearSubcuenta, quitarSubcuenta, asignarCuenta, solicitarContabilidad, cancelarSolicitud, type Estado } from './actions';

type Cuenta = { codigo: string; nombre: string; signo: string; propia: boolean };
const GRUPOS = [['1', 'Activo'], ['2', 'Pasivo'], ['3', 'Patrimonio'], ['4', 'Ingresos'], ['5', 'Costos y gastos']];

export function PlanCuentas({ cuentas }: { cuentas: Cuenta[] }) {
  const [q, setQ] = useState('');
  const [solo, setSolo] = useState(false);
  const [grupo, setGrupo] = useState('');
  const [abiertos, setAbiertos] = useState<Set<string>>(() => new Set(['1', '101', '10101', '5', '502']));
  const [padre, setPadre] = useState<Cuenta | null>(null);
  // padre de cada cuenta = la cuenta existente con el código más largo que sea prefijo
  const hijos = useMemo(() => {
    const cod = new Set(cuentas.map((c) => c.codigo));
    const h = new Map<string, Cuenta[]>();
    for (const c of cuentas) {
      let p = '';
      for (let i = c.codigo.length - 1; i > 0; i--) if (cod.has(c.codigo.slice(0, i))) { p = c.codigo.slice(0, i); break; }
      if (!h.has(p)) h.set(p, []);
      h.get(p)!.push(c);
    }
    return h;
  }, [cuentas]);
  const tog = (c: string) => setAbiertos((a) => { const n = new Set(a); if (n.has(c)) n.delete(c); else n.add(c); return n; });
  const filas: { c: Cuenta; n: number }[] = [];
  const t = q.trim().toLowerCase();
  if (t || solo) {
    for (const c of cuentas) if ((!solo || c.propia) && (!grupo || c.codigo[0] === grupo) && (!t || c.codigo.startsWith(t) || c.nombre.toLowerCase().includes(t))) filas.push({ c, n: 0 });
  } else {
    const rec = (p: string, n: number) => {
      for (const c of hijos.get(p) ?? []) {
        if (!p && grupo && c.codigo !== grupo) continue;
        filas.push({ c, n });
        if (hijos.has(c.codigo) && abiertos.has(c.codigo)) rec(c.codigo, n + 1);
      }
    };
    rec('', 0);
  }
  return (
    <>
      <div className="filtros cb-plan-filtros">
        <div className="campo"><label>Buscar por código o nombre</label><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ej.: arriendo, 10101, bancos" /></div>
        <div className="campo"><label>Mostrar</label><select value={solo ? 'p' : ''} onChange={(e) => setSolo(e.target.value === 'p')}><option value="">Todas las cuentas</option><option value="p">Solo mis subcuentas</option></select></div>
      </div>
      <div className="cb-chips" style={{ marginBottom: 10 }}>
        <button type="button" className={`cb-chip${!grupo ? ' on' : ''}`} onClick={() => setGrupo('')}>Todo</button>
        {GRUPOS.map(([g, n]) => <button type="button" key={g} className={`cb-chip${grupo === g ? ' on' : ''}`} onClick={() => { setGrupo(g); setAbiertos((a) => new Set(a).add(g)); }}>{g} {n}</button>)}
      </div>
      <div className="card sin-padding cb-arbol">
        {filas.length === 0 && <p className="muted" style={{ padding: 14 }}>Sin resultados.</p>}
        {filas.slice(0, 400).map(({ c, n }) => {
          const tiene = hijos.has(c.codigo);
          return (
            <div key={c.codigo} className={`cb-nodo${tiene ? ' t' : ''}`} style={{ paddingLeft: 8 + n * 16 }}>
              <button type="button" className="cb-tg" onClick={() => tiene && tog(c.codigo)} aria-label={tiene ? 'Abrir o cerrar' : undefined}>{tiene && !t && !solo ? (abiertos.has(c.codigo) ? '▾' : '▸') : ''}</button>
              <code>{c.codigo}</code>
              <span className="cb-nm">{c.nombre}{c.signo === 'N' && <span className="cb-resta"> (resta)</span>}{c.propia && <span className="cb-propia">propia</span>}</span>
              {c.propia && !tiene && <form action={quitarSubcuenta}><input type="hidden" name="codigo" value={c.codigo} /><button className="btn chico">Quitar</button></form>}
              <button type="button" className="btn chico" onClick={() => setPadre(c)}>+ Subcuenta</button>
            </div>
          );
        })}
      </div>
      {padre && <NuevaSub padre={padre} onCerrar={() => setPadre(null)} onCreada={() => setAbiertos((a) => new Set(a).add(padre.codigo))} />}
    </>
  );
}

function NuevaSub({ padre, onCerrar, onCreada }: { padre: Cuenta; onCerrar: () => void; onCreada: () => void }) {
  const [r, accion, pend] = useActionState<Estado, FormData>(crearSubcuenta, {});
  // Solo cuando llega una respuesta nueva (no en cada redibujo)
  useEffect(() => { if (r.ok) { onCreada(); const x = setTimeout(onCerrar, 700); return () => clearTimeout(x); } }, [r]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const f = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar(); window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f); }, [onCerrar]);
  return (
    <div className="excel-fondo" onClick={onCerrar}>
      <section className="excel-ventana cb-ventana" role="dialog" aria-label="Nueva subcuenta" onClick={(e) => e.stopPropagation()}>
        <div className="excel-cab"><strong>Nueva subcuenta</strong><button type="button" className="btn" onClick={onCerrar} aria-label="Cerrar">✕</button></div>
        <form action={accion} className="cb-form">
          <input type="hidden" name="padre" value={padre.codigo} />
          <p className="muted chico" style={{ margin: 0 }}>Debajo de: <b>{padre.codigo} {padre.nombre}</b>. El código se pone solo.</p>
          <div className="campo"><label>Nombre *</label><input name="nombre" autoFocus placeholder="Ej.: Banco Pichincha cta. cte." /></div>
          {r.mensaje && <div className={`alerta ${r.ok ? 'ok' : 'error'}`}>{r.mensaje}</div>}
          <div className="cb-pie"><button type="button" className="btn" onClick={onCerrar}>Cancelar</button><button className="btn primario" disabled={pend}>{pend ? 'Guardando…' : 'Guardar'}</button></div>
        </form>
      </section>
    </div>
  );
}

export function CuentasCategorias({ filas, cuentas }: { filas: { id: number; nombre: string; codigo: string | null }[]; cuentas: Cuenta[] }) {
  const opciones = cuentas.filter((c) => c.codigo[0] === '5' && c.codigo.length >= 7);
  return (
    <div className="card cb-mapa">
      <h2>Categorías de gasto → cuenta contable</h2>
      <p className="muted chico" style={{ marginTop: 0 }}>Cada gasto que registre en «Gastos» queda en esta cuenta. Las compras con factura van a 5010102 Compras netas locales.</p>
      {filas.map((f) => (
        <form key={f.id} action={asignarCuenta} className="cb-fila">
          <input type="hidden" name="id_categoria" value={f.id} />
          <span>{f.nombre}</span>
          <select name="codigo" defaultValue={f.codigo ?? ''} onChange={(e) => e.currentTarget.form?.requestSubmit()}>
            <option value="" disabled>Elija la cuenta</option>
            {opciones.map((c) => <option key={c.codigo} value={c.codigo}>{c.codigo} {c.nombre}</option>)}
          </select>
        </form>
      ))}
    </div>
  );
}

export function Solicitud({ estado, fecha, motivo }: { estado: number; fecha: string | null; motivo: string | null }) {
  const [r, accion, pend] = useActionState<Estado, FormData>(solicitarContabilidad, {});
  if (estado === 1 || r.ok) return (
    <div className="card cb-solicitada">
      <b>✔ Solicitud enviada{fecha ? ` el ${fecha}` : ''}</b>
      <div>Estado: <span className="cb-cat cb-pend">En revisión</span></div>
      <p className="muted chico" style={{ margin: 0 }}>Le avisaremos cuando el administrador la apruebe.</p>
      <form action={cancelarSolicitud}><button className="btn chico">Cancelar solicitud</button></form>
    </div>
  );
  return (
    <div className="card cb-vacio">
      <div className="cb-ico" aria-hidden="true">📒</div>
      <h2>La contabilidad no está activada para su empresa</h2>
      {estado === 3 && motivo && <div className="alerta error">La solicitud anterior fue rechazada: {motivo}</div>}
      <p className="muted">La activa el administrador de Si Do It. Envíe la solicitud y le avisaremos.</p>
      <ol className="cb-pasos">
        <li>Usted envía la solicitud desde aquí.</li>
        <li>El administrador la revisa y la aprueba.</li>
        <li>Aparece el menú <b>Contabilidad</b> con el plan de cuentas de la Superintendencia de Compañías.</li>
      </ol>
      <form action={accion} className="cb-form" style={{ maxWidth: 460, margin: '0 auto', textAlign: 'left' }}>
        <div className="campo"><label>Comentario para el administrador (opcional)</label><textarea name="comentario" maxLength={300} placeholder="Ej.: somos compañía limitada y necesitamos llevar contabilidad" /></div>
        {r.mensaje && !r.ok && <div className="alerta error">{r.mensaje}</div>}
        <button className="btn primario" disabled={pend}>{pend ? 'Enviando…' : 'Solicitar activación'}</button>
      </form>
    </div>
  );
}
