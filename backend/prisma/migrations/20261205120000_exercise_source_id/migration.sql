-- Identificador del ejercicio en el catálogo de origen. Permite reimportar sin
-- duplicar ni pisar: en el origen hay varios ejercicios con el mismo nombre.
ALTER TABLE "Exercise" ADD COLUMN "sourceId" TEXT;

CREATE UNIQUE INDEX "Exercise_sourceId_key" ON "Exercise"("sourceId");
