'use strict';
/* ============================================================
   Configuración de la auto-actualización del Hub FC 27 (v2.1)

   La app busca versiones nuevas en las Releases de este
   repositorio de GitHub (proveedor «github» de electron-updater)
   y usa los metadatos (latest.yml) que electron-builder genera
   en cada build junto al instalador.

   OJO: el repositorio es PRIVADO (decisión de Diego). Sin un token
   —y no se incrusta ninguno—, electron-updater no puede descargar
   desde él: la comprobación al arrancar es silenciosa y la descarga
   de una versión nueva se hace desde la página de Releases abierta
   en el navegador de Diego, donde él sí está identificado.

   Si el repositorio se crea con otro nombre o en otra cuenta,
   basta cambiar estas dos constantes y recompilar la app.
   ============================================================ */
const UPDATE_OWNER = 'diegotoboso1984-design';
const UPDATE_REPO = 'hub-fc27';

module.exports = { UPDATE_OWNER, UPDATE_REPO };
