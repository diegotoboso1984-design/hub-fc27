# Hub FC27db

Editor visual de la database de **EA Sports FC 27** para PC (app de Windows).

El Hub **no trae datos del juego**: trabaja con las tablas que **tú mismo exportas de tu propio FC 27** con FIFA Editor Tool (`players`, `teams`, `playernames`, `teamplayerlinks`, `leagueteamlinks` y cualquier otra tabla que quieras editar en la vista «Otras tablas»), y con las texturas (escudos, minifaces y logos) que exportes de la carpeta `imgAssets` del juego — incluidos los contenedores `.big`, que el Hub abre solo.

## Qué hace

- Navega tu database real por ligas, equipos y plantillas, y por la vista completa de jugadores con buscador y filtros (posición, equipo, media, potencial, edad, pie, filigranas, sexo…).
- Edita fichas de jugador (atributos con deslizadores, media, potencial, nombre) y de equipo (nombre completo, corto, abreviatura, presupuesto).
- Carga los gráficos del juego (escudos, minifaces, logos de liga) decodificando las texturas `.dds` dentro de la propia app, sin renombrar nada: cada imagen se coloca por su ID.
- Sustituye el escudo de un club o la miniface de un jugador desde la propia app.
- Guarda el proyecto con solo las tablas modificadas, listas para importar de vuelta en FIFA Editor Tool y compilar tu `.fifamod`.
- Recuerda tu database entre sesiones y se actualiza desde la propia app cuando hay una versión nueva en las Releases de este repositorio.

## Instalación

1. Ve a la pestaña **Releases** de este repositorio.
2. Descarga `HubFC27-Setup.exe` de la última versión.
3. Ejecútalo e instálalo. Las versiones nuevas se instalan encima desde la propia app, sin perder tu caché de gráficos, tus nombres de liga ni tus ajustes.

## Desarrollo

App de Electron (`main.js`, `preload.js`, interfaz en `app/index.html`) empaquetada con electron-builder como instalador NSIS x64. Banco de pruebas en `tests/` (`node tests/run.js`).

Proyecto personal, sin afiliación con EA Sports. Los datos y gráficos del juego son de tu propia copia de FC 27.
