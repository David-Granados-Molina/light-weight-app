-- Qué ejercicios van en superserie. Los que comparten número dentro de la misma
-- rutina (o del mismo entreno) y van seguidos se hacen alternando. NULL es un
-- ejercicio suelto: todo lo que ya existe arranca así, que es como se venía
-- registrando.
ALTER TABLE "RoutineExercise" ADD COLUMN "supersetGroup" INTEGER;
ALTER TABLE "SessionExercise" ADD COLUMN "supersetGroup" INTEGER;
