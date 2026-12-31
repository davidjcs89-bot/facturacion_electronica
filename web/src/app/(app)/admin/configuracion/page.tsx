import { requerirAdminSistema } from '@/lib/auth';
import { Cabecera } from '@/components/ui';
import { configSuscripcion } from '@/lib/suscripcion';
import { FormConfig } from './FormConfig';

export default async function ConfiguracionSistema() {
  await requerirAdminSistema();
  const c = await configSuscripcion(true);
  return (
    <>
      <Cabecera titulo="Configuración del sistema" sub="Período de prueba, planes y avisos de vencimiento de las empresas" />
      <FormConfig c={c} />
    </>
  );
}
