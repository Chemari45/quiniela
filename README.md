# 1 X 2

App web de Chemari para preparar el boleto semanal de La Quiniela: probabilidades 1/X/2 con modelo Elo/Poisson, boleto de 6 € (8 columnas), copiar boleto y enlace a la web oficial de Loterías y Apuestas del Estado.

La actualización automática (`.github/workflows/actualizar.yml`, martes y viernes) descarga Primera y Segunda de API-Football usando el secret `API_FOOTBALL_KEY` del repositorio y genera `data/jornada.json`. Sin ese secret, la app funciona con datos de ejemplo y edición manual.

La casa se queda el 45 % de lo recaudado; solo el 55 % va a premios. El boleto hay que introducirlo a mano en la web oficial.
