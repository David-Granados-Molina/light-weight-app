import fs from 'fs';
import path from 'path';

/**
 * Deja en `prisma/data/catalogo-ejercicios.json` lo que de verdad se importa
 * del dataset de ejercicios: nombre en español e inglés, clasificación e
 * instrucciones. Fuera quedan los otros nueve idiomas y, sobre todo, las
 * imágenes y los GIFs, que son de Gym visual y no tenemos licencia para
 * redistribuir (ver NOTICE.md del dataset). Los datos sí son MIT.
 *
 *   npx tsx prisma/construir-catalogo.ts <ruta-del-dataset> <carpeta-traducciones>
 */

const DATASET = process.argv[2] ?? 'C:/Users/david2/Desktop/exercises-dataset-main/exercises-dataset-main/data/exercises.json';
const TRADUCCIONES = process.argv[3] ?? '';
const SALIDA = path.resolve(__dirname, 'data/catalogo-ejercicios.json');

interface Crudo {
  id: string;
  name: string;
  body_part: string;
  equipment: string;
  muscle_group: string;
  secondary_muscles: string[];
  target: string;
  instructions: Record<string, string>;
  instruction_steps: Record<string, string[]>;
}

export interface EjercicioCatalogo {
  id: string;
  nombre: string;
  nameEn: string;
  bodyPart: string;
  equipment: string;
  target: string;
  muscleGroup: string;
  secondaryMuscles: string[];
  instructions: string;
}

function traducciones(carpeta: string): Map<string, string> {
  const mapa = new Map<string, string>();
  if (!carpeta) return mapa;

  for (const fichero of fs.readdirSync(carpeta).filter((f) => f.endsWith('-es.json'))) {
    const lote = JSON.parse(fs.readFileSync(path.join(carpeta, fichero), 'utf8')) as { id: string; es: string }[];
    for (const { id, es } of lote) if (es?.trim()) mapa.set(id, es.trim());
  }
  return mapa;
}

function main() {
  const crudos = JSON.parse(fs.readFileSync(DATASET, 'utf8')) as Crudo[];
  const es = traducciones(TRADUCCIONES);

  const catalogo: EjercicioCatalogo[] = crudos.map((c) => ({
    id: c.id,
    nombre: es.get(c.id) ?? c.name,
    nameEn: c.name,
    bodyPart: c.body_part,
    equipment: c.equipment,
    target: c.target,
    muscleGroup: c.muscle_group,
    secondaryMuscles: c.secondary_muscles ?? [],
    instructions: (c.instruction_steps?.es ?? []).join('\n') || c.instructions?.es || '',
  }));

  const sinTraducir = catalogo.filter((e) => e.nombre === e.nameEn).length;
  const sinInstrucciones = catalogo.filter((e) => !e.instructions).length;

  fs.mkdirSync(path.dirname(SALIDA), { recursive: true });
  fs.writeFileSync(SALIDA, JSON.stringify(catalogo, null, 0), 'utf8');

  const mb = (fs.statSync(SALIDA).size / 1024 / 1024).toFixed(1);
  console.log(`${catalogo.length} ejercicios -> ${SALIDA} (${mb} MB)`);
  console.log(`  sin traducir: ${sinTraducir}`);
  console.log(`  sin instrucciones en español: ${sinInstrucciones}`);
}

main();
