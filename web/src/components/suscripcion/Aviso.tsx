import Link from 'next/link';
import { fechaCorta, type EstadoSuscripcion, type ConfigSuscripcion } from '@/lib/suscripcion';
import { VentanaVencimiento } from './VentanaVencimiento';

/** Indicador de la barra superior: «🎁 Prueba · 45 días», «⏳ 12 días», «Vencida · gracia» (lleva a Mi suscripción) */
export function IndicadorSuscripcion({ e }: { e: EstadoSuscripcion | null }) {
  if (!e || e.dias == null) return null;
  const clase = e.vencida || e.nivel === 'urgente' ? 'p-rojo' : e.nivel === 'aviso' ? 'p-amb' : 'p-gris';
  const texto = e.vencida ? 'Vencida · gracia' : e.dias === 0 ? 'Vence hoy' : `${e.dias} día${e.dias === 1 ? '' : 's'}`;
  return (
    <Link href="/configuracion/suscripcion" className={`pill-sus ${clase}`} title={`Habilitado hasta ${fechaCorta(e.hasta)}`}>
      {e.enPrueba && !e.vencida ? '🎁 Prueba · ' : '⏳ '}{texto}
    </Link>
  );
}

/** Recuadro en Inicio (B), bienvenida al período de prueba, aviso de gracia (F) y ventana al ingresar (C) */
export function AvisoSuscripcion({ e, cfg, bienvenida }: { e: EstadoSuscripcion | null; cfg: ConfigSuscripcion; bienvenida?: boolean }) {
  if (!e || e.dias == null) return null;
  if (e.vencida) {
    return (
      <div className="banner-sus rojo">
        <span>⛔ <b>Su suscripción venció el {fechaCorta(e.hasta)}.</b> Tiene días de gracia hasta el {fechaCorta(e.finGracia)} para pagar: puede entrar y consultar, pero <b>no emitir comprobantes</b>.</span>
        <Link href="/configuracion/suscripcion" className="btn primario">Pagar ahora</Link>
      </div>
    );
  }
  const urgente = e.nivel === 'urgente';
  return (
    <>
      {(bienvenida || (e.enPrueba && e.nivel === 'ok')) && (
        <div className="banner-sus azul">
          <span>🎁 <b>{bienvenida ? 'Bienvenido: ' : ''}Período de prueba gratis</b> hasta el {fechaCorta(e.hasta)} · quedan {e.dias} días.</span>
          <Link href="/configuracion/suscripcion" className="btn">Ver planes</Link>
        </div>
      )}
      {e.nivel !== 'ok' && (
        <div className={`banner-sus ${urgente ? 'rojo' : 'ambar'}`}>
          <span>⏳ <b>{e.enPrueba ? 'Su período de prueba' : 'Su suscripción'} vence el {fechaCorta(e.hasta)}</b> · {e.dias === 0 ? 'vence hoy' : `quedan ${e.dias} días`}. Renueve para seguir facturando sin interrupciones.</span>
          <Link href="/configuracion/suscripcion" className="btn primario">Renovar / Pagar</Link>
        </div>
      )}
      {e.dias <= cfg.ventana_desde && <VentanaVencimiento dias={e.dias} hasta={fechaCorta(e.hasta)} prueba={e.enPrueba} />}
    </>
  );
}
