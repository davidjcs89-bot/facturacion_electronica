'use client';
import { useActionState, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { leerExcelArticulos, importarArticulos, type Lectura } from './actions';

const dinero = (n: number) => n.toLocaleString('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Botón «Importar desde Excel» del editor de factura: lee el Excel, muestra las filas y las agrega a la factura */
export function ImportarExcel({ idFactura }: { idFactura: number }) {
  const [abierto, setAbierto] = useState(false);
  const [lectura, leer, leyendo] = useActionState<Lectura, FormData>(leerExcelArticulos, {});
  const [archivo, setArchivo] = useState('');
  const [modo, setModo] = useState<'crear' | 'generico'>('crear');
  const [resultado, setResultado] = useState<{ ok?: boolean; mensaje: string } | null>(null);
  const [agregando, empezar] = useTransition();
  const router = useRouter();

  const filas = lectura.filas ?? [];
  const validas = filas.filter((f) => !f.error);
  const nuevas = new Set(validas.filter((f) => !f.idProducto).map((f) => f.codigo)).size;
  const total = validas.reduce((a, f) => a + f.cantidad * f.precio, 0);

  function cerrar() { setAbierto(false); setResultado(null); }
  function agregar() {
    empezar(async () => {
      const r = await importarArticulos(idFactura, validas, modo);
      setResultado(r);
      if (r.ok) { router.refresh(); setTimeout(() => { cerrar(); setArchivo(''); }, 1400); }
    });
  }

  return (
    <>
      <button type="button" className="btn boton-excel" onClick={() => setAbierto(true)}>📗 Importar desde Excel</button>
      {abierto && (
        <div className="excel-fondo" onClick={cerrar}>
          <section className="excel-ventana" role="dialog" aria-label="Importar artículos desde Excel" onClick={(e) => e.stopPropagation()}>
            <div className="excel-cab">
              <strong>Importar artículos desde Excel</strong>
              <button type="button" className="btn" onClick={cerrar} aria-label="Cerrar">✕</button>
            </div>
            <form action={leer} className={archivo ? 'excel-archivo' : 'excel-drop'}>
              {archivo ? (
                <>
                  <span style={{ fontSize: 22 }}>📗</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <b style={{ wordBreak: 'break-all' }}>{archivo}</b>
                    <div className="muted chico">{leyendo ? 'Leyendo…' : lectura.filas ? `${filas.length} filas leídas · ${filas.length - validas.length} con errores` : ''}</div>
                  </div>
                </>
              ) : (
                <div><div style={{ fontSize: 28 }}>📄</div><b>Elija el Excel de los artículos</b></div>
              )}
              <label className={`btn${archivo ? '' : ' primario'}`} style={{ cursor: 'pointer' }}>
                {archivo ? 'Cambiar' : 'Elegir archivo'}
                <input type="file" name="archivo" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) { setArchivo(f.name); setResultado(null); e.target.form?.requestSubmit(); } }} />
              </label>
              {!archivo && (
                <div className="muted chico" style={{ width: '100%', display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'center' }}>
                  <span>Columnas: Codigo · Descripcion · Cantidad · Precio + IVA</span>
                  <a className="btn chico" href="/plantilla-articulos.xlsx" download>⬇ Descargar plantilla con ejemplo</a>
                </div>
              )}
            </form>
            {lectura.mensaje && <div className="alerta error">{lectura.mensaje}</div>}

            {filas.length > 0 && !leyendo && (
              <>
                <div className="excel-sub">Filas del Excel ({filas.length})</div>
                <div className="excel-filas">
                  {filas.map((f) => (
                    <div key={f.fila} className="excel-fila">
                      <div className="tab-fila"><b className="excel-desc">{f.descripcion || '—'}</b>{!f.error && <b>${dinero(f.cantidad * f.precio)}</b>}</div>
                      <div className="tab-fila">
                        <span className="muted chico">{f.codigo || '—'} · {f.cantidad} × ${dinero(f.precio)} con IVA</span>
                        {f.error ? <span className="chip-x rojo">Fila {f.fila}: {f.error}</span>
                          : f.idProducto ? <span className="chip-x ok">Ya existe</span>
                          : <span className={`chip-x ${modo === 'crear' ? 'nuevo' : 'gen'}`}>{modo === 'crear' ? 'Nuevo: se creará' : 'Genérico'}</span>}
                      </div>
                    </div>
                  ))}
                </div>
                {nuevas > 0 && (
                  <>
                    <div className="excel-sub">{nuevas} {nuevas === 1 ? 'artículo no existe' : 'artículos no existen'}</div>
                    <label className={`excel-opcion${modo === 'crear' ? ' sel' : ''}`}>
                      <input type="radio" name="modo" checked={modo === 'crear'} onChange={() => setModo('crear')} />
                      <span><b>Crear los artículos que no existen</b> <span className="chip-x ok">Recomendado</span>
                        <small>Se crean en «Artículos y servicios»: estilo = código, descripción = nombre, IVA 15 %.</small></span>
                    </label>
                    <label className={`excel-opcion${modo === 'generico' ? ' sel' : ''}`}>
                      <input type="radio" name="modo" checked={modo === 'generico'} onChange={() => setModo('generico')} />
                      <span><b>Usar el artículo genérico «REFERENCIA»</b>
                        <small>No crea artículos. En la factura sale el estilo y la descripción del Excel.</small></span>
                    </label>
                  </>
                )}
                {resultado && <div className={`alerta ${resultado.ok ? 'ok' : 'error'}`}>{resultado.mensaje}</div>}
                <button type="button" className="btn primario" style={{ width: '100%', minHeight: 48, marginTop: 8 }}
                  disabled={!validas.length || agregando || !!resultado?.ok} onClick={agregar}>
                  {agregando ? 'Agregando…' : `Agregar ${validas.length} ${validas.length === 1 ? 'artículo' : 'artículos'} a la factura · $${dinero(total)}`}
                </button>
                <div className="muted chico" style={{ textAlign: 'center', marginTop: 6 }}>
                  Se suman a los que ya tenga la factura.{filas.length > validas.length ? ' Las filas con error no se agregan.' : ''}
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </>
  );
}
