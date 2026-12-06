-- Las rutinas salían por fecha de creación. Ahora las ordena cada uno.
ALTER TABLE "Routine" ADD COLUMN "order" INTEGER NOT NULL DEFAULT 0;

-- Las que ya existen conservan el orden en que se venían viendo.
WITH numeradas AS (
  SELECT "id", ROW_NUMBER() OVER (PARTITION BY "userId" ORDER BY "createdAt" ASC) - 1 AS pos
  FROM "Routine"
)
UPDATE "Routine" SET "order" = numeradas.pos
FROM numeradas WHERE "Routine"."id" = numeradas."id";
