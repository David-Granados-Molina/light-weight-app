import 'dotenv/config';
import { signToken } from '../lib/auth';
import { prisma } from '../lib/prisma';

/**
 * Las pruebas de rutas hablan con la base de verdad, no con un doble.
 *
 * Lo que hay que demostrar aquí es que una consulta devuelve lo que debe y,
 * sobre todo, que no devuelve lo que no debe: eso depende de cómo Prisma
 * traduce el `where` a SQL, y un doble que finge la respuesta se lo cree todo.
 * La fuga de ejercicios entre cuentas que motivó estas pruebas habría pasado
 * por delante de cualquier mock.
 *
 * A cambio, cada prueba crea lo suyo con esta marca en el nombre y lo borra al
 * terminar, para no dejar nada en la base de desarrollo.
 */
export const MARCA = 'zz-prueba';

export interface Actor {
  id: string;
  cabecera: { Authorization: string };
}

export async function crearActor(apodo: string): Promise<Actor> {
  const user = await prisma.user.create({
    data: { name: `${MARCA} ${apodo}`, email: `${MARCA}-${apodo}-${Date.now()}@example.invalid` },
  });
  return { id: user.id, cabecera: { Authorization: `Bearer ${signToken(user.id)}` } };
}

export function crearEjercicio(nombre: string, deQuien: string | null, extra: Record<string, unknown> = {}) {
  return prisma.exercise.create({
    data: {
      name: `${MARCA} ${nombre}`,
      nameEn: `${MARCA} ${nombre} english`,
      category: 'gym',
      type: 'empuje',
      inputType: 'peso',
      createdById: deQuien,
      ...extra,
    },
  });
}

/** Se llama al acabar cada fichero: nada de lo creado aquí sobrevive. */
export async function limpiar(): Promise<void> {
  await prisma.workoutSession.deleteMany({ where: { user: { name: { startsWith: MARCA } } } });
  await prisma.exercise.deleteMany({ where: { name: { startsWith: MARCA } } });
  await prisma.user.deleteMany({ where: { name: { startsWith: MARCA } } });
}
