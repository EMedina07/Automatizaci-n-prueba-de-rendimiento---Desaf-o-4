# Informe de Resultados — Prueba de Rendimiento FakeStore API

**Servicio:** `GET https://fakestoreapi.com/products/{ID}` (IDs 1–19, parametrizados desde JSON externo)
**Herramienta:** k6 v1.5.0
**Fecha de ejecución:** 2026-06-10
**Perfil ejecutado:** `quick` — misma forma de carga del desafío (ramp-up → 100 VUs sostenidos → ramp-down) comprimida a ~2 minutos para esta evidencia. El perfil `full` (ramp-up 100 s → 100 VUs por 25 min → ramp-down 100 s) es el predeterminado del script y se ejecuta con `.\scripts\run-test.ps1`.

---

## 1. Escenario ejecutado

| Fase | Carga | Duración |
|---|---|---|
| Ramp-up | 0 → 100 VUs | 30 s |
| Sostenido | 100 VUs concurrentes | 60 s |
| Ramp-down | 100 → 0 VUs | 30 s |

Cada VU espera aleatoriamente **4–8 s** antes de cada petición (think time) y selecciona un ID aleatorio del dataset externo (1–19).

## 2. Resultados — Métricas clave

### Volumen y throughput

| Métrica | Valor |
|---|---|
| Peticiones totales | **1 488** |
| Throughput | **11.86 req/s** |
| Iteraciones completadas | 1 488 |
| Datos recibidos | 1.9 MB |
| VUs máximos | 100 |

### Tiempos de respuesta (`http_req_duration`)

| Estadístico | Valor |
|---|---|
| Promedio | 268.40 ms |
| Mínimo | 162.39 ms |
| Mediana | **185.56 ms** |
| P90 | **214.38 ms** |
| P95 | **333.84 ms** |
| P99 | **2 050 ms** |
| Máximo | **13 890 ms** |

### Confiabilidad

| Métrica | Valor |
|---|---|
| Porcentaje de éxito | **100.00 %** (1 488/1 488) |
| Tasa de errores HTTP | **0.00 %** |
| Checks superados | **5 952/5 952 (100 %)** — status 200, JSON válido, ID coincidente, estructura del producto |

### Criterios de aceptación (thresholds)

| Threshold | Criterio | Resultado |
|---|---|---|
| `http_req_failed` | < 1 % | ✅ 0.00 % |
| `http_req_duration p(95)` | < 2 000 ms | ✅ 333.84 ms |
| `checks` | > 99 % | ✅ 100 % |

**Los gráficos interactivos** (VUs en el tiempo, throughput, percentiles de latencia, transferencia) están en [results/report.html](../results/report.html) — abrir en el navegador.

## 3. Análisis del comportamiento bajo carga

1. **El servicio es estable en el cuerpo de la distribución.** La mediana (186 ms) y el P90 (214 ms) están muy cerca entre sí, lo que indica un comportamiento consistente para el ~90 % de las peticiones, incluso con 100 usuarios concurrentes.

2. **Existe una cola de latencia pronunciada.** El P99 salta a ~2 s y el máximo llega a **13.9 s** — dos órdenes de magnitud sobre la mediana. Ese salto se concentró en la fase de **ramp-up**, cuando los 100 VUs abrían conexiones nuevas de forma simultánea.

3. **El think time domina el ritmo de carga.** Con esperas de 4–8 s por iteración, 100 VUs generan ~12 req/s. El servicio nunca se acercó a saturación de throughput: la carga es realista (usuarios navegando), no un stress test.

4. **Cero errores funcionales.** Todas las respuestas fueron HTTP 200 con el producto correcto, incluso las lentas — el servicio degrada en latencia, no en disponibilidad.

## 4. Posibles cuellos de botella identificados

| # | Evidencia | Cuello de botella probable |
|---|---|---|
| 1 | Máx. 13.9 s y P99 de 2 s concentrados en el ramp-up | **Cold start / escalado del backend**: la API (alojada en infraestructura serverless/compartida) tarda en aprovisionar capacidad ante un aumento súbito de conexiones. |
| 2 | `http_req_blocked` con P95 de 119 ms y `http_req_tls_handshaking` P95 de 70 ms | **Costo de establecimiento de conexión TLS**: cada VU nuevo paga DNS + TCP + TLS. Con ramp-up de 1 VU/s en el perfil completo este costo se diluye, pero confirma que el servidor no usa keep-alive agresivo ni session resumption óptima. |
| 3 | `http_req_waiting` ≈ `http_req_duration` (267 ms de 268 ms) | **El tiempo está en el servidor (TTFB), no en la red**: el procesamiento backend/consulta de datos es el componente dominante de la latencia, no la transferencia. |

## 5. Conclusiones

- El servicio **cumple los criterios de aceptación** definidos: 0 % de errores, P95 de 334 ms (límite: 2 000 ms) y 100 % de checks superados con 100 usuarios concurrentes.
- El comportamiento es **estable y predecible para el percentil 90**, con una latencia base de ~185 ms.
- El riesgo identificado es la **latencia de cola bajo ráfagas de conexiones nuevas** (P99 de 2 s, picos de 14 s): un porcentaje pequeño de usuarios reales percibiría el servicio como lento justo en momentos de crecimiento de tráfico.
- A ~12 req/s el servicio no muestra señales de saturación; para encontrar su límite real haría falta un stress test con tasa de llegadas creciente (executor `ramping-arrival-rate`).

## 6. Recomendaciones de mejora

**Sobre el servicio (para el equipo de backend):**

1. **Mitigar el cold start**: mantener instancias mínimas calientes (provisioned concurrency / min replicas) para absorber ráfagas de conexiones sin penalizar la latencia de cola.
2. **Optimizar el establecimiento de conexión**: habilitar HTTP/2 o keep-alive agresivo y TLS session resumption para reducir el costo de los handshakes detectado en `http_req_blocked`.
3. **Agregar caché**: las respuestas de catálogo (productos 1–19) son altamente cacheables — un CDN o caché de aplicación con TTL corto reduciría el TTFB (~185 ms) que hoy domina la latencia.
4. **Monitorear percentiles altos, no promedios**: el promedio (268 ms) oculta picos de 14 s. Alertar sobre P99 capturaría la degradación real percibida por usuarios.

**Sobre la estrategia de pruebas (siguientes pasos):**

5. **Stress test** con `ramping-arrival-rate` para encontrar el punto de saturación real (el think time de 4–8 s limita el throughput a ~12 req/s).
6. **Soak test** (carga sostenida por horas) para detectar degradación gradual o fugas de recursos.
7. **Correlacionar con métricas del servidor** (CPU, memoria, conexiones) — en esta prueba de caja negra solo observamos síntomas del lado cliente; el requisito "uso de recursos" aplica únicamente si se tiene acceso a la infraestructura del servicio.

---

*Reproducir esta ejecución: `.\scripts\run-quick.ps1` · Ejecución completa del desafío (25 min sostenidos): `.\scripts\run-test.ps1` · Evidencias en [results/](../results/).*
