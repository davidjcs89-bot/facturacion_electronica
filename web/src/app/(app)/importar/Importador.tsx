'use client';
import { useActionState, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { leerArticulos, importarArticulos, leerContactos, importarContactos, type Lectura, type FilaVista, type Resultado } from './actions';

type Opcion = { nombre: string; etiqueta: string; valores: [string, string][] };
type Columna = { k: string; t: string; num?: boolean };

const ETIQUETA: Record<FilaVista['estado'], [string, string]> = {
  nuevo: ['Nuevo', 'b-nuevo'], existe: ['Ya existe', 'b-existe'], error: ['Error', 'b-error'], ejemplo: ['Ejemplo', 'b-ejemplo'],
};

function Importador({ titulo, plantilla, columnas, opciones, leer, importar, textoExiste }: {
  titulo: string; plantilla: string; columnas: Columna[]; opciones: Opcion[];
  leer: (p: Lectura, f: FormData) => Promise<Lectura>;
  importar: (filas: { fila: number; crudo: Record<string, string> }[], op: Record<string, string>) => Promise<Resultado>;
  textoExiste: (op: Record<string, string>) => string;
}) {
  const [abierto, setAbierto] = useState(false);
  const [lectura, accionLeer, leyendo] = useActionState<Lectura, FormData>(leer, {});
  const [archivo, setArchivo] = useState('');
  const [op, setOp] = useState<Record<string, string>>(Object.fromEntries(opciones.map((o) => [o.nombre, o.valores[0]?.[0] ?? ''])));
  const [ver, setVer] = useState<'todas' | 'error'>('todas');
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [guardando, empezar] = useTransition();
  const router = useRouter();

  const filas = archivo ? lectura.filas ?? [] : [];
  const cuenta = (e: FilaVista['estado']) => filas.filter((f) => f.estado === e).length;
  const nuevos = cuenta('nuevo'), existen = cuenta('existe'), errores = cuenta('error');
  const aImportar = nuevos + (op.existentes === 'saltar' ? 0 : existen);
  const lista = ver === 'error' ? filas.filter((f) => f.estado === 'error') : filas;

  function cerrar() { setAbierto(false); setResultado(null); }
  function reiniciar() { setArchivo(''); setResultado(null); }
  function guardar() {
    empezar(async () => {
      const r = await importar(filas.filter((f) => f.estado === 'nuevo' || f.estado === 'existe').map((f) => ({ fila: f.fila, crudo: f.crudo })), op);
      setResultado(r);
      if (r.ok) router.refresh();
    });
  }

  return (
    <>
      <button type="button" className="btn boton-excel" onClick={() => setAbierto(true)}>📗 Importar desde Excel</button>
      <a className="btn" href={plantilla} download>⬇ Descargar plantilla</a>
      {abierto && (
        <div className="excel-fondo" onClick={cerrar}>
          <section className="excel-ventana imp-ventana" role="dialog" aria-label={titulo} onClick={(e) => e.stopPropagation()}>
            <div className="excel-cab">
              <strong>{titulo}</strong>
              <button type="button" className="btn" onClick={cerrar} aria-label="Cerrar">✕</button>
            </div>

            {resultado?.ok ? (
              <div className="imp-listo">
                <div style={{ fontSize: 34 }}>✅</div>
                <b>{resultado.mensaje}</b>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 12 }}>
                  <button type="button" className="btn" onClick={reiniciar}>Importar otro archivo</button>
                  <button type="button" className="btn primario" onClick={() => { cerrar(); reiniciar(); }}>Cerrar</button>
                </div>
              </div>
            ) : (
              <>
                <form action={accionLeer} className={archivo ? 'excel-archivo' : 'excel-drop'}>
                  {archivo ? (
                    <>
                      <span style={{ fontSize: 22 }}>📗</span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <b style={{ wordBreak: 'break-all' }}>{archivo}</b>
                        <div className="muted chico">{leyendo ? 'Leyendo…' : lectura.filas ? `${filas.length} filas · ${nuevos} nuevos · ${existen} ya existen · ${errores} con errores` : ''}</div>
                      </div>
                    </>
                  ) : (
                    <div><div style={{ fontSize: 28 }}>📄</div><b>Elija el archivo de Excel (.xlsx)</b></div>
                  )}
                  <label className={`btn${archivo ? '' : ' primario'}`} style={{ cursor: 'pointer' }}>
                    {archivo ? 'Cambiar' : 'Elegir archivo'}
                    <input type="file" name="archivo" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden
                      onChange={(e) => { const f = e.target.files?.[0]; if (f) { setArchivo(f.name); setResultado(null); setVer('todas'); e.target.form?.requestSubmit(); } e.target.value = ''; }} />
                  </label>
                  {!archivo && (
                    <div className="muted chico" style={{ width: '100%', display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'center' }}>
                      <span>¿Primera vez? Use la plantilla: trae ejemplos e instrucciones.</span>
                      <a className="btn chico" href={plantilla} download>⬇ Descargar plantilla</a>
                    </div>
                  )}
                </form>
                {archivo && lectura.mensaje && !leyendo && <div className="alerta error">{lectura.mensaje}</div>}
                {lectura.tope && archivo && <div className="alerta aviso">Se leyeron solo las primeras {lectura.tope} filas.</div>}

                {filas.length > 0 && !leyendo && (
                  <>
                    <div className="imp-opciones">
                      {opciones.map((o) => (
                        <div key={o.nombre} className="campo"><label>{o.etiqueta}</label>
                          <select value={op[o.nombre]} onChange={(e) => setOp({ ...op, [o.nombre]: e.target.value })}>
                            {o.valores.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                          </select>
                        </div>
                      ))}
                    </div>
                    {errores > 0 && (
                      <div className="imp-filtro">
                        <button type="button" className={`btn chico${ver === 'todas' ? ' primario' : ''}`} onClick={() => setVer('todas')}>Todas ({filas.length})</button>
                        <button type="button" className={`btn chico${ver === 'error' ? ' primario' : ''}`} onClick={() => setVer('error')}>Solo errores ({errores})</button>
                      </div>
                    )}
                    <div className="imp-tabla">
                      <table className="tabla">
                        <thead><tr><th>Fila</th>{columnas.map((c) => <th key={c.k} className={c.num ? 'num' : undefined}>{c.t}</th>)}<th>Resultado</th></tr></thead>
                        <tbody>
                          {lista.slice(0, 500).map((f) => (
                            <tr key={f.fila} className={f.estado === 'error' ? 'imp-err' : f.estado === 'ejemplo' ? 'imp-ej' : undefined}>
                              <td className="muted">{f.fila}</td>
                              {columnas.map((c) => <td key={c.k} className={c.num ? 'num' : undefined}>{f.crudo[c.k]}</td>)}
                              <td><span className={`imp-badge ${ETIQUETA[f.estado][1]}`}>{f.estado === 'existe' ? textoExiste(op) : ETIQUETA[f.estado][0]}</span>
                                <div className="chico muted">{f.detalle}</div></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {lista.length > 500 && <div className="muted chico" style={{ padding: 8 }}>Se muestran 500 de {lista.length} filas; se importan todas las válidas.</div>}
                    </div>
                    {errores > 0 && <p className="muted chico">Las filas con error no se importan. Corríjalas en el Excel y vuelva a cargarlo, o importe solo las correctas.</p>}
                    {resultado && !resultado.ok && <div className="alerta error">{resultado.mensaje}</div>}
                    <div className="imp-pie">
                      <button type="button" className="btn" onClick={cerrar}>Cancelar</button>
                      <button type="button" className="btn primario" disabled={guardando || aImportar === 0} onClick={guardar}>
                        {guardando ? 'Importando…' : aImportar ? `Importar ${aImportar} ${aImportar === 1 ? 'fila' : 'filas'}` : 'Nada para importar'}
                      </button>
                    </div>
                  </>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </>
  );
}

export function ImportarArticulos({ bodegas }: { bodegas: { id: number; nombre: string }[] }) {
  return (
    <Importador
      titulo="Importar artículos desde Excel"
      plantilla="/plantilla-catalogo-articulos.xlsx"
      columnas={[{ k: 'codigo', t: 'Código' }, { k: 'nombre', t: 'Nombre' }, { k: 'tipo', t: 'Tipo' }, { k: 'precio', t: 'Precio', num: true },
        { k: 'iva', t: 'IVA' }, { k: 'costo', t: 'Costo', num: true }, { k: 'stock', t: 'Stock', num: true }]}
      opciones={[
        { nombre: 'existentes', etiqueta: 'Si el código ya existe', valores: [['actualizar', 'Actualizar nombre, precio e IVA'], ['saltar', 'No tocarlo (saltar)']] },
        { nombre: 'bodega', etiqueta: 'Bodega de los artículos nuevos y su stock inicial', valores: bodegas.length ? bodegas.map((b) => [String(b.id), b.nombre]) : [['', 'No hay bodegas activas']] },
      ]}
      leer={leerArticulos}
      importar={(filas, op) => importarArticulos(filas, { existentes: op.existentes === 'saltar' ? 'saltar' : 'actualizar', bodega: Number(op.bodega) || null })}
      textoExiste={(op) => (op.existentes === 'saltar' ? 'Se salta' : 'Se actualiza')}
    />
  );
}

export function ImportarContactos() {
  return (
    <Importador
      titulo="Importar contactos desde Excel"
      plantilla="/plantilla-contactos.xlsx"
      columnas={[{ k: 'identificacion', t: 'Identificación' }, { k: 'nombre', t: 'Nombre' }, { k: 'tipo', t: 'Tipo' }, { k: 'correo', t: 'Correo' }, { k: 'celular', t: 'Celular' }]}
      opciones={[{ nombre: 'existentes', etiqueta: 'Si la identificación ya existe', valores: [['completar', 'Completar solo los datos vacíos'], ['reemplazar', 'Reemplazar con los del Excel'], ['saltar', 'No tocarlo (saltar)']] }]}
      leer={leerContactos}
      importar={(filas, op) => importarContactos(filas, { existentes: op.existentes === 'reemplazar' ? 'reemplazar' : op.existentes === 'saltar' ? 'saltar' : 'completar' })}
      textoExiste={(op) => (op.existentes === 'saltar' ? 'Se salta' : op.existentes === 'reemplazar' ? 'Se reemplaza' : 'Se completa')}
    />
  );
}
