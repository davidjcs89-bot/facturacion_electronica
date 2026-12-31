import Link from 'next/link';
import { TOPES_DEMO } from '@/lib/demo';

type Uso = { contactos: number; articulos: number; facturas: number; proformas: number; pedidos: number };

/** Recuadro «Modo demostración» en Inicio: empresa sin firma, con su uso de cada tope */
export function AvisoDemo({ uso }: { uso: Uso }) {
  const items: [string, number, number][] = [
    ['Contactos', uso.contactos, TOPES_DEMO.contactos], ['Artículos', uso.articulos, TOPES_DEMO.articulos],
    ['Facturas (borradores)', uso.facturas, TOPES_DEMO.facturas], ['Proformas', uso.proformas, TOPES_DEMO.proformas], ['Pedidos', uso.pedidos, TOPES_DEMO.pedidos],
  ];
  return (
    <div className="aviso-demo">
      <div className="ad-cab">
        <span>🧪 <b>Modo demostración</b>: puede conocer todo el sistema. Para emitir comprobantes y quitar los límites, cargue su firma electrónica.</span>
        <Link href="/configuracion/emisor" className="btn primario">Cargar firma electrónica</Link>
      </div>
      <div className="ad-usos">
        {items.map(([t, n, max]) => (
          <div key={t} className={`ad-uso${n >= max ? ' lleno' : ''}`}>
            <div className="muted chico">{t}</div><b>{Math.min(n, max)} de {max}</b>
            <div className="ad-bar"><i style={{ width: `${Math.min(100, (n / max) * 100)}%` }} /></div>
          </div>
        ))}
      </div>
      <div className="chico" style={{ marginTop: 8 }}>Sin firma tampoco se envían correos ni se importan más de 20 filas de Excel.</div>
    </div>
  );
}
