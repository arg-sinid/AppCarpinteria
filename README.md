# Carpintería — Despiece, 3D y Presupuesto

App 100% estática: no requiere servidor, base de datos externa ni build.
Los datos se guardan en el navegador con IndexedDB.

## Flujo de trabajo con SketchUp

1. **CSV (lista de corte):** SketchUp Pro → *Generar informe* → exportar como CSV.
   La app lee el formato `Cantidad;Longitud;Anchura;Designación;Grosor;Nombre del material`.
2. **3D:** exportá el modelo con el plugin glTF Exporter (Centaur) en `.glb` (recomendado)
   o `.gltf` con buffer embebido.
3. En la app: *Nuevo proyecto* → importá el CSV → importá el modelo → cargá precios por m² → *Generar PDF*.

## Publicar en GitHub Pages (gratis)

1. Crear un repositorio en GitHub (público).
2. Subir `index.html`, `css/` y `js/`.
3. *Settings → Pages → Source: Deploy from a branch → Branch: main /root* → Save.
4. En 1–2 minutos la app está en `https://<usuario>.github.io/<repo>/`.

> Nota: las CDN (three.js, jsPDF) requieren internet. Los datos (proyectos, CSV,
> modelos 3D, logo, precios) viven en IndexedDB de cada navegador.
