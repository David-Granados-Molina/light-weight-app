import fs from 'fs';
import path from 'path';
import { Category, ExerciseType, InputType, PrismaClient } from '@prisma/client';
import type { EjercicioCatalogo } from './construir-catalogo';

/**
 * Mete en el catálogo base los ejercicios del fichero que deja
 * `construir-catalogo.ts`. Simulación por defecto; `--apply` escribe.
 *
 * Los 130 de siempre mandan: si un nombre choca, el importado se queda con un
 * apellido (el equipo) o, en último caso, con su nombre en inglés. Nunca se
 * toca ni se renombra uno existente, porque de ellos cuelga todo el histórico.
 */

const prisma = new PrismaClient();
const APPLY = process.argv.includes('--apply');
const FICHERO = path.resolve(__dirname, 'data/catalogo-ejercicios.json');

/** Lo que entrena cada parte del cuerpo, en los cinco tipos que ya usa la app. */
const TIPO_POR_PARTE: Record<string, ExerciseType> = {
  chest: 'empuje',
  shoulders: 'empuje',
  'upper arms': 'empuje',
  'lower arms': 'tiron',
  back: 'tiron',
  neck: 'tiron',
  waist: 'core',
  'upper legs': 'pierna',
  'lower legs': 'pierna',
  cardio: 'cardio',
};

/** Los brazos dan empuje o tirón según el músculo, no según la parte. */
const TIPO_POR_MUSCULO: Record<string, ExerciseType> = {
  biceps: 'tiron',
  forearms: 'tiron',
  triceps: 'empuje',
  lats: 'tiron',
  traps: 'tiron',
  'upper back': 'tiron',
  pectorals: 'empuje',
  delts: 'empuje',
  serratus_anterior: 'empuje',
  abs: 'core',
  spine: 'core',
  glutes: 'pierna',
  quads: 'pierna',
  hamstrings: 'pierna',
  calves: 'pierna',
  adductors: 'pierna',
  abductors: 'pierna',
  'cardiovascular system': 'cardio',
};

const EQUIPO_EN_ESPANOL: Record<string, string> = {
  'body weight': 'peso corporal',
  barbell: 'barra',
  dumbbell: 'mancuerna',
  cable: 'polea',
  'leverage machine': 'máquina',
  'smith machine': 'multipower',
  band: 'banda',
  kettlebell: 'pesa rusa',
  'ez barbell': 'barra Z',
  'medicine ball': 'balón medicinal',
  'stability ball': 'fitball',
  'bosu ball': 'bosu',
  'resistance band': 'banda',
  'olympic barbell': 'barra olímpica',
  'weighted': 'lastre',
  rope: 'cuerda',
  'roller': 'rodillo',
  wheel: 'rueda',
  'trap bar': 'barra hexagonal',
  sled: 'trineo',
  hammer: 'martillo',
  tire: 'rueda de camión',
  'skierg machine': 'skierg',
  'stationary bike': 'bicicleta estática',
  'elliptical machine': 'elíptica',
  'stepmill machine': 'escaladora',
  'upper body ergometer': 'ergómetro de brazos',
  'assisted': 'asistido',
};

function tipoDe(ejercicio: EjercicioCatalogo): ExerciseType {
  return TIPO_POR_MUSCULO[ejercicio.target] ?? TIPO_POR_PARTE[ejercicio.bodyPart] ?? 'core';
}

function categoriaDe(ejercicio: EjercicioCatalogo): Category {
  return ejercicio.equipment === 'body weight' || ejercicio.equipment === 'assisted' ? 'calistenia' : 'gym';
}

function modoDe(ejercicio: EjercicioCatalogo): InputType {
  if (ejercicio.bodyPart === 'cardio' || ejercicio.target === 'cardiovascular system') return 'tiempo';
  return categoriaDe(ejercicio) === 'calistenia' ? 'reps' : 'peso';
}

/** Para comparar nombres: sin acentos, sin mayúsculas y sin dobles espacios. */
function clave(nombre: string): string {
  return nombre
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

async function main() {
  const catalogo = JSON.parse(fs.readFileSync(FICHERO, 'utf8')) as EjercicioCatalogo[];

  const existentes = await prisma.exercise.findMany({
    where: { createdById: null },
    select: { id: true, name: true, source: true },
  });
  const ocupados = new Map(existentes.map((e) => [clave(e.name), e]));
  const deSiempre = existentes.filter((e) => !e.source).length;

  console.log(`Catálogo del fichero: ${catalogo.length}`);
  console.log(`En la base: ${existentes.length} (de siempre: ${deSiempre}, importados: ${existentes.length - deSiempre})\n`);

  let nuevos = 0;
  let actualizados = 0;
  let conApellido = 0;
  const chocan: string[] = [];

  for (const ejercicio of catalogo) {
    const equipo = EQUIPO_EN_ESPANOL[ejercicio.equipment] ?? ejercicio.equipment;

    // El nombre definitivo: el traducido; si está cogido, con el equipo detrás;
    // y si aun así choca, el inglés, que es único en el dataset.
    const candidatos = [ejercicio.nombre, `${ejercicio.nombre} (${equipo})`, ejercicio.nameEn];
    const libre = candidatos.find((c) => {
      const previo = ocupados.get(clave(c));
      return !previo || previo.source === 'dataset';
    });

    if (!libre) {
      chocan.push(ejercicio.nombre);
      continue;
    }
    if (libre !== ejercicio.nombre) conApellido++;

    const datos = {
      name: libre,
      nameEn: ejercicio.nameEn,
      category: categoriaDe(ejercicio),
      type: tipoDe(ejercicio),
      inputType: modoDe(ejercicio),
      bodyPart: ejercicio.bodyPart,
      equipment: ejercicio.equipment,
      target: ejercicio.target,
      muscleGroup: ejercicio.muscleGroup || null,
      secondaryMuscles: ejercicio.secondaryMuscles,
      instructions: ejercicio.instructions || null,
      source: 'dataset',
    };

    const previo = ocupados.get(clave(libre));
    if (previo) {
      actualizados++;
      if (APPLY) await prisma.exercise.update({ where: { id: previo.id }, data: datos });
    } else {
      nuevos++;
      ocupados.set(clave(libre), { id: '(nuevo)', name: libre, source: 'dataset' });
      if (APPLY) await prisma.exercise.create({ data: datos });
    }
  }

  console.log(`${nuevos} nuevos, ${actualizados} actualizados, ${conApellido} con apellido para no chocar.`);
  if (chocan.length) console.log(`${chocan.length} descartados por chocar con uno de siempre: ${chocan.slice(0, 10).join(', ')}`);
  if (!APPLY) console.log('\nSimulación: no se ha escrito nada. Añade --apply para importarlo.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
