import 'dotenv/config';
import { app } from './app';
import { describeMailConfig } from './lib/mailer';

/**
 * Levantar el servidor va aparte de montarlo: las pruebas necesitan la app de
 * Express entera, con sus rutas y su middleware, pero sin que nadie se quede
 * escuchando en un puerto.
 */
const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => {
  console.log(`fitness-api escuchando en http://localhost:${port}`);
  // Cómo se van a entregar los códigos de acceso, dicho en el arranque: es la
  // primera pregunta cuando alguien no puede entrar.
  console.log(describeMailConfig());
});
