# Carpintería — Prototipo v0.1

Prototipo estático para probar la importación de CSV de OpenCutList y la visualización de un archivo glTF 2.0 exportado desde SketchUp.

## Requisitos
- Navegador moderno con WebGL.
- Python 3 para servir los archivos localmente (o cualquier servidor estático).
- Conexión a internet para cargar Three.js desde jsDelivr en esta primera versión.

## Ejecutar en Windows
1. Descomprimir la carpeta.
2. Abrir Git Bash o una terminal dentro de la carpeta `carpinteria-prototipo`.
3. Ejecutar:

   ```bash
   python -m http.server 8000
   ```

4. Abrir `http://localhost:8000` en Chrome o Edge.
5. Presionar **Cargar ejemplo**, o elegir los archivos CSV y GLTF propios.

## Qué prueba esta versión
- Lectura de CSV delimitado por punto y coma o coma.
- Tabla de piezas y resumen de cantidades/espesores.
- Carga de GLTF con recursos embebidos.
- Vista 3D con órbita, zoom y encuadre automático.

## Límites conocidos
- Los archivos se procesan en el navegador y no se guardan en una base de datos.
- No se exporta PDF todavía.
- La asociación de una fila del CSV con una pieza 3D no está implementada. Los nombres pueden repetirse y el CSV puede agrupar varias unidades en una fila; se requiere definir una regla de coincidencia y validar con más modelos.
- En esta versión se asume GLTF con recursos embebidos. Si el exportador entrega `.bin` o texturas separados, hay que cargar esos recursos junto con el modelo.
- El prototipo usa CDN para Three.js; una versión sin conexión deberá incluir las dependencias localmente.
