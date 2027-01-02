'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { MENU, menuPara } from '@/lib/menu';

export function Sidebar({ esAdmin, tieneEmisor, empresa, contabilidad = false }: { esAdmin: boolean; tieneEmisor: boolean; empresa?: string | null; contabilidad?: boolean }) {
  const ruta = usePathname();
  const [abierto, setAbierto] = useState(false);
  // Administrador en las pantallas de administración: solo el menú de administración (aunque esté trabajando con una empresa)
  const enAdmin = esAdmin && ruta.startsWith('/admin');
  const grupos = MENU.filter((g) => (g.soloAdminSistema ? esAdmin : !enAdmin)).filter((g) => (g.requiereEmisor ? tieneEmisor : true)).map((g) => menuPara(g, contabilidad));
  return (
    <>
      <button className="btn chico menu-movil" style={{ position: 'fixed', left: 10, bottom: 10, zIndex: 60 }} onClick={() => setAbierto(!abierto)}>
        ☰ Menú
      </button>
      <nav className={`sidebar ${abierto ? 'abierto' : ''}`} onClick={() => setAbierto(false)}>
        <Link href="/" className="marca">
          Facturación
          <small>Comprobantes electrónicos</small>
        </Link>
        {enAdmin && tieneEmisor
          ? <Link href="/" className="item volver-empresa">← Volver a {empresa ?? 'la empresa'}</Link>
          : <Link href="/" className={`item ${ruta === '/' ? 'activo' : ''}`}>Inicio</Link>}
        {grupos.map((g) => (
          <div key={g.titulo}>
            <div className="grupo">{g.titulo}</div>
            {g.items.map((i) => (
              <Link key={i.href} href={i.href} className={`item ${ruta === i.href || ruta.startsWith(i.href + '/') ? 'activo' : ''}`}>
                {i.texto}
              </Link>
            ))}
          </div>
        ))}
      </nav>
    </>
  );
}
