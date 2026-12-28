'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { copiarComoNueva } from '@/app/(app)/revision/actions';

type Props = { idFactura: number; idCliente: number; cliente: string; primario?: boolean };

/** Las 3 formas de empezar una factura nueva desde el detalle de otra */
function Opciones({ p, clase, alElegir }: { p: Props; clase: string; alElegir?: () => void }) {
  return (
    <>
      <Link className={clase} href="/facturas/nueva" onClick={alElegir}>
        <span>Factura en blanco<small>Empieza desde cero</small></span>
      </Link>
      <Link className={clase} href={`/facturas/nueva?cliente=${p.idCliente}`} onClick={alElegir}>
        <span>Para el mismo cliente<small>{p.cliente}</small></span>
      </Link>
      <form action={copiarComoNueva}>
        <input type="hidden" name="id" value={p.idFactura} />
        <button className={clase} type="submit">
          <span>Copiar esta factura<small>Mismo cliente y artículos, con fecha de hoy</small></span>
        </button>
      </form>
    </>
  );
}

/** Computadora: botón «+ Nueva factura» con flecha ▾ que abre las 3 opciones */
export function BotonNuevaFactura(p: Props) {
  const [abierto, setAbierto] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!abierto) return;
    const cerrar = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setAbierto(false); };
    document.addEventListener('click', cerrar);
    return () => document.removeEventListener('click', cerrar);
  }, [abierto]);
  const clase = `btn${p.primario ? ' primario' : ''}`;
  return (
    <span className="boton-dividido solo-escritorio" ref={ref}>
      <Link className={clase} href="/facturas/nueva">+ Nueva factura</Link>
      <button type="button" className={clase} aria-label="Más formas de crear una factura" aria-expanded={abierto}
        onClick={() => setAbierto(!abierto)}>▾</button>
      {abierto && <div className="menu-desplegable" role="menu"><Opciones p={p} clase="opcion-menu" alElegir={() => setAbierto(false)} /></div>}
    </span>
  );
}

/** Celular: botón «+ Nueva» de la barra de abajo, abre una hoja con las 3 opciones */
export function BotonNuevaFacturaMovil(p: Props) {
  const [hoja, setHoja] = useState(false);
  return (
    <>
      <button type="button" className="btn boton-nueva" onClick={() => setHoja(true)} aria-haspopup="dialog">+ Nueva</button>
      {hoja && (
        <div className="hoja-fondo" onClick={() => setHoja(false)}>
          <section className="hoja" role="dialog" aria-label="Nueva factura" onClick={(e) => e.stopPropagation()}>
            <span className="asa" />
            <strong style={{ fontSize: 18, marginBottom: 6 }}>Nueva factura</strong>
            <Opciones p={p} clase="opcion-lista opcion-doble" alElegir={() => setHoja(false)} />
          </section>
        </div>
      )}
    </>
  );
}
