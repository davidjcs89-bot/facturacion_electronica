'use client';
import { useActionState, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { guardarFiltroUsuarios } from './actions';
import { NOMBRES_ORDEN_USUARIOS, type OrdenUsuarios } from './orden';
import { ContactoCard } from '@/components/ContactoEmpresa';
import { numeroWhatsapp, type ContactoEmpresa } from '@/lib/contactoEmpresa';

const OPC_ESTADO = (estados: Record<string, string>) => (
  <>
    <option value="visibles">Todos menos eliminados</option>
    <option value="todos">Todos</option>
    {Object.entries(estados).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
  </>
);

/** Buscar (sola con 3 caracteres), rol, estado y orden: se aplican sin pulsar «Buscar» */
export function FiltrosUsuarios({ q, estado, rol, ord, dir, k, estados }: {
  q: string; estado: string; rol: string; ord: string; dir: string; k: string; estados: Record<string, string>;
}) {
  const router = useRouter();
  const sp = useSearchParams();
  const [texto, setTexto] = useState(q);
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ir = (cambios: Record<string, string>) => {
    const n = new URLSearchParams(sp.toString());
    const base: Record<string, string> = { estado, rol, ord, dir, k, q: texto.trim() };
    for (const [a, b] of Object.entries({ ...base, ...cambios })) b ? n.set(a, b) : n.delete(a);
    n.delete('p');
    router.replace(`?${n}`);
  };
  useEffect(() => () => { if (t.current) clearTimeout(t.current); }, []);
  const v = texto.trim();
  const ayuda = v.length > 0 && v.length < 3 ? `Escriba ${3 - v.length} más para buscar…` : v ? `Resultados para «${v}»` : 'La búsqueda empieza sola al escribir 3 letras o números.';
  return (
    <>
      <form className="filtros filtros-usuarios" onSubmit={(ev) => { ev.preventDefault(); ir({ q: v }); }}>
        <div className="campo busqueda"><label>Buscar</label>
          <input value={texto} placeholder="Usuario, nombre, correo o empresa" autoComplete="off" onChange={(ev) => {
            const nv = ev.target.value; setTexto(nv);
            if (t.current) clearTimeout(t.current);
            const s = nv.trim();
            if (s.length === 0 || s.length >= 3) t.current = setTimeout(() => ir({ q: s }), 350);
          }} />
        </div>
        <div className="campo"><label>Rol</label>
          <select value={rol} onChange={(ev) => ir({ rol: ev.target.value })}>
            <option value="">Todos</option><option value="1">Admin sistema</option><option value="2">Admin empresa</option>
          </select>
        </div>
        <div className="campo"><label>Estado</label>
          <select value={estado} onChange={(ev) => ir({ estado: ev.target.value, k: '' })}>{OPC_ESTADO(estados)}</select>
        </div>
        <div className="campo"><label>Ordenar por</label>
          <select value={`${ord}:${dir}`} onChange={(ev) => { const [o, d] = ev.target.value.split(':'); ir({ ord: o, dir: d }); }}>
            {(Object.keys(NOMBRES_ORDEN_USUARIOS) as OrdenUsuarios[]).flatMap((o) => [
              <option key={o + 'a'} value={`${o}:asc`}>{NOMBRES_ORDEN_USUARIOS[o]} ▲</option>,
              <option key={o + 'd'} value={`${o}:desc`}>{NOMBRES_ORDEN_USUARIOS[o]} ▼</option>,
            ])}
          </select>
        </div>
        <button className="btn">Buscar</button>
      </form>
      <div className="muted ayuda-busqueda">{ayuda}</div>
    </>
  );
}

/** «⚙ Filtro por defecto» de la lista de usuarios (para este administrador) */
export function FiltroUsuariosPorDefecto({ actual }: { actual: { estado: string; ord: string; dir: string; rol: string } }) {
  const [e, accion, pend] = useActionState(guardarFiltroUsuarios, {} as { ok?: boolean; mensaje?: string });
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
            <div className="campo"><label>Rol</label>
              <select name="rol" defaultValue={actual.rol}><option value="">Todos</option><option value="1">Admin sistema</option><option value="2">Admin empresa</option></select>
            </div>
            <div className="campo"><label>Estado</label>
              <select name="estado" defaultValue={actual.estado}>{OPC_ESTADO({ 0: 'Sin confirmar', 1: 'Activo', 2: 'Inactivo', 3: 'Eliminado' })}</select>
            </div>
            <div className="campo"><label>Ordenar por</label>
              <select name="ord" defaultValue={actual.ord}>
                {(Object.keys(NOMBRES_ORDEN_USUARIOS) as OrdenUsuarios[]).map((o) => <option key={o} value={o}>{NOMBRES_ORDEN_USUARIOS[o]}</option>)}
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

/** Botón «Contactar»: datos del usuario y, si tiene empresa, el contacto que ella llenó (como en la ficha del emisor) */
export function Contactar({ nombre, correo, telefono, empresa, contacto }: {
  nombre: string; correo: string | null; telefono: string | null; empresa: string | null; contacto: ContactoEmpresa | null;
}) {
  const [abierto, setAbierto] = useState(false);
  const wa = telefono ? numeroWhatsapp(telefono) : null;
  return (
    <>
      <button type="button" className="btn chico" onClick={() => setAbierto(true)}>📇 Contactar</button>
      {abierto && (
        <div className="excel-fondo" onClick={(ev) => { ev.stopPropagation(); setAbierto(false); }}>
          <section className="excel-ventana" style={{ maxWidth: 560 }} onClick={(ev) => ev.stopPropagation()}>
            <div className="excel-cab"><strong>Contactar</strong><button type="button" className="btn" onClick={() => setAbierto(false)} aria-label="Cerrar">✕</button></div>
            <h2 style={{ margin: '4px 0 0' }}>👤 Usuario · {nombre}</h2>
            {correo && (
              <div className="contacto-fila"><span>✉️ <b>{correo}</b></span>
                <span className="cf-botones"><a className="btn chico" href={`mailto:${correo}`}>Escribir correo</a></span></div>
            )}
            {telefono && (
              <div className="contacto-fila"><span>📱 <b>{telefono}</b></span>
                <span className="cf-botones">
                  {wa && <a className="btn chico boton-wa" href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
                  <a className="btn chico" href={`tel:${telefono}`}>Llamar</a>
                </span></div>
            )}
            {!correo && !telefono && <p className="muted" style={{ margin: '6px 0' }}>El usuario no tiene correo ni teléfono registrados.</p>}
            {empresa && <div style={{ marginTop: 10 }}><ContactoCard c={contacto} titulo={`🏢 Empresa · ${empresa}`} sinMarco /></div>}
          </section>
        </div>
      )}
    </>
  );
}
