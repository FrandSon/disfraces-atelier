# Importes decimales, instantáneas y registro compensatorio
**Estado:** decisión de diseño.

USD NUMERIC(12,2), Decimal de Python, cadenas decimales en JSON. Cada asignación conserva la versión pactada, precio y garantía; el anticipo del ticket es la suma de cada precio de alquiler por su porcentaje de tarifa versionado, redondeada una sola vez al centavo (mitad hacia arriba). Supuesto para modelos mixtos: ponderar por precio, no promediar porcentajes. El usuario no envía precios calculados; se reconstruyen al confirmar y se rechaza cotización desactualizada. Un anticipo solo se aplica una vez. La garantía se registra como obligación reembolsable, no ingreso.

La devolución calcula cargos desde reglas pactadas, impide cobrar mora y día adicional por el mismo día y liquida una vez, con retención menor o igual a garantía, devolución restante y excedente para revisión. Asientos append-only, referencias únicas y reversión compensatoria auditada. La misma clave idempotente y cuerpo devuelve el resultado previo; distinto cuerpo da conflicto; resultado consultable por el mismo usuario y operación. La liquidación y asientos se crean atómicamente.

## Alternativas
- FLOAT y redondear por unidad: errores de precisión e inconsistencias acumuladas.
- Leer precios actuales al retornar: modifica un acuerdo ya cerrado.
- Actualizar o borrar pagos erróneos: pierde historial; preferir compensar.
- Almacenar solo total de ticket: dificulta justificar importe y reconciliar garantía.

## Consecuencias
Se requieren pruebas explícitas de límites, conservación de precios, referencias únicas, retransmisión, inversión/reversión, garantías y mezcla de tarifas. Ejemplos independientes: T03 renta $20, anticipo $6, garantía $30, cobro retiro $44; T05 cargo $35 y garantía $30, retención $30, excedente $5. No hay pasarela, datos de tarjetas ni facturación tributaria.
