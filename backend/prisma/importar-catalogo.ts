import fs from 'fs';
import path from 'path';
import { Category, ExerciseType, InputType, PrismaClient } from '@prisma/client';
import type { EjercicioCatalogo } from './construir-catalogo';

/**
 * Mete en el catálogo base los ejercicios del fichero que deja
 * `construir-catalogo.ts`. Simulación por defecto; `--apply` escribe.
 *
 * Tres cosas que no son obvias:
 *
 * 1. Cada ejercicio se reconoce por su identificador de origen (`sourceId`), no
 *    por el nombre. Así se puede reimportar cuantas veces haga falta sin
 *    duplicar nada y sin que uno pise a otro que se llame igual.
 * 2. El origen trae clones: el mismo ejercicio repetido cambiando el ángulo de
 *    la cámara, el sexo del modelo o un guion. Se quedan en uno.
 * 3. Los 130 de siempre mandan. Si uno importado se llama igual que uno de
 *    ellos, es que son el mismo ejercicio: no se crea un gemelo, se le
 *    completan al de siempre los huecos (nombre en inglés, clasificación,
 *    instrucciones) sin tocarle el nombre ni nada de lo que ya tenía, porque de
 *    ellos cuelga todo el histórico.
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
  weighted: 'lastre',
  rope: 'cuerda',
  roller: 'rodillo',
  wheel: 'rueda',
  'trap bar': 'barra hexagonal',
  sled: 'trineo',
  'sled machine': 'prensa',
  hammer: 'martillo',
  tire: 'rueda de camión',
  'skierg machine': 'skierg',
  'stationary bike': 'bicicleta estática',
  'elliptical machine': 'elíptica',
  'stepmill machine': 'escaladora',
  'upper body ergometer': 'ergómetro de brazos',
  assisted: 'asistido',
};

/**
 * Ejercicios distintos que el origen llama igual en inglés o que acabaron con
 * la misma traducción. Aquí se les da el nombre que de verdad los distingue,
 * porque si no, uno de los dos se perdería al quitar los clones.
 */
const DESAMBIGUAR: Record<string, string> = {
  // chin-up es supinada; pull-up, prona. En el gimnasio no son lo mismo.
  '1326': 'Dominadas supinadas',
  '0572': 'Dominadas asistidas supinadas en máquina',
  '1431': 'Dominadas asistidas de pie supinadas en máquina',
  // De pie con el torso inclinado, frente a tumbado en un banco inclinado.
  '0327': 'Remo con mancuernas en banco inclinado',
  // El rumano flexiona la rodilla; este no.
  '0432': 'Peso muerto con piernas rígidas con mancuernas',
  // Uno es una máquina de gemelos; el otro, la prensa de piernas.
  '1391': 'Prensa de gemelos en prensa de piernas',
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
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Deja uno por cada ejercicio repetido. Son el mismo si coinciden nombre,
 * equipo y músculo objetivo; de los repetidos se queda el que viene mejor
 * explicado y, a igualdad, el primero.
 */
function sinClones(catalogo: EjercicioCatalogo[]): { unicos: EjercicioCatalogo[]; clones: number } {
  const grupos = new Map<string, EjercicioCatalogo[]>();

  for (const ejercicio of catalogo) {
    const llave = `${clave(ejercicio.nombre)}|${ejercicio.equipment}|${ejercicio.target}`;
    const grupo = grupos.get(llave);
    if (grupo) grupo.push(ejercicio);
    else grupos.set(llave, [ejercicio]);
  }

  const unicos = [...grupos.values()].map((grupo) =>
    grupo.reduce((mejor, otro) => (otro.instructions.length > mejor.instructions.length ? otro : mejor)),
  );

  return { unicos, clones: catalogo.length - unicos.length };
}

type FilaBase = {
  id: string;
  name: string;
  source: string | null;
  sourceId?: string | null;
  nameEn?: string | null;
  bodyPart?: string | null;
  equipment?: string | null;
  target?: string | null;
  instructions?: string | null;
};

function datosDe(ejercicio: EjercicioCatalogo, nombre: string) {
  return {
    name: nombre,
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
    sourceId: ejercicio.id,
  };
}

/**
 * Lo que le falta a uno de los de siempre y el origen sí trae. Solo huecos: lo
 * que ya tenga puesto se queda como está, que alguien lo decidió a mano.
 */
function huecosDe(fila: FilaBase, ejercicio: EjercicioCatalogo) {
  const huecos: Record<string, string> = {};

  if (!fila.nameEn) huecos.nameEn = ejercicio.nameEn;
  if (!fila.bodyPart) huecos.bodyPart = ejercicio.bodyPart;
  if (!fila.equipment) huecos.equipment = ejercicio.equipment;
  if (!fila.target) huecos.target = ejercicio.target;
  if (!fila.instructions && ejercicio.instructions) huecos.instructions = ejercicio.instructions;
  if (fila.sourceId !== ejercicio.id) huecos.sourceId = ejercicio.id;

  return huecos;
}

/**
 * El nombre con el que entra: el traducido si está libre; si lo tiene cogido
 * otro importado, con el equipo detrás; y si aun así choca, el inglés.
 */
function nombreLibre(
  ejercicio: EjercicioCatalogo,
  ocupados: Map<string, FilaBase>,
  propio: string | null,
): string | undefined {
  const equipo = EQUIPO_EN_ESPANOL[ejercicio.equipment] ?? ejercicio.equipment;

  return [ejercicio.nombre, `${ejercicio.nombre} (${equipo})`, ejercicio.nameEn].find((candidato) => {
    const previo = ocupados.get(clave(candidato));
    return !previo || previo.id === propio;
  });
}

async function main() {
  const crudo = JSON.parse(fs.readFileSync(FICHERO, 'utf8')) as EjercicioCatalogo[];
  const catalogo = crudo.map((e) => ({ ...e, nombre: DESAMBIGUAR[e.id] ?? e.nombre }));
  const { unicos, clones } = sinClones(catalogo);

  const existentes = await prisma.exercise.findMany({
    where: { createdById: null },
    select: {
      id: true,
      name: true,
      source: true,
      sourceId: true,
      nameEn: true,
      bodyPart: true,
      equipment: true,
      target: true,
      instructions: true,
    },
  });

  // Dos maneras de mirar lo que ya hay: por identificador de origen, para saber
  // si este ejercicio ya está; y por nombre, para no pisar a nadie.
  const porOrigen = new Map<string, FilaBase>(existentes.filter((e) => e.sourceId).map((e) => [e.sourceId!, e]));
  const ocupados = new Map<string, FilaBase>(existentes.map((e) => [clave(e.name), e]));
  const deSiempre = existentes.filter((e) => !e.source).length;

  console.log(`Catálogo del fichero: ${crudo.length} (clones del origen: ${clones} -> quedan ${unicos.length})`);
  console.log(`En la base: ${existentes.length} (de siempre: ${deSiempre}, importados: ${existentes.length - deSiempre})\n`);

  let nuevos = 0;
  let actualizados = 0;
  const completados: string[] = [];
  const conApellido: string[] = [];
  const sinHueco: string[] = [];

  for (const ejercicio of unicos) {
    const mio = porOrigen.get(ejercicio.id);

    // Ya lo importamos nosotros alguna vez: se actualiza tal cual.
    if (mio?.source === 'dataset') {
      const nombre = nombreLibre(ejercicio, ocupados, mio.id);
      if (!nombre) {
        sinHueco.push(`${ejercicio.nombre} (${ejercicio.nameEn})`);
        continue;
      }
      actualizados++;
      if (nombre !== ejercicio.nombre) conApellido.push(`${ejercicio.nombre} -> ${nombre}`);
      if (APPLY) await prisma.exercise.update({ where: { id: mio.id }, data: datosDe(ejercicio, nombre) });
      if (clave(mio.name) !== clave(nombre)) {
        ocupados.delete(clave(mio.name));
        ocupados.set(clave(nombre), { ...mio, name: nombre });
      }
      continue;
    }

    // Uno de los de siempre que ya completamos, o que se llama igual que este:
    // son el mismo ejercicio. Se le rellenan los huecos y nada más.
    const deSiempreIgual = mio ?? ocupados.get(clave(ejercicio.nombre));
    if (deSiempreIgual && deSiempreIgual.source !== 'dataset') {
      const huecos = huecosDe(deSiempreIgual, ejercicio);
      if (Object.keys(huecos).length) {
        completados.push(`${deSiempreIgual.name} <- ${ejercicio.nameEn}`);
        if (APPLY) {
          await prisma.exercise.update({ where: { id: deSiempreIgual.id }, data: huecos });
        }
      }
      porOrigen.set(ejercicio.id, { ...deSiempreIgual, sourceId: ejercicio.id });
      continue;
    }

    // Nuevo. Si otro importado ya le ha cogido el nombre, lleva apellido.
    const nombre = nombreLibre(ejercicio, ocupados, null);
    if (!nombre) {
      sinHueco.push(`${ejercicio.nombre} (${ejercicio.nameEn})`);
      continue;
    }
    if (nombre !== ejercicio.nombre) conApellido.push(`${ejercicio.nombre} -> ${nombre}`);

    nuevos++;
    const fila = { id: `(nuevo ${ejercicio.id})`, name: nombre, source: 'dataset', sourceId: ejercicio.id };
    ocupados.set(clave(nombre), fila);
    porOrigen.set(ejercicio.id, fila);
    if (APPLY) await prisma.exercise.create({ data: datosDe(ejercicio, nombre) });
  }

  console.log(`${nuevos} nuevos, ${actualizados} actualizados.`);
  console.log(`${completados.length} de los de siempre completados con los datos del origen.`);
  completados.forEach((c) => console.log(`   ${c}`));
  if (conApellido.length) {
    console.log(`${conApellido.length} con apellido para no chocar con otro importado:`);
    conApellido.forEach((c) => console.log(`   ${c}`));
  }
  if (sinHueco.length) {
    console.log(`${sinHueco.length} sin nombre libre, se quedan fuera: ${sinHueco.join(', ')}`);
  }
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
