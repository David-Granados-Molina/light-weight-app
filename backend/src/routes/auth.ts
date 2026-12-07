import { Sex } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { isAdminEmail, TEST_USER_EMAIL } from '../lib/accounts';
import { asyncHandler } from '../lib/async-handler';
import {
  comparePassword,
  generarTokenRestablecer,
  hashPassword,
  hashTokenRestablecer,
  signToken,
  tocaRenovar,
  tokenDeLaPeticion,
} from '../lib/auth';
import { EntregaEmail, sendPasswordResetEmail } from '../lib/mailer';
import { prisma } from '../lib/prisma';
import { requireAuth } from '../middleware/requireAuth';
import { renovarToken } from '../middleware/renovarToken';

export const authRouter = Router();

/** Cuánto vive un enlace de recuperación. Lo que tarda alguien en abrir su correo. */
const RESET_TTL_MS = 60 * 60 * 1000;

/**
 * Longitud mínima de una contraseña, y nada más.
 *
 * Sin reglas de mayúsculas, números ni símbolos: lo único que hacen es empujar a
 * la gente hacia «Contraseña1!» y hacia el papelito en el cajón. La longitud es
 * lo que de verdad cuesta de romper.
 */
const MIN_PASSWORD = 8;

/**
 * Bcrypt ignora todo lo que pase de 72 bytes, en silencio. Si no se corta aquí,
 * dos contraseñas larguísimas que empiecen igual abrirían la misma cuenta.
 */
const MAX_PASSWORD = 72;

/**
 * El email, ya recortado antes de validarlo.
 *
 * El `.trim()` va delante del `.email()` a propósito: al revés —que es como
 * estaba— un email escrito con un espacio de más al final no fallaba al buscar
 * la fila, fallaba al validar, y quien lo escribía recibía un «email no válido»
 * por un espacio que ni veía. Los teclados de móvil ponen ese espacio solos.
 */
const emailSchema = z.string().trim().email();

const passwordSchema = z
  .string()
  .min(MIN_PASSWORD, `La contraseña necesita al menos ${MIN_PASSWORD} caracteres.`)
  .max(MAX_PASSWORD, `La contraseña no puede pasar de ${MAX_PASSWORD} caracteres.`);

function toPublicUser(user: {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string | null;
  themeColor?: string | null;
  sex?: Sex | null;
}) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    avatarUrl: user.avatarUrl ?? null,
    themeColor: user.themeColor ?? null,
    sex: user.sex ?? 'no_indicado',
    isAdmin: isAdminEmail(user.email),
  };
}

const THEME_COLORS = ['#ffbf00', '#ba5a6e', '#9d1d1d', '#32673d', '#005492', '#69418b', '#9c9c9c', '#5fa990'];

/** El email se normaliza siempre igual, para que "David@X.com " encuentre la fila. */
function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * De dónde cuelga el enlace del correo.
 *
 * `CORS_ORIGIN` como respaldo porque en producción ya está puesta y apunta justo
 * al frontend: así el despliegue no depende de acordarse de añadir una variable
 * nueva, que es exactamente el tipo de olvido que deja la recuperación muerta.
 */
function baseDelFrontend(): string {
  const base = process.env.FRONTEND_URL ?? process.env.CORS_ORIGIN ?? 'http://localhost:4200';
  return base.replace(/\/+$/, '');
}

/**
 * La cuenta de demostración queda fuera de todo lo que tenga que ver con
 * contraseñas: su email es público y se entra por el botón de demo. Dejarla
 * participar sería regalar una cuenta a quien pasara por allí primero.
 */
function esCuentaDemo(email: string): boolean {
  return email === normalizeEmail(TEST_USER_EMAIL);
}

const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1),
});

/**
 * Entrar con email y contraseña.
 *
 * No hay registro: las cuentas se dan de alta a mano en la base de datos. Por eso
 * un email desconocido recibe un 404 explícito en vez de la respuesta genérica de
 * "si existe, te avisamos": aquí no hay nada que enumerar que no sea la lista de
 * invitados, y decirle a alguien que su contraseña falla cuando lo que no existe
 * es su cuenta solo le hace perder el rato.
 *
 * El 409 es el caso de las cuentas que vienen del acceso por código y todavía no
 * tienen contraseña: la pantalla lo usa para ofrecer crearla en ese momento.
 */
authRouter.post('/login', asyncHandler(async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Escribe tu email y tu contraseña.' });

  const email = normalizeEmail(parsed.data.email);
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) return res.status(404).json({ error: 'Ese email no tiene acceso a Light Weight.' });

  if (!user.passwordHash) {
    return res.status(409).json({
      sinContrasena: true,
      error: 'Esta cuenta todavía no tiene contraseña. Crea una para entrar.',
    });
  }

  if (!(await comparePassword(parsed.data.password, user.passwordHash))) {
    return res.status(401).json({ error: 'La contraseña no es correcta.' });
  }

  res.json({ token: signToken(user.id), user: toPublicUser(user) });
}));

const crearSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
});

/**
 * La primera contraseña de una cuenta que no tiene ninguna.
 *
 * Abierto sin autenticar a propósito, y es una decisión consciente: las tres
 * cuentas vienen del acceso por código y no tienen contraseña, así que durante un
 * rato quien conozca uno de esos emails podría ponerla antes que su dueño. Con
 * tres personas avisadas el riesgo es pequeño, y la ventana se cierra sola en
 * cuanto las tres entren: a partir de ahí este endpoint devuelve 409 siempre.
 *
 * Lo que NO hace es permitir cambiarla: para eso hacen falta la contraseña actual
 * (`PATCH /contrasena`) o un enlace del correo (`POST /restablecer`).
 */
authRouter.post('/crear-contrasena', asyncHandler(async (req, res) => {
  const parsed = crearSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Datos no válidos.' });
  }

  const email = normalizeEmail(parsed.data.email);
  if (esCuentaDemo(email)) {
    return res.status(403).json({ error: 'La cuenta de demostración se usa con el botón de demo.' });
  }

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) return res.status(404).json({ error: 'Ese email no tiene acceso a Light Weight.' });

  if (user.passwordHash) {
    return res.status(409).json({
      error: 'Esta cuenta ya tiene contraseña. Si no la recuerdas, pide cambiarla.',
    });
  }

  const actualizado = await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await hashPassword(parsed.data.password) },
  });

  // Acabas de elegirla: volver a escribirla para entrar no aporta nada.
  res.json({ token: signToken(actualizado.id), user: toPublicUser(actualizado) });
}));

const olvidadaSchema = z.object({ email: emailSchema });

/** Pide el enlace para poner una contraseña nueva sin saber la anterior. */
authRouter.post('/olvidada', asyncHandler(async (req, res) => {
  const parsed = olvidadaSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Escribe un email válido.' });

  const email = normalizeEmail(parsed.data.email);
  if (esCuentaDemo(email)) {
    return res.status(403).json({ error: 'La cuenta de demostración se usa con el botón de demo.' });
  }

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) return res.status(404).json({ error: 'Ese email no tiene acceso a Light Weight.' });

  const token = generarTokenRestablecer();

  // Los enlaces anteriores se queman: pedir uno nuevo debe invalidar el viejo, o
  // quedan varios vivos a la vez y basta con que se filtre uno.
  await prisma.$transaction([
    prisma.passwordReset.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    }),
    prisma.passwordReset.create({
      data: {
        userId: user.id,
        tokenHash: hashTokenRestablecer(token),
        expiresAt: new Date(Date.now() + RESET_TTL_MS),
      },
    }),
  ]);

  const enlace = `${baseDelFrontend()}/restablecer?token=${encodeURIComponent(token)}`;

  // Si el envío falla, el usuario tiene que enterarse: un 200 aquí lo dejaría
  // esperando un correo que nunca llegó.
  let entrega: EntregaEmail;
  try {
    entrega = await sendPasswordResetEmail(user.email, enlace);
  } catch (err) {
    console.error('[olvidada] No se ha podido enviar el email:', err);
    return res.status(502).json({ error: 'No se ha podido enviar el email. Inténtalo de nuevo.' });
  }

  // Al usuario solo le importa una cosa: si el correo le va a llegar a él o tiene
  // que pedirlo. Que el enlace esté en el buzón del administrador o en el log del
  // servidor es asunto de quien administra, no suyo.
  res.json(
    entrega === 'user'
      ? { entregado: true, message: 'Te hemos enviado un enlace a tu email.' }
      : { entregado: false, message: 'Pídele al administrador el enlace para cambiar tu contraseña.' },
  );
}));

const restablecerSchema = z.object({
  token: z.string().min(1),
  password: passwordSchema,
});

/** El enlace del correo, dentro de su hora y sin gastar, deja poner una nueva. */
authRouter.post('/restablecer', asyncHandler(async (req, res) => {
  const parsed = restablecerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Datos no válidos.' });
  }

  const reset = await prisma.passwordReset.findUnique({
    where: { tokenHash: hashTokenRestablecer(parsed.data.token) },
    include: { user: true },
  });

  // Un enlace gastado, caducado o inventado dan la misma respuesta: no hay nada
  // que ganar diciéndole a quien lo prueba cuál de las tres cosas es.
  if (!reset || reset.usedAt || reset.expiresAt < new Date()) {
    return res.status(400).json({ error: 'Este enlace ya no vale. Pide uno nuevo.' });
  }

  // Un solo uso: se gasta en la misma operación que cambia la contraseña, para
  // que no haya forma de usarlo dos veces si llegan dos peticiones a la vez.
  await prisma.$transaction([
    prisma.passwordReset.update({ where: { id: reset.id }, data: { usedAt: new Date() } }),
    prisma.user.update({
      where: { id: reset.userId },
      data: { passwordHash: await hashPassword(parsed.data.password) },
    }),
  ]);

  // Las sesiones abiertas en otros dispositivos siguen valiendo: el token no se
  // consulta en base de datos en cada petición (ver `AUTH_TOKEN_VERSION`), así que
  // no hay forma de cerrarlas sin pagar una consulta por petición. Con tres
  // usuarios de confianza es un precio que no merece la pena.
  res.json({ token: signToken(reset.userId), user: toPublicUser(reset.user) });
}));

const cambiarSchema = z.object({
  actual: z.string().min(1),
  nueva: passwordSchema,
});

/** Cambiarla desde dentro, sabiendo la de ahora. */
authRouter.patch('/contrasena', requireAuth, renovarToken, asyncHandler(async (req, res) => {
  const parsed = cambiarSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Datos no válidos.' });
  }

  const user = await prisma.user.findUnique({ where: { id: req.userId! } });
  if (!user) return res.status(503).json({ error: 'Tu cuenta no está disponible ahora mismo.' });

  if (!user.passwordHash) {
    return res.status(409).json({ error: 'Esta cuenta todavía no tiene contraseña.' });
  }

  // La actual se pide aunque la sesión esté abierta: un móvil desbloqueado encima
  // de la mesa no debería bastar para dejar a su dueño fuera de su propia cuenta.
  if (!(await comparePassword(parsed.data.actual, user.passwordHash))) {
    return res.status(401).json({ error: 'La contraseña actual no es correcta.' });
  }

  if (parsed.data.nueva === parsed.data.actual) {
    return res.status(400).json({ error: 'La contraseña nueva es igual que la actual.' });
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await hashPassword(parsed.data.nueva) },
  });

  res.status(204).end();
}));

/** La demo la emite cualquiera sin autenticar: no necesita persistir. */
const CADUCIDAD_DEMO = '12h';

/**
 * Acceso directo a la cuenta de demostración, sin email ni contraseña.
 *
 * Es deliberadamente público: sirve para que cualquiera pueda ver la aplicación
 * sin pedir acceso, igual que hacía el botón anterior.
 */
authRouter.post('/test-login', asyncHandler(async (_req, res) => {
  const user = await prisma.user.findUnique({ where: { email: TEST_USER_EMAIL } });
  if (!user) return res.status(404).json({ error: 'La cuenta de prueba no está disponible.' });

  res.json({ token: signToken(user.id, CADUCIDAD_DEMO), user: toPublicUser(user) });
}));

authRouter.get('/me', requireAuth, renovarToken, asyncHandler(async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.userId! } });
  // El token es válido (lo dice `requireAuth`); lo que falta es la fila. Pasa con un
  // reseed o una restauración de la base, y no es motivo para cerrar la sesión.
  if (!user) return res.status(503).json({ error: 'Tu cuenta no está disponible ahora mismo. Vuelve a intentarlo en un momento.' });

  // La sesión que se usa no caduca: se renueva sola antes de llegar al final.
  const token = tokenDeLaPeticion(req.header('authorization'));
  const tokenRenovado = token && tocaRenovar(token) ? signToken(user.id) : undefined;

  res.json({ ...toPublicUser(user), ...(tokenRenovado ? { tokenRenovado } : {}) });
}));

const updateMeSchema = z.object({
  name: z.string().min(2).max(60).optional(),
  avatarUrl: z
    .string()
    .regex(/^avatar:[1-9]$/)
    .nullable()
    .optional(),
  themeColor: z.enum(THEME_COLORS as [string, ...string[]]).nullable().optional(),
  sex: z.enum(['no_indicado', 'hombre', 'mujer']).optional(),
});

authRouter.patch('/me', requireAuth, renovarToken, asyncHandler(async (req, res) => {
  const parsed = updateMeSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const user = await prisma.user.update({ where: { id: req.userId! }, data: parsed.data });
  res.json(toPublicUser(user));
}));
