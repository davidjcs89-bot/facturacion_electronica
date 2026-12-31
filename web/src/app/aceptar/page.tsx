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
      <div className="card aceptar-card">
        <h1>{actualizados.some(Boolean) ? 'Actualizamos nuestros documentos legales' : 'Antes de continuar'}</h1>
        <p className="muted" style={{ marginTop: 0 }}>Para usar el sistema debe leer y aceptar {pend.length === 1 ? 'este documento' : 'estos documentos'}.</p>
        <FormAceptar docs={pend.map((d, i) => ({ ...d, nombre: NOMBRE_LEGAL[d.tipo], actualizado: actualizados[i] }))} />
        <form action={cerrarSesion} style={{ marginTop: 8 }}><button className="btn">No acepto · salir</button></form>
      </div>
    </div>
  );
}
