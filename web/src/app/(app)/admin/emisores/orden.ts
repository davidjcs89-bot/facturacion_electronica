/** Columnas por las que se puede ordenar la lista de emisores (lista cerrada: nunca texto del usuario en el SQL) */
export const ORDENES = {
  id: 'id',
  nombre: 'razon_social',
  ambiente: 'ambiente',
  estado: 'estado',
  hasta: 'fecha_hasta',
  desde: 'desde',
  ultima: 'ultima',
} as const;
export type OrdenEmisores = keyof typeof ORDENES;
export const NOMBRES_ORDEN: Record<OrdenEmisores, string> = {
  id: 'Más recientes', nombre: 'Nombre', ambiente: 'Ambiente', estado: 'Estado', hasta: 'Habilitado hasta', desde: 'Cliente desde', ultima: 'Última factura',
};
