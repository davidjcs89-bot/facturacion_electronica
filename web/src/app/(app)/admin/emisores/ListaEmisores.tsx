'use client';
import { useActionState, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { guardarFiltroEmisores } from './actions';
import { NOMBRES_ORDEN, type OrdenEmisores } from './orden';

/** Fila que abre el emisor al tocarla en cualquier parte (salvo en enlaces y botones) */
export function FilaEmisor({ href, clase, children }: { href: string; clase: string; children: React.ReactNode }) {
  const router = useRouter();
  return (
    <tr className={`fila-clic ${clase}`} onClick={(ev) => {
      if ((ev.target as HTMLElement).closest('a,button,form,input,select')) return;
      if (window.getSelection()?.toString()) return; // dejar copiar texto
      router.push(href);
    }}>{children}</tr>
  );
}

/** Buscar (empieza solo con 3 caracteres), estado y orden: se aplican sin pulsar «Buscar» */
export function FiltrosEmisores({ q, estado, ord, dir, estados }: {
  q: string; estado: string; ord: string; dir: string; estados: Record<string, string>;
}) {
  const router = useRouter();
  const sp = useSearchParams();
  const [texto, setTexto] = useState(q);
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ir = (cambios: Record<string, string>) => {
    const n = new URLSearchParams(sp.toString());
    n.set('estado', estado); n.set('ord', ord); n.set('dir', dir);
    for (const [k, v] of Object.entries(cambios)) v ? n.set(k, v) : n.delete(k);
    n.delete('p');
    router.replace(`?${n}`);
  };
  useEffect(() => () => { if (t.current) clearTimeout(t.current); }, []);
  const v = texto.trim();
  const ayuda = v.length > 0 && v.length < 3 ? `Escriba ${3 - v.length} más para buscar…` : v ? `Resultados para «${v}»` : 'La búsqueda empieza sola al escribir 3 letras o números.';
  return (
    <>
      <form className="filtros" onSubmit={(ev) => { ev.preventDefault(); ir({ q: v }); }}>
        <div className="campo busqueda"><label>Buscar</label>
          <input name="q" value={texto} placeholder="RUC, razón social o nombre comercial" autoComplete="off"
            onChange={(ev) => {
              const nv = ev.target.value; setTexto(nv);
              if (t.current) clearTimeout(t.current);
              const s = nv.trim();
              if (s.length === 0 || s.length >= 3) t.current = setTimeout(() => ir({ q: s }), 350);
            }} />
        </div>
        <div className="campo"><label>Estado</label>
          <select value={estado} onChange={(ev) => ir({ estado: ev.target.value, q: v })}>
            <option value="visibles">Todos menos eliminados</option>
            <option value="todos">Todos</option>
            {Object.entries(estados).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select>
        </div>
        <div className="campo"><label>Ordenar por</label>
          <select value={`${ord}:${dir}`} onChange={(ev) => { const [o, d] = ev.target.value.split(':'); ir({ ord: o, dir: d, q: v }); }}>
            {(Object.keys(NOMBRES_ORDEN) as OrdenEmisores[]).flatMap((o) => [
              <option key={o + 'a'} value={`${o}:asc`}>{NOMBRES_ORDEN[o]} ▲</option>,
              <option key={o + 'd'} value={`${o}:desc`}>{NOMBRES_ORDEN[o]} ▼</option>,
            ])}
          </select>
        </div>
        <button className="btn">Buscar</button>
      </form>
      <div className="muted ayuda-busqueda">{ayuda}</div>
    </>
  );
}

/** «⚙ Filtro por defecto»: cómo se abre esta pantalla para este administrador */
export function FiltroPorDefecto({ actual }: { actual: { estado: string; ord: string; dir: string } }) {
  const [e, accion, pend] = useActionState(guardarFiltroEmisores, {} as { ok?: boolean; mensaje?: string });
  const [abierto, setAbierto] = useState(false);
  useEffect(() => { if (e.ok) setAbierto(false); }, [e]);
  return (
    <>
      <button type="button" className="btn" onClick={() => setAbierto(true)}>⚙ Filtro por defecto</button>
      {e.ok && <span className="aviso-guardado">✓ {e.mensaje}</span>}
      {abierto && (
        <div className="excel-fondo" onClick={() => !pend && setAbierto(false)}>
          <form action={accion} className="excel-ventana" style={{ maxWidth: 460 }} onClick={(ev) => ev.stopPropagation()}>
            <strong style={{ fontSize: 16 }}>Filtro por defecto</strong>
            <div className="muted" style={{ fontSize: 13 }}>Así se abrirá esta pantalla cada vez que entre (solo para usted). Viene con el filtro que tiene ahora.</div>
            {e.mensaje && !e.ok && <div className="alerta error">{e.mensaje}</div>}
            <div className="campo"><label>Estado</label>
              <select name="estado" defaultValue={actual.estado}>
                <option value="visibles">Todos menos eliminados</option><option value="todos">Todos</option>
                <option value="0">Sin confirmar</option><option value="1">Activo</option><option value="2">Inactivo</option><option value="3">Eliminado</option>
              </select>
            </div>
            <div className="campo"><label>Ordenar por</label>
              <select name="ord" defaultValue={actual.ord}>
                {(Object.keys(NOMBRES_ORDEN) as OrdenEmisores[]).map((o) => <option key={o} value={o}>{NOMBRES_ORDEN[o]}</option>)}
              </select>
            </div>
            <div className="campo"><label>Sentido</label>
              <select name="dir" defaultValue={actual.dir}>
                <option value="asc">Ascendente (A→Z, más antiguo primero)</option>
                <option value="desc">Descendente (Z→A, más reciente primero)</option>
              </select>
            </div>
            <div className="acciones cerrar-sesiones-acc">
              <button type="button" className="btn" disabled={pend} onClick={() => setAbierto(false)}>Cancelar</button>
              <button className="btn primario" disabled={pend}>{pend ? 'Guardando…' : 'Guardar'}</button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
