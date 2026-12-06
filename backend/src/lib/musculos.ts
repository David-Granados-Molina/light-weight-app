/**
 * Los músculos, dichos de una sola manera.
 *
 * El mismo músculo llega escrito de tres formas: el catálogo importado lo
 * guarda en inglés (`lats`, `traps`), las fichas que se crea uno en la galería
 * lo guardan en español (`Dorsal`, `Trapecio`), y entre medias hay términos que
 * no están en ninguna tabla (`Core`, `Espalda baja`). Para saber si dos
 * ejercicios trabajan lo mismo hay que llevarlos todos al mismo vocabulario.
 *
 * Gemelo de `frontend/src/app/shared/components/mapa-muscular/musculos.ts`, que
 * hace lo mismo para pintar la silueta. Están separados porque los dos
 * proyectos no comparten código; si se añade un músculo, se añade en los dos.
 *
 * Lo que no reconoce se devuelve tal cual, en minúsculas: así dos ejercicios
 * que comparten un término inventado siguen pareciéndose entre ellos.
 */
const REGIONES: Record<string, string[]> = {
  // El catálogo, en inglés.
  pectorals: ["pectorales"],
  lats: ["espalda"],
  "upper back": ["espalda"],
  delts: ["hombros"],
  biceps: ["biceps"],
  triceps: ["triceps"],
  abs: ["abdominales"],
  quads: ["cuadriceps"],
  hamstrings: ["isquiotibiales"],
  glutes: ["gluteos"],
  calves: ["gemelos"],
  traps: ["trapecios"],
  forearms: ["antebrazos"],
  spine: ["lumbares"],
  adductors: ["aductores"],
  abductors: ["gluteos"],
  "serratus anterior": ["serratos"],
  "levator scapulae": ["trapecios"],
  "lower back": ["lumbares"],
  "hip flexors": ["cuadriceps"],
  "upper arms": ["biceps", "triceps"],
  obliques: ["oblicuos"],
  "rotator cuff": ["manguito"],
  rhomboids: ["romboides"],
  tibialis: ["tibial"],

  // Lo que se teclea en una ficha propia.
  pectoral: ["pectorales"],
  pecho: ["pectorales"],
  dorsal: ["espalda"],
  dorsales: ["espalda"],
  espalda: ["espalda"],
  "espalda alta": ["espalda"],
  "espalda baja": ["lumbares"],
  lumbar: ["lumbares"],
  deltoides: ["hombros"],
  hombro: ["hombros"],
  bíceps: ["biceps"],
  tríceps: ["triceps"],
  abdominales: ["abdominales"],
  abdomen: ["abdominales"],
  core: ["abdominales"],
  cuádriceps: ["cuadriceps"],
  isquiotibiales: ["isquiotibiales"],
  glúteo: ["gluteos"],
  glúteos: ["gluteos"],
  gemelos: ["gemelos"],
  trapecio: ["trapecios"],
  antebrazo: ["antebrazos"],
  antebrazos: ["antebrazos"],
  "manguito rotador": ["manguito"],
  serrato: ["serratos"],
  "elevador de la escápula": ["trapecios"],
};

/** Lo que trabajan esos nombres, ya en el mismo idioma. */
export function aRegiones(nombres: (string | null | undefined)[]): Set<string> {
  const regiones = new Set<string>();
  for (const nombre of nombres) {
    if (!nombre) continue;
    const clave = nombre.trim().toLowerCase();
    if (!clave) continue;

    for (const region of REGIONES[clave] ?? [clave]) regiones.add(region);
  }
  return regiones;
}

/** Cuántas regiones tienen en común. */
export function comunes(a: Set<string>, b: Set<string>): number {
  let total = 0;
  for (const region of a) if (b.has(region)) total++;
  return total;
}

/**
 * Todos los nombres que desembocan en esas regiones, escritos como pueden estar
 * guardados.
 *
 * El filtro de la consulta compara los textos tal cual, así que para que un
 * ejercicio del catálogo (`lats`) salga al buscar el parecido de uno propio
 * (`Dorsal`) hay que preguntar por las dos escrituras, y por la inicial en
 * mayúscula con la que se teclean las fichas de la galería.
 */
export function terminosDe(regiones: Set<string>): string[] {
  const terminos = new Set<string>();
  const anade = (clave: string) => {
    terminos.add(clave);
    terminos.add(
      clave.replace(
        /(^|\s)(\p{Ll})/gu,
        (_, hueco, letra) => hueco + letra.toUpperCase(),
      ),
    );
  };

  for (const [clave, suyas] of Object.entries(REGIONES)) {
    if (suyas.some((region) => regiones.has(region))) anade(clave);
  }
  // Lo que no está en la tabla es su propia región, y hay que preguntar por él.
  for (const region of regiones) anade(region);

  return [...terminos];
}
