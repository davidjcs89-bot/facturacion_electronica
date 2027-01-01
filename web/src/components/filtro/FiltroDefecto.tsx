'use client';
import { useActionState, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { guardarFiltroDefecto, quitarFiltroDefecto, type EstadoFiltro } from './acciones';

const PERIODOS: [string, string][] = [['todo', 'Todo'], ['hoy', 'Hoy'], ['este_mes', 'Este mes'], ['d7', 'Últimos 7 días'], ['d30', 'Últimos 30 días'], ['mes_anterior', 'Mes anterior'], ['este_anio', 'Este año']];

/** Botón «⚙ Filtro por defecto» de una lista de transacciones */
export function FiltroDefecto({ pantalla, titulo, estados, conPeriodo = true, conValor = true, guardado }: {
  pantalla: string; titulo: string; estados: [string, string][]; conPeriodo?: boolean; conValor?: boolean;
  guardado: { periodo?: string; estado?: string; orden?: string } | null;
}) {
  const [abierto, setAbierto] = useState(false);
  const [g, guardar, pg] = useActionState<EstadoFiltro, FormData>(guardarFiltroDefecto, {});
  const [q, quitar, pq] = useActionState<EstadoFiltro, FormData>(quitarFiltroDefecto, {});
  const router = useRouter();
  const msg = g.mensaje ? g : q;
  // Al guardar o quitar: volver a abrir la lista limpia para que se vea el filtro aplicado
  useEffect(() => { if (g.ok || q.ok) { const t = setTimeout(() => { setAbierto(false); router.push(`/${pantalla}`); router.refresh(); }, 700); return () => clearTimeout(t); } }, [g, q, pantalla, router]);
  const ordenes: [string, string][] = [['recientes', 'Más recientes primero'], ['antiguos', 'Más antiguos primero'], ...(conValor ? [['valor', 'Mayor valor primero'] as [string, string]] : [])];
  return (
    <>
      <button type="button" className="btn" onClick={() => setAbierto(true)}>⚙ Filtro por defecto</button>
      {abierto && (
        <div className="excel-fondo" onClick={() => setAbierto(false)}>
          <section className="excel-ventana fd-ventana" role="dialog" aria-label="Filtro por defecto" onClick={(e) => e.stopPropagation()}>
            <div className="excel-cab"><strong>Filtro por defecto · {titulo}</strong><button type="button" className="btn" onClick={() => setAbierto(false)} aria-label="Cerrar">✕</button></div>
            <p className="muted chico" style={{ margin: 0 }}>Así se abrirá esta pantalla cada vez que entre desde el menú. Solo para su usuario.</p>
            <form action={guardar} className="fd-form">
              <input type="hidden" name="pantalla" value={pantalla} />
              {conPeriodo && (
                <div className="campo"><label>Periodo</label>
                  <select name="periodo" defaultValue={guardado?.periodo ?? 'todo'}>{PERIODOS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
                </div>
              )}
              {estados.length > 0 && (
                <div className="campo"><label>Estado</label>
                  <select name="estado" defaultValue={guardado?.estado ?? ''}><option value="">Todos</option>{estados.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
                </div>
              )}
              <div className="campo"><label>Ordenar por</label>
                <select name="orden" defaultValue={guardado?.orden ?? 'recientes'}>{ordenes.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
              </div>
              <label className="fd-check"><input type="checkbox" name="todas" /> Usar este mismo filtro en todas las transacciones (facturas, notas de crédito y débito, retenciones, guías, liquidaciones, proformas, pedidos y compras)</label>
              {conPeriodo && <p className="muted chico" style={{ margin: 0 }}>El periodo se calcula cada día: «Este mes» siempre es el mes actual.</p>}
              {msg.mensaje && <div className={`alerta ${msg.ok ? 'ok' : 'error'}`}>{msg.mensaje}</div>}
              <div className="fd-pie">
                {guardado ? <button type="submit" formAction={quitar} className="btn" disabled={pq}>Quitar filtro por defecto</button> : <span />}
                <button className="btn primario" disabled={pg}>{pg ? 'Guardando…' : 'Guardar'}</button>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  );
}

/** Etiqueta que avisa que la lista se abrió con el filtro por defecto */
export function AvisoFiltroDefecto({ texto, pantalla }: { texto: string; pantalla: string }) {
  if (!texto) return null;
  return <div className="fd-chip">⚙ Abierto con su filtro por defecto: <b>{texto}</b> · <a href={`/${pantalla}?q=`}>ver todo</a></div>;
}
