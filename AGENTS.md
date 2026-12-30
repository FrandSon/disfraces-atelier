# Atelier — instrucciones del repositorio
- Leer GLOSSARY.md, docs/requirements/Atelier_SRS_3.2.md (secciones 1–7 antes del apéndice), ADR relevantes y HANDOFF.md antes de cambios. No sobrescribir las decisiones confirmadas.
- Trabajar en español, con datos 100 % sintéticos, presupuesto $0, S-SDLC y DevSecOps. Aplicar calidad, seguridad, UI/UX y accesibilidad según la fase.
- Mantener trazabilidad requisito → riesgo → control → prueba → evidencia. Prohibido afirmar implementación, conformidad o resultado sin prueba.
- Trabajar en una rama separada. Nunca hacer merge o push a main, publicar en público, desplegar, gastar ni cambiar permisos remotos sin autorización del propietario. No ocultar la asistencia de IA ni alterar autoría. Proteger secretos y datos personales.
- Pruebas defensivas solo sobre el laboratorio aislado; no realizar pruebas de ataque a Render, Neon ni terceros.
- Antes de modificar comportamiento, aplicar TDD en el límite acordado (API HTTP, PostgreSQL real, o flujo completo UI); probar positivo, negativo y límites. Desarrollar por incrementos y revisar respecto de estándares y especificación.
- No instalar dependencias Android en el equipo del estudiante. Compilaciones en CI. Revisar HANDOFF.md después de cada fase.
- Los archivos SQL escritos y revisados bajo sql/ sí se versionan; dumps y credenciales no.

## Agent skills

### Issue tracker
GitHub Issues de FrandSon/disfraces-atelier. Lean docs/agents/issue-tracker.md; no publicar hasta contar con autorización.

### Domain docs
Contexto único de alquiler de disfraces. Ver docs/agents/domain.md.
