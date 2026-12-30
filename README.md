# 1 X 2

App web de Chemari para preparar el boleto semanal de La Quiniela: probabilidades 1/X/2 con modelo Elo/Poisson, boleto de 6 € (8 columnas), copiar boleto y enlace a la web oficial de Loterías y Apuestas del Estado.

La actualización automática (`.github/workflows/actualizar.yml`, martes y viernes) descarga el boleto real en venta desde fuentes públicas gratuitas sin clave (casasdeapuestas.io para partidos y horarios, laranadetrespatas.com para porcentajes de casas y goles del Pleno) y genera `data/jornada.json`. Si una fuente falla, se conserva el JSON anterior.