# Automatización Prueba de Rendimiento — Desafío #4

Prueba de rendimiento sobre el servicio REST público [FakeStore API](https://fakestoreapi.com), implementada con **k6** (Grafana). Todo el escenario está versionado como código: script de carga, fuente de datos externa, runners de ejecución e informe de resultados.

## Servicio bajo prueba

```
GET https://fakestoreapi.com/products/{ID}
```

Devuelve la información de un producto. IDs válidos: **1 al 19**, obtenidos dinámicamente desde la fuente de datos externa [data/products.json](data/products.json).

## Escenario de carga

| Fase | Comportamiento | Duración |
|---|---|---|
| Ramp-up | +1 usuario por segundo hasta llegar a 100 VUs | 100 s |
| Carga sostenida | 100 usuarios concurrentes constantes | 25 min |
| Ramp-down | −1 usuario por segundo hasta llegar a 0 VUs | 100 s |

Cada usuario virtual ejecuta en bucle: **espera aleatoria de 4 a 8 segundos** (think time) → petición `GET /products/{id}` con un ID aleatorio del dataset → validaciones de respuesta.

**Duración total: ~28 minutos.**

## Estructura del proyecto

```
├── data/
│   └── products.json          # Fuente de datos externa (IDs 1–19)
├── src/
│   └── performance-test.js    # Script k6: escenario, checks, thresholds, summary
├── scripts/
│   ├── run-test.ps1           # Ejecución completa ~28 min (Windows)
│   ├── run-test.sh            # Ejecución completa ~28 min (Linux/macOS)
│   ├── run-quick.ps1          # Mismo perfil comprimido a ~2 min, 100 VUs
│   └── run-smoke.ps1          # Validación mínima del script (~50 s, 5 VUs)
├── results/
│   ├── report.html            # Dashboard con gráficos (evidencia de la ejecución)
│   ├── summary.json           # Métricas completas en JSON
│   └── summary.txt            # Resumen en texto plano
└── docs/
    └── INFORME.md             # Informe de resultados, análisis y recomendaciones
```

## Requisitos

- [k6](https://grafana.com/docs/k6/latest/set-up/install-k6/) v1.x (`winget install k6 --source winget` en Windows, `brew install k6` en macOS)

No requiere Node.js ni dependencias adicionales: k6 es un binario único y el script usa solo módulos nativos de k6.

## Ejecución

**Prueba completa (~28 min):**

```powershell
# Windows
.\scripts\run-test.ps1
```

```bash
# Linux / macOS
./scripts/run-test.sh
```

**Perfil rápido (~2 min — misma forma de carga, llega a 100 VUs):**

```powershell
.\scripts\run-quick.ps1
```

**Smoke test (~50 s, valida el script sin esperar la prueba completa):**

```powershell
.\scripts\run-smoke.ps1
```

El perfil se controla con la variable `PROFILE` (`full` por defecto, `quick`, `smoke`):

```bash
k6 run --env PROFILE=quick src/performance-test.js
```

Al finalizar se generan en `results/`:

- `report.html` — dashboard interactivo de k6 con gráficos de VUs, throughput, tiempos de respuesta y percentiles a lo largo del tiempo. Abrir en cualquier navegador.
- `summary.json` / `summary.txt` — métricas agregadas (avg, min, med, max, P90, P95, P99, tasa de errores, throughput).

Durante la ejecución, el dashboard en vivo queda disponible en `http://localhost:5665`.

## Validaciones y criterios de aceptación

Cada respuesta se valida con 4 checks:

1. Status HTTP es `200`.
2. El body es JSON válido.
3. El `id` del producto devuelto coincide con el solicitado.
4. El producto contiene `title` (string) y `price` (number).

Thresholds (la prueba falla si no se cumplen):

| Métrica | Criterio |
|---|---|
| `http_req_failed` | tasa de errores < 1 % |
| `http_req_duration` | P95 < 2000 ms |
| `checks` | > 99 % de validaciones exitosas |

## Justificación de decisiones técnicas

- **k6 sobre JMeter/Postman:** el escenario completo queda versionado como código revisable en Git (sin XML ni colecciones binarias), el binario no requiere JVM, y el modelo de VUs con `ramping-vus` mapea 1:1 los requisitos de ramp-up/sostenido/ramp-down del desafío.
- **`SharedArray` para la fuente de datos:** carga el JSON una sola vez y lo comparte entre los 100 VUs por referencia, en lugar de duplicar el dataset en la memoria de cada usuario virtual.
- **JSON en lugar de CSV:** k6 parsea JSON de forma nativa; CSV requeriría la librería externa `papaparse`. Mismo cumplimiento del requisito con menos dependencias.
- **Think time antes de la petición:** `sleep(4 + Math.random() * 4)` reproduce el patrón solicitado (espera 4–8 s antes de cada request) y evita martillar la API a ritmo de máquina, simulando usuarios reales.
- **`ramping-vus` como executor:** controla usuarios concurrentes (no tasa de llegadas), que es exactamente lo que pide el desafío: "100 usuarios concurrentes durante 25 minutos".
- **Thresholds como criterios de aceptación:** convierten la prueba en un quality gate automatizable en CI — el proceso termina con exit code ≠ 0 si se degrada el servicio.
- **Dashboard HTML nativo de k6:** los gráficos del informe se generan sin herramientas adicionales (`K6_WEB_DASHBOARD_EXPORT`), manteniendo la solución autocontenida.

## Informe de resultados

El análisis completo de la ejecución (métricas, gráficos, cuellos de botella, conclusiones y recomendaciones) está en **[docs/INFORME.md](docs/INFORME.md)**.
