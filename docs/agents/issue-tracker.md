# Issue tracker — GitHub

Repositorio: FrandSon/disfraces-atelier. GitHub Issues es la fuente de trabajo confirmada. PR como superficie de triage: no.
- Consultar via gh issue view/list cuando gh esté autenticado; el conector GitHub verificado es alternativa para lecturas.
- Preparar borradores en docs/backlog/. Publicar en el repositorio público solo con autorización: gh issue create --title ... --body-file ...
- En cada ticket incluir IDs SRS, criterio observable, prueba, evidencia y bloqueadores. Preferir dependencias nativas; si no existen, indicar "Blocked by: #n".
- Una referencia #n corresponde al repo de Atelier; nunca al repositorio original de las skills.
- Guardar el identificador real al publicar; no inventar números. Mantener historial de decisiones.
- No hay skill triage instalada; no crear etiquetas automáticamente. El CLI gh no tiene credenciales en el entorno actual, aunque el conector pudo leer repositorio y rama.
