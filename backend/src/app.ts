import 'dotenv/config';
import express, { NextFunction, Request, Response } from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { authRouter } from './routes/auth';
import { exerciseImagesRouter } from './routes/exercise-images';
import { exerciseProfilesRouter } from './routes/exercise-profiles';
import { exercisesRouter } from './routes/exercises';
import { routinesRouter } from './routes/routines';
import { sessionsRouter } from './routes/sessions';
import { dashboardRouter } from './routes/dashboard';
import { progressRouter } from './routes/progress';
import { adminRouter } from './routes/admin';
import { dietRouter } from './routes/diet';
import { CABECERA_TOKEN_INVALIDO, requireAuth } from './middleware/requireAuth';
import { CABECERA_TOKEN_RENOVADO, renovarToken } from './middleware/renovarToken';
import { requireAdmin } from './middleware/requireAdmin';

/**
 * Red de seguridad del proceso.
 *
 * Express 4 no reenvía al middleware de error las promesas rechazadas dentro de
 * un handler `async`: se convierten en `unhandledRejection` y Node ≥15 mata el
 * proceso. Basta un error de base de datos en una petición para dejar la API
 * entera fuera de servicio para todo el mundo, que es justo lo que pasaba al
 * consultar el catálogo con una columna sin migrar.
 *
 * Aquí se registra y se sigue vivo. La petición que falló se queda sin respuesta
 * —el cliente verá un tiempo de espera agotado—, pero el resto de la API sigue
 * funcionando, que es la diferencia entre un endpoint roto y una caída total.
 */
process.on('unhandledRejection', (reason) => {
  console.error('[unhandledRejection]', reason);
});

process.on('uncaughtException', (error) => {
  console.error('[uncaughtException]', error);
});

export const app = express();

// Render termina el TLS en su proxy: sin esto todas las peticiones llegarían
// con la misma IP y los límites de abajo echarían a todo el mundo a la vez.
app.set('trust proxy', 1);

// Frontend y API viven en dominios distintos: el navegador oculta a la página
// toda cabecera de respuesta que no esté aquí, y sin ellas ni la señal de token
// inválido ni el token renovado llegarían al cliente en producción.
app.use(
  cors({
    origin: process.env.CORS_ORIGIN ?? 'http://localhost:4200',
    exposedHeaders: [CABECERA_TOKEN_INVALIDO, CABECERA_TOKEN_RENOVADO],
  }),
);
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

app.get('/api/health', (_req, res) => res.json({ ok: true }));

/**
 * Las rutas de entrada son las únicas sin autenticar, y cada intento cuesta un
 * bcrypt —o un correo. Sin tope, una contraseña de ocho caracteres se prueba a
 * fuerza bruta, se agota la cuota de correo y se tumba la API a base de hashes.
 * Los topes son holgados: entrar, o equivocarse un par de veces, nunca los roza.
 */
const limite = (minutos: number, maximo: number) =>
  rateLimit({
    windowMs: minutos * 60 * 1000,
    limit: maximo,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Demasiados intentos seguidos. Espera un momento y vuelve a probar.' },
    // Las pruebas entran decenas de veces seguidas desde la misma IP y agotarían
    // el tope a mitad del fichero, dejando fallos que no son del código. El
    // contador es lo único que se apaga; los endpoints se prueban enteros.
    skip: () => process.env.NODE_ENV === 'test',
  });

// El token renovado viaja en la respuesta de GET /me: que no se quede en
// ninguna caché por el camino, ni se sirva la de un usuario a otro.
app.use('/api/auth', (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  res.set('Vary', 'Authorization');
  next();
});

// El más apretado es el que manda correo: cuesta cuota y llena un buzón ajeno.
app.use('/api/auth/login', limite(15, 30));
app.use('/api/auth/crear-contrasena', limite(60, 10));
app.use('/api/auth/olvidada', limite(60, 5));
app.use('/api/auth/restablecer', limite(60, 20));
app.use('/api/auth/contrasena', limite(60, 20));
app.use('/api/auth/test-login', limite(60, 30));

app.use('/api/auth', authRouter);

const autenticado = [requireAuth, renovarToken];

app.use('/api/exercises', autenticado, exercisesRouter);
app.use('/api/exercise-profiles', autenticado, exerciseProfilesRouter);
app.use('/api/exercise-images', autenticado, exerciseImagesRouter);
app.use('/api/routines', autenticado, routinesRouter);
app.use('/api/sessions', autenticado, sessionsRouter);
app.use('/api/dashboard', autenticado, dashboardRouter);
app.use('/api/progress', autenticado, progressRouter);
app.use('/api/diet', autenticado, dietRouter);
app.use('/api/admin', autenticado, requireAdmin, adminRouter);

// Cierra la cadena: cualquier error que llegue por next(err) sale como 500 con
// cuerpo JSON, en vez de como el HTML por defecto de Express.
app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[error]', error);
  if (res.headersSent) return;
  res.status(500).json({ error: 'Error interno del servidor' });
});
