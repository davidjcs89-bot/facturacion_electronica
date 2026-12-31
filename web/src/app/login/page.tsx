import Link from 'next/link';
import { FormLogin } from './FormLogin';
import { leerCierre } from '@/lib/cierreSesiones';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ vencida?: string; cerrada?: string }> }) {
  const { vencida, cerrada } = await searchParams;
  const cierre = cerrada ? await leerCierre(true) : null;
  return (
    <div className="login-wrap">
      <div className="login-card">
        <h1>Facturación Electrónica</h1>
        <p className="muted" style={{ marginTop: 0, marginBottom: 20 }}>Ingrese con su usuario y clave</p>
        {vencida && (
          <div className="alerta aviso">Se cerró la sesión porque terminó el período de habilitación de la empresa. Comuníquese con el administrador para renovarlo.</div>
        )}
        {cerrada && (
          <div className="alerta aviso">Se cerró la sesión por mantenimiento del sistema.{cierre?.mensaje ? ` ${cierre.mensaje}` : ''}</div>
        )}
        <FormLogin />
        <p style={{ textAlign: 'center', marginTop: 14, marginBottom: 0 }}><Link href="/recuperar">¿Olvidó su clave?</Link></p>
      </div>
    </div>
  );
}
