/** codigoPorcentaje del IVA en el XML del SRI → id de porcentaje_impuesto_producto */
export const IVA_POR_CODIGO: Record<string, number> = { '0': 1, '2': 2, '3': 3, '6': 4, '7': 5, '4': 101, '5': 102, '8': 103 };

/** IVA de una línea del XML (id de porcentaje_impuesto_producto), o null si no viene */
export function ivaDeLinea(impuestos: { codigo: string; codigoPorcentaje: string }[]): number | null {
  const i = impuestos.find((x) => x.codigo === '2');
  return i ? IVA_POR_CODIGO[i.codigoPorcentaje] ?? null : null;
}
