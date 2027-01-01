'use client';
import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Estado } from '@/components/ui';
import { AccionesComprobante } from './Acciones';
import { consultarVarios, anularVarios } from './actions';

export type DocRevision = {
  tipo: number; id: number; nombre: string; ruta: string; numero: string | null; fecha: string; estado: number;
  borrador: boolean; cliente: string | null; total: number | null; mensaje: string | null;
  lineas: { codigo: string; nombre: string; cantidad: number; iva: string; noVigente: boolean }[];
};

/** Códigos del SRI que no son un rechazo definitivo: el comprobante podría estar autorizado */
const PODRIA_ESTAR = ['70', '90', '45', 'sin'];

function grupoDe(d: DocRevision): { k: string; t: string } {
  if (d.borrador) return { k: 'borrador', t: 'Borradores sin número' };
  const m = (d.mensaje ?? '').replace(/\s+/g, ' ').trim().match(/^(\d{1,3})\s*([A-ZÁÉÍÓÚÑ ]{4,}?)(?=[A-Z][a-zá-ú]|\s---|$)/);
  if (m) {
    const txt = m[2].trim().replace(/(.{6,})ERROR$/, '$1');
    return { k: m[1], t: `${m[1]} · ${txt.charAt(0)}${txt.slice(1).toLowerCase()}` };
  }
  return { k: 'sin', t: 'Sin respuesta del SRI' };
}

const fechaTxt = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');
const dinero = (n: number) => n.toLocaleString('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function RevisionGranel({ docs }: { docs: DocRevision[] }) {
  const router = useRouter();
  const conGrupo = useMemo(() => docs.map((d) => ({ ...d, g: grupoDe(d) })), [docs]);
  const grupos = useMemo(() => {
    const m = new Map<string, { t: string; n: number }>();
    for (const d of conGrupo) { const x = m.get(d.g.k) ?? { t: d.g.t, n: 0 }; x.n++; m.set(d.g.k, x); }
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n);
  }, [conGrupo]);
  const [grupo, setGrupo] = useState('todos');
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [ventana, setVentana] = useState<'' | 'consultar' | 'anular'>('');
  const [devolver, setDevolver] = useState(false);
  const [entiendo, setEntiendo] = useState(false);
  const [avance, setAvance] = useState<{ hechos: number; total: number; aut: number; no: number; sin: number; err: number } | null>(null);
  const [resultado, setResultado] = useState('');
  const [trabajando, empezar] = useTransition();

  const visibles = grupo === 'todos' ? conGrupo : conGrupo.filter((d) => d.g.k === grupo);
  const clave = (d: { tipo: number; id: number }) => `${d.tipo}-${d.id}`;
  const elegidos = conGrupo.filter((d) => sel.has(clave(d)));
  const todosVisibles = visibles.length > 0 && visibles.every((d) => sel.has(clave(d)));
  const riesgosos = elegidos.filter((d) => !d.borrador && PODRIA_ESTAR.includes(d.g.k)).length;
  const conClave = elegidos.filter((d) => !d.borrador);

  function marcar(d: DocRevision, v: boolean) { const n = new Set(sel); if (v) n.add(clave(d)); else n.delete(clave(d)); setSel(n); }
  function marcarTodos(v: boolean) { const n = new Set(sel); for (const d of visibles) { if (v) n.add(clave(d)); else n.delete(clave(d)); } setSel(n); }
  function cerrar() { setVentana(''); setAvance(null); setResultado(''); setEntiendo(false); }
  function abrir(v: 'consultar' | 'anular') { setAvance(null); setResultado(''); setEntiendo(false); setDevolver(false); setVentana(v); }

  function consultar() {
    const lista = conClave.map((d) => ({ tipo: d.tipo, id: d.id }));
    empezar(async () => {
      const a = { hechos: 0, total: lista.length, aut: 0, no: 0, sin: 0, err: 0 };
      setAvance({ ...a });
      for (let i = 0; i < lista.length; i += 5) {
        try {
          const r = await consultarVarios(lista.slice(i, i + 5));
          for (const x of r) { if (x.resultado === 'autorizado') a.aut++; else if (x.resultado === 'no') a.no++; else if (x.resultado === 'sin_clave') a.sin++; else a.err++; }
        } catch { a.err += Math.min(5, lista.length - i); }
        a.hechos = Math.min(i + 5, lista.length);
        setAvance({ ...a });
      }
      setSel(new Set());
      router.refresh();
    });
  }

  function anular() {
    empezar(async () => {
      const r = await anularVarios(elegidos.map((d) => ({ tipo: d.tipo, id: d.id })), devolver);
      setResultado(r.mensaje ?? '');
      if (r.ok) { setSel(new Set()); router.refresh(); }
    });
  }

  return (
    <>
      <div className="rg-grupos">
        <button type="button" className={`rg-grupo${grupo === 'todos' ? ' on' : ''}`} onClick={() => setGrupo('todos')}>Todos <b>{conGrupo.length}</b></button>
        {grupos.map(([k, g]) => (
          <button type="button" key={k} className={`rg-grupo${grupo === k ? ' on' : ''}`} onClick={() => setGrupo(k)}>
            {PODRIA_ESTAR.includes(k) ? '⚠ ' : ''}{g.t} <b>{g.n}</b>
          </button>
        ))}
      </div>
      <div className="card sin-padding">
        <label className="rg-selbar">
          <input type="checkbox" checked={todosVisibles} onChange={(e) => marcarTodos(e.target.checked)} />
          <span>Seleccionar {grupo === 'todos' ? 'todos' : 'todo el grupo'} ({visibles.length})</span>
        </label>
        {visibles.map((d) => (
          <div key={clave(d)} className="fila-revision rg-fila">
            <input type="checkbox" className="rg-check" checked={sel.has(clave(d))} onChange={(e) => marcar(d, e.target.checked)} aria-label="Elegir" />
            <div className="rg-cuerpo">
              <div className="fila">
                <strong>{d.cliente ?? d.nombre}</strong>
                {d.total != null && <strong>${dinero(d.total)}</strong>}
              </div>
              <div className="fila muted" style={{ fontSize: 13 }}>
                <span>{d.nombre} {d.numero || `borrador #${d.id}`} · {fechaTxt(d.fecha)}</span>
                <Estado id={d.estado} />
              </div>
              {PODRIA_ESTAR.includes(d.g.k) && !d.borrador && <div className="rg-ojo">⚠ Podría estar autorizado en el SRI: consúltelo antes de anular</div>}
              {d.lineas.length > 0 && <LineasIva lineas={d.lineas} />}
              <AccionesComprobante tipo={d.tipo} id={d.id} ruta={d.ruta} borrador={d.borrador} tieneClave={!d.borrador} mensaje={d.mensaje} />
            </div>
          </div>
        ))}
      </div>

      {elegidos.length > 0 && (
        <div className="rg-barra">
          <span><b>{elegidos.length}</b> {elegidos.length === 1 ? 'elegido' : 'elegidos'}</span>
          <span className="rg-botones">
            <button type="button" className="btn" disabled={!conClave.length} onClick={() => abrir('consultar')}>🔎 Consultar al SRI{conClave.length !== elegidos.length ? ` (${conClave.length})` : ''}</button>
            <button type="button" className="btn peligro" onClick={() => abrir('anular')}>Anular en el sistema</button>
            <button type="button" className="btn" onClick={() => setSel(new Set())} aria-label="Quitar selección">✕</button>
          </span>
        </div>
      )}

      {ventana && (
        <div className="excel-fondo" onClick={() => !trabajando && cerrar()}>
          <section className="excel-ventana rg-ventana" role="dialog" onClick={(e) => e.stopPropagation()}>
            {ventana === 'consultar' ? (
              <>
                <div className="excel-cab"><strong>Consultar al SRI · {conClave.length}</strong><button type="button" className="btn" disabled={trabajando} onClick={cerrar}>✕</button></div>
                <p className="muted chico" style={{ margin: 0 }}>Solo pregunta al SRI si cada comprobante ya está autorizado. <b>No envía nada</b> y no manda correos a los clientes. Los autorizados pasan a «Autorizado» y salen de Revisión.
                  {conClave.length !== elegidos.length && ` Los ${elegidos.length - conClave.length} borradores sin número no se consultan: nunca llegaron al SRI.`}</p>
                {avance && (
                  <>
                    <div className="rg-prog"><i style={{ width: `${(avance.hechos / Math.max(avance.total, 1)) * 100}%` }} /></div>
                    <div className="chico">{avance.hechos} de {avance.total} consultados · <b>{avance.aut} autorizados</b> · {avance.no} no autorizados{avance.err ? ` · ${avance.err} sin respuesta (intente más tarde)` : ''}</div>
                  </>
                )}
                <div className="rg-pie">
                  <button type="button" className="btn" disabled={trabajando} onClick={cerrar}>{avance && !trabajando ? 'Cerrar' : 'Cancelar'}</button>
                  {!avance && <button type="button" className="btn primario" onClick={consultar}>Consultar</button>}
                </div>
              </>
            ) : (
              <>
                <div className="excel-cab"><strong>Anular en el sistema · {elegidos.length}</strong><button type="button" className="btn" disabled={trabajando} onClick={cerrar}>✕</button></div>
                <p className="muted chico" style={{ margin: 0 }}>Quedan como «Anulado» solo en este sistema y salen de Revisión. <b>No se envía nada al SRI.</b></p>
                {riesgosos > 0 && <div className="alerta aviso">⚠ {riesgosos} de los elegidos podrían estar autorizados en el SRI. Use primero «Consultar al SRI».</div>}
                {elegidos.some((d) => d.tipo === 1) && (
                  <>
                    <b className="chico">¿Qué pasa con los artículos de esas facturas?</b>
                    <label className={`excel-opcion${!devolver ? ' sel' : ''}`}><input type="radio" checked={!devolver} onChange={() => setDevolver(false)} />
                      <span><b>No tocar el stock</b><small>Si la mercadería sí se entregó. Recomendado para comprobantes antiguos.</small></span></label>
                    <label className={`excel-opcion${devolver ? ' sel' : ''}`}><input type="radio" checked={devolver} onChange={() => setDevolver(true)} />
                      <span><b>Devolver los artículos al stock</b><small>Si la venta no ocurrió y la mercadería sigue en la bodega.</small></span></label>
                  </>
                )}
                <label className="fd-check"><input type="checkbox" checked={entiendo} onChange={(e) => setEntiendo(e.target.checked)} /> Entiendo que esto no se puede deshacer</label>
                {resultado && <div className="alerta ok">{resultado}</div>}
                <div className="rg-pie">
                  <button type="button" className="btn" disabled={trabajando} onClick={cerrar}>{resultado ? 'Cerrar' : 'Cancelar'}</button>
                  {!resultado && <button type="button" className="btn peligro-lleno" disabled={!entiendo || trabajando} onClick={anular}>{trabajando ? 'Anulando…' : `Anular ${elegidos.length}`}</button>}
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </>
  );
}

/** Artículos de la factura con su % de IVA actual; marca los que tienen un IVA que ya no rige */
function LineasIva({ lineas }: { lineas: DocRevision['lineas'] }) {
  const malos = lineas.filter((l) => l.noVigente).length;
  const [ver, setVer] = useState(malos > 0);
  return (
    <div className="rg-lineas">
      <button type="button" className={`btn chico${malos ? ' rg-btn-mal' : ''}`} onClick={() => setVer(!ver)} aria-expanded={ver}>
        {ver ? 'Ocultar artículos' : `Artículos (${lineas.length}) · IVA`}{malos ? ` · ⚠ ${malos} no vigente${malos === 1 ? '' : 's'}` : ''}
      </button>
      {ver && (
        <>
          <div className="rg-tabla-lineas">
            {lineas.map((l, i) => (
              <div key={i} className="rg-linea">
                <span><b>{l.codigo}</b> {l.nombre} · {l.cantidad.toLocaleString('es-EC')} u.</span>
                <span className={`iva-etq${l.noVigente ? ' mal' : ''}`}>IVA {l.iva}{l.noVigente ? ' · no vigente' : ''}</span>
              </div>
            ))}
          </div>
          {malos > 0 && (
            <div className="alerta error chico" style={{ marginTop: 6 }}>
              ⚠ {malos === 1 ? '1 artículo tiene' : `${malos} artículos tienen`} un IVA que ya no rige (12 % o 14 %). Si copia esta factura como de hoy, se usará el IVA actual del artículo:
              corríjalo antes en la pestaña «Artículos» de Revisión o en Artículos y servicios.
            </div>
          )}
        </>
      )}
    </div>
  );
}
