'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';

/** Ventana al ingresar en los últimos días (C): sale una vez por día */
export function VentanaVencimiento({ dias, hasta, prueba }: { dias: number; hasta: string; prueba: boolean }) {
  const [ver, setVer] = useState(false);
  const clave = `aviso-vence-${new Date().toLocaleDateString('en-CA')}`;
  useEffect(() => { try { if (!localStorage.getItem(clave)) setVer(true); } catch { setVer(true); } }, [clave]);
  const cerrar = () => { try { localStorage.setItem(clave, '1'); } catch { /* sin almacenamiento */ } setVer(false); };
  if (!ver) return null;
  return (
    <div className="excel-fondo" onClick={cerrar}>
      <section className="excel-ventana" style={{ maxWidth: 460 }} onClick={(ev) => ev.stopPropagation()}>
        <strong style={{ fontSize: 16 }}>⏳ {prueba ? 'Su período de prueba' : 'Su suscripción'} {dias === 0 ? 'vence hoy' : `vence en ${dias} día${dias === 1 ? '' : 's'}`}</strong>
        <div className="muted" style={{ fontSize: 13 }}>El {hasta} dejará de poder emitir comprobantes. Renueve ahora para no interrumpir su facturación.</div>
        <div className="acciones cerrar-sesiones-acc">
          <button type="button" className="btn" onClick={cerrar}>Recordarme mañana</button>
          <Link href="/configuracion/suscripcion" className="btn primario" onClick={cerrar}>Renovar ahora</Link>
        </div>
      </section>
    </div>
  );
}
