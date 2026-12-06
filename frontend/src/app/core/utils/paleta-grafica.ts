/**
 * Los colores del sistema de diseño, resueltos a algo que Chart.js entienda.
 *
 * Chart.js pinta sobre un canvas y no sabe nada de variables CSS: hay que
 * pasarle un color ya resuelto. Antes esos colores estaban copiados a mano como
 * literales del tema oscuro, y en tema claro la rejilla —blanco al 7 % sobre
 * fondo blanco— desaparecía del todo.
 */
export interface PaletaGrafica {
  superficie: string;
  superficieElevada: string;
  linea: string;
  lineaFuerte: string;
  texto: string;
  textoSecundario: string;
  textoApagado: string;
  /** El acento ya derivado por CSS, en componentes para poder darle alfa. */
  acento: [number, number, number];
}

/**
 * Resuelve `var(--token)` a su color real.
 *
 * `getComputedStyle(root).getPropertyValue('--x')` no vale: una propiedad
 * personalizada se devuelve tal cual se escribió, y `--accent-solid` se escribe
 * con `oklch(from …)`, que así llegaría sin calcular. Pintarla en un elemento y
 * leer su `color` calculado sí la resuelve.
 */
function colorDe(raiz: HTMLElement, token: string): string {
  const sonda = raiz.ownerDocument.createElement('span');
  sonda.style.color = `var(${token})`;
  sonda.style.display = 'none';
  raiz.appendChild(sonda);
  const color = getComputedStyle(sonda).color;
  sonda.remove();
  return color;
}

/**
 * Descompone un color en sus tres componentes pintándolo en un píxel.
 *
 * Es la única forma fiable de sacar el RGB de un `oklch()`: el navegador ya
 * sabe convertirlo y aquí se le deja hacerlo a él, en vez de repetir la
 * conversión en TypeScript.
 */
function componentes(doc: Document, color: string): [number, number, number] {
  const lienzo = doc.createElement('canvas');
  lienzo.width = 1;
  lienzo.height = 1;
  const ctx = lienzo.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [255, 191, 0];

  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return [r, g, b];
}

export function leerPaleta(doc: Document): PaletaGrafica {
  const raiz = doc.documentElement;
  return {
    superficie: colorDe(raiz, '--surface'),
    superficieElevada: colorDe(raiz, '--surface-raised'),
    linea: colorDe(raiz, '--line'),
    lineaFuerte: colorDe(raiz, '--line-strong'),
    texto: colorDe(raiz, '--text'),
    textoSecundario: colorDe(raiz, '--text-secondary'),
    textoApagado: colorDe(raiz, '--text-muted'),
    acento: componentes(doc, colorDe(raiz, '--accent-solid')),
  };
}
