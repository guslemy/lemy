-- (2026-12-15) Esta migración ya se aplicó en producción: creó therapist_funnel y therapist_stage_history.
-- Salió de una copia de la conversación de trabajo que siguió corriendo en paralelo (ver 0072_pipeline.sql,
-- que es la versión que usa el código). therapist_funnel NO se usa en ningún lado; se deja el archivo
-- sin sentencias para que no cree nada si alguien vuelve a correr las migraciones desde cero.
select 1;
