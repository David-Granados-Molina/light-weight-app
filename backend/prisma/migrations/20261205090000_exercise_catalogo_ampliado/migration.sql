-- Catálogo ampliado: el ejercicio guarda también su nombre en inglés, cómo lo
-- clasifica el catálogo importado (parte del cuerpo, equipo, músculo objetivo),
-- las instrucciones en español y de dónde salió. Todo opcional: los 130 de
-- siempre se quedan igual. Migración aditiva.
ALTER TABLE "Exercise" ADD COLUMN "nameEn" TEXT;
ALTER TABLE "Exercise" ADD COLUMN "bodyPart" TEXT;
ALTER TABLE "Exercise" ADD COLUMN "equipment" TEXT;
ALTER TABLE "Exercise" ADD COLUMN "target" TEXT;
ALTER TABLE "Exercise" ADD COLUMN "instructions" TEXT;
ALTER TABLE "Exercise" ADD COLUMN "source" TEXT;

CREATE INDEX "Exercise_bodyPart_idx" ON "Exercise"("bodyPart");
CREATE INDEX "Exercise_equipment_idx" ON "Exercise"("equipment");
