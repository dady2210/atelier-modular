# Atelier Modular — MCP de producción (piezas de Redes en lote)

Permite pedirle a un cliente MCP (Claude, etc.) **contenido para una semana**: carruseles y placas de Redes ya compuestos y exportados, con el mismo motor, revisor de calidad y exportador que la aplicación. **0 dependencias**: Node 20+ y Chrome instalado.

> Es un servidor distinto del de Instagram (`mcp-instagram/`). Este **produce** las piezas; el otro **las publica**. Pueden usarse juntos (ver «Publicar»).

## Cómo funciona

```
Claude (redacta el texto de cada pieza)
   └─ MCP stdio ─► mcp-atelier/server.js
        ├─ leer_feed      → js/lib/feed.js           (RSS / Atom / RDF, sin navegador: no hay CORS)
        ├─ analizar       → js/lib/art-director.js   (limpieza, cifras, citas, ¿cabe?)
        └─ crear_piezas   → Chrome sin pantalla + Grilla.html (Dirección de Arte → editor Redes → PNG/JPG)
```

La redacción la hace el cliente; el MCP no inventa texto. Lo que entrega es siempre lo que saldría de la app a mano.

## Registro

Añade el servidor a la configuración MCP de tu cliente (ver `mcp-config.example.json`):

```json
{
  "mcpServers": {
    "atelier-produccion": {
      "command": "node",
      "args": ["D:/TIPOGRAFIA/mcp-atelier/server.js"]
    }
  }
}
```

En Claude Code: `claude mcp add atelier-produccion -- node D:/TIPOGRAFIA/mcp-atelier/server.js`.

Requisitos: Chrome en una ruta habitual (o `CHROME_PATH=ruta/chrome.exe`) y conexión a internet (la app carga Tailwind, fuentes y librerías de un CDN, como en las pruebas e2e).

## Herramientas

| Herramienta | Para qué |
|---|---|
| `leer_feed` | Lee un feed por enlace o XML y devuelve las notas (título, medio, fecha, autoría, licencia, resumen, texto opcional). Marca las que solo traen resumen. Rechaza direcciones de la red local. |
| `analizar` | Limpia un texto y devuelve titular, cifras clave, citas, comparativas, propuestas con puntaje y si cabe en N placas. |
| `crear_piezas` | Compone y exporta hasta 14 piezas por llamada. |

### Texto de cada pieza

El análisis entiende este formato (el prompt de redacción de la app pide lo mismo):

```
Titular
Bajada de una frase

Párrafo corto, una idea.

Párrafo corto, otra idea.

Desocupación: 8,3%          ← datos: «Etiqueta: valor», uno por línea
«Texto de la cita» — AUTORÍA

Fuente: Medio, título breve ← se quita del cuerpo y va a fuentes.txt
```

### `crear_piezas`

| Parámetro | Descripción |
|---|---|
| `piezas[]` | `texto` (obligatorio), `id`, `titulo`, `placas` (1–10), `formato`, `propuesta` (0–2), `semilla`, `direccion`, `fuentes[]`, `leyenda` |
| `carpeta` | Subcarpeta dentro de `salida-atelier/` (por defecto `semana-AAAA-MM-DD`). No admite rutas absolutas ni `..`. |
| `formato` | `ig_portrait` 1080×1350 (por defecto), `ig_story` 1080×1920, `square` 1080×1080 |
| `placas` | Placas por defecto (8). `1` = placa suelta. Máximo 10 (límite de un carrusel). |
| `direccion` | `escuela`, `tipografia`, `papel`, `acento` (`#rrggbb`), `fotos`, `densidad`, `capitular`. Lo que falte lo decide el Director de Arte. |
| `salida` | `png`, `jpg` o `ambos` (por defecto). Instagram exige JPG. |
| `borrador_instagram` | `true` guarda cada pieza como borrador en `mcp-instagram/outbox/` (no publica nada). |

Por pieza se crea `salida-atelier/<carpeta>/<id>/`:

```
01-hook.png / .jpg   02-editorial.png / .jpg   …   (una por placa)
proyecto.json        ← se reabre en el editor con «Importar»
fuentes.txt          ← fuentes declaradas + las «Fuente:» detectadas en el texto
leyenda.txt          ← si diste `leyenda`
```

La respuesta trae, por pieza: dirección elegida, puntaje de calidad (revisor con medición real), correcciones aplicadas, avisos (texto que sobra, titulares recortados) y qué tamaño resolvería un exceso de texto.

La carpeta de salida base se cambia con `ATELIER_OUT_DIR`.

## Ejemplo: una semana

> «Hazme contenido de divulgación sobre El Niño para una semana en Redes. Lunes: carrusel de datos. Martes: una cita. Miércoles: carrusel explicativo. Jueves: una placa. Viernes: resumen. Usa estos feeds: … Estilo suizo, acento azul.»

El cliente: 1) `leer_feed` de cada enlace; 2) redacta cada pieza con las notas como fuentes (reescribiendo, usando solo cifras que aparezcan en ellas, citándolas); 3) `analizar` si quiere comprobar que cabe; 4) `crear_piezas` con las cinco piezas; 5) lee el informe y corrige lo que avise (por ejemplo, subir `placas` o acortar).

## Publicar

Con `borrador_instagram: true` cada pieza queda en la bandeja de `mcp-instagram`. Después, con ese servidor: `instagram_list_drafts` y `instagram_publish_draft` (usa `dry_run: true` para validar sin publicar). Publicar requiere tus credenciales en `mcp-instagram/.env`; revisa siempre las piezas antes.

## Seguridad y límites

- `leer_feed` solo abre `http(s)` y rechaza `localhost`, redes privadas y direcciones de enlace local, porque el enlace puede venir de contenido ajeno.
- Los archivos solo se escriben dentro de la carpeta de salida; los nombres se normalizan.
- Una sola sesión de Chrome a la vez (las llamadas se encolan). Cuenta unos 4–12 s por pieza.
- Solo modo **Redes**. Revista, fanzine e infografía siguen siendo de la app.
- No busca ni descarga fotos. El banco de la app trae fotos de archivo que casi nunca tienen que ver con el tema, así que por defecto (`fotos: "abstracto"`) se sustituyen por composiciones geométricas en el color de acento. Con `fotos: "banco"` se dejan las del banco. Las fotos propias se ponen después en el editor (`proyecto.json`).
- Las placas sueltas (`placas: 1`) usan una plantilla horizontal que deja mucho blanco en un formato 4:5, y la cita larga cabe en la bajada, no en el titular. Para piezas con más peso visual usa un mini-carrusel de 3 a 5 placas.
- Si el texto no trae citas, la placa de cita del carrusel repite la bajada con la autoría «Dirección editorial»: revisa esa placa.
- Los datos «Etiqueta: valor» del texto alimentan las tarjetas de cifras y el gráfico; si no los pones, el motor intenta sacarlos de las frases y las etiquetas salen peores.
- El revisor mide la composición, no verifica hechos: **revisa los datos antes de publicar**.
- Respeta la licencia del contenido que uses como fuente.
