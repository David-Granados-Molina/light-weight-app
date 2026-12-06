-- El sexo de quien usa la app, solo para elegir la silueta del mapa muscular.
-- Arranca sin indicar para todo el mundo: nadie tiene que contestar nada para
-- seguir usando la app, y quien no conteste ve la silueta que ya veía.
CREATE TYPE "Sex" AS ENUM ('no_indicado', 'hombre', 'mujer');

ALTER TABLE "User" ADD COLUMN "sex" "Sex" NOT NULL DEFAULT 'no_indicado';

-- Las tres cuentas que existen hoy se rellenan aquí: no hay registro público,
-- las cuentas se dan de alta a mano, y así nadie tiene que entrar a su perfil a
-- marcar algo que ya se sabe. Por nombre y no por email porque el email es un
-- dato que cambia; si mañana hay más gente, esta sentencia no les toca.
UPDATE "User" SET "sex" = 'mujer' WHERE lower("name") IN ('mar', 'filo');
UPDATE "User" SET "sex" = 'hombre' WHERE lower("name") = 'david';
