import { redirect } from 'next/navigation';
import { requerirSesion } from '@/lib/auth';
import { pendientes, aceptoAntes, NOMBRE_LEGAL } from '@/lib/legal';
import { cerrarSesion } from '../login/actions';
import { FormAceptar } from './FormAceptar';

export const dynamic = 'force-dynamic';

/** Pantalla obligatoria: aceptar los términos y la política de privacidad vigentes antes de usar el sistema */
export default async function Aceptar() {
  const s = await requerirSesion();
  const pend = await pendientes(s.uid);
  if (!pend.length) redirect('/');
  const actualizados = await Promise.all(pend.map((d) => aceptoAntes(s.uid, d.tipo)));
  return (
    <div className="aceptar-pagina">
      <div className="card aceptar-card aceptar-simple">
        <h1 style={{ fontSize: 18, margin: '0 0 4px' }}>{actualizados.some(Boolean) ? 'Actualizamos nuestros documentos' : 'Antes de continuar'}</h1>
        <p className="muted" style={{ margin: '0 0 6px', fontSize: 13 }}>{actualizados.some(Boolean) ? 'Revise y acepte la nueva versión para seguir usando el sistema.' : 'Acepte nuestros documentos para usar el sistema.'}</p>
        <FormAceptar docs={pend.map((d, i) => ({ ...d, nombre: NOMBRE_LEGAL[d.tipo], corto: d.tipo === 'terminos' ? 'Términos y condiciones' : 'Política de privacidad', actualizado: actualizados[i] }))} />
        <form action={cerrarSesion}><button className="enlace-salir">No acepto · cerrar sesión</button></form>
      </div>
    </div>
  );
}
