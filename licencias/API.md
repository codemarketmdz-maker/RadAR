# API Tiempo MDZ (para clientes)
Base: `https://TU-WORKER.workers.dev/api/v1` · Cabecera: `Authorization: Bearer tmdz_...`

## Clima
- `GET /buscar?q=mendoza&pais=AR` — busca ciudades y devuelve lat/lon
- `GET /actual?lat=-32.89&lon=-68.84` — condiciones actuales (temperatura, sensación, humedad, viento, rachas, presión, UV)
- `GET /horas?lat=..&lon=..&n=24` — pronóstico por hora (hasta 72)
- `GET /dias?lat=..&lon=..&n=7` — pronóstico diario (hasta 16)

## Radar y estaciones
- `GET /estaciones` · `GET /radar/list?id=RMA1` · `GET /radar/img?f=ARCHIVO`

Errores: 401 clave inválida · 403 vencida o sin ese alcance · 429 tope diario. Valores en °C, km/h, mm, hPa. Datos de referencia, no es un servicio oficial.
