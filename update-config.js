'use strict';
/* ============================================================
   Configuración de la auto-actualización de Hub FC27db

   La app busca versiones nuevas en las Releases de este
   repositorio de GitHub (proveedor «github» de electron-updater)
   y usa los metadatos (latest.yml) que electron-builder genera
   en cada build junto al instalador.

   Desde el 2026-12-31 el repositorio es PÚBLICO (decisión de
   Diego): electron-updater puede leer el feed y DESCARGAR el
   instalador dentro de la app, sin ningún token. Flujo: aviso
   dentro de la app con las novedades → «Descargar ahora» con
   progreso → «Instalar y reiniciar». El ajuste «Recibir
   versiones de prueba» sigue mandando sobre las pre-releases.

   Si el repositorio cambiara de nombre o de cuenta, basta
   cambiar estas dos constantes y recompilar la app.
   ============================================================ */
const UPDATE_OWNER = 'diegotoboso1984-design';
const UPDATE_REPO = 'hub-fc27';

module.exports = { UPDATE_OWNER, UPDATE_REPO };
