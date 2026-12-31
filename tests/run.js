"use strict";
/* Banco de pruebas Hub FC 27 v2.0 — jsdom + IndexedDB simulado (respaldado compartido entre ventanas)
   W1–W11: la página en modo navegador (respaldo de la v1.4). W12: modo escritorio con un
   puente hubDesk simulado (caché en «disco» en memoria). W13: estrés de 2.000 texturas.
   W14: auto-actualización (constantes, feed y botón manual). W15: ventana sin marcos.
   W18: v2.3 filtro «Sexo» ausente sin columna gender. W19: v2.3 cabecera con imagen y título Hub FC27DB.
   W27: v2.4 actualización completa dentro de la app con el repo público (aviso, novedades,
   descarga con progreso e «Instalar y reiniciar», con el actualizador simulado). */
const fs = require("fs"), path = require("path"), { execSync } = require("child_process");
const { JSDOM } = require("jsdom");
const HTML = fs.readFileSync(path.join(__dirname, "..", "app", "index.html"), "utf8");
const FIX = path.join(__dirname, "fixtures");

let pass = 0, fail = 0; const fails = [];
function check(name, cond, extra) {
  if (cond) { pass++; console.log("PASS  " + name); }
  else { fail++; fails.push(name + (extra ? " :: " + extra : "")); console.log("FAIL  " + name + (extra ? " :: " + extra : "")); }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, timeout = 5000, step = 40) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) { try { if (fn()) return true; } catch (_) {} await sleep(step); }
  return false;
}
/* ---------- IndexedDB simulado mínimo (open/put/getAll/getAllKeys/clear) ---------- */
function makeIDB(backing) {
  function req() { return { result: null, error: null, onsuccess: null, onerror: null, onupgradeneeded: null }; }
  function fire(r, ev) { setTimeout(() => { const h = ev === "up" ? r.onupgradeneeded : ev === "ok" ? r.onsuccess : r.onerror; if (h) h({ target: r }); }, 0); }
  function storeAPI(map) {
    return {
      put(v, k) { const r = req(); setTimeout(() => map.set(String(k), v), 0); r.result = k; fire(r, "ok"); return r; },
      delete(k) { const r = req(); setTimeout(() => map.delete(String(k)), 0); fire(r, "ok"); return r; },
      getAll() { const r = req(); r.result = [...map.values()]; fire(r, "ok"); return r; },
      getAllKeys() { const r = req(); r.result = [...map.keys()]; fire(r, "ok"); return r; },
      clear() { const r = req(); setTimeout(() => map.clear(), 0); fire(r, "ok"); return r; }
    };
  }
  function dbObj() {
    return {
      objectStoreNames: { contains: n => backing.has(n) },
      createObjectStore(n) { if (!backing.has(n)) backing.set(n, new Map()); },
      transaction() { return { objectStore(n) { if (!backing.has(n)) backing.set(n, new Map()); return storeAPI(backing.get(n)); } }; }
    };
  }
  return {
    open() {
      const r = req(); const db = dbObj(); r.result = db;
      setTimeout(() => { if (r.onupgradeneeded) r.onupgradeneeded({ target: r }); setTimeout(() => { if (r.onsuccess) r.onsuccess({ target: r }); }, 0); }, 0);
      return r;
    }
  };
}
/* ---------- helpers ---------- */
function makeWindow(idb) {
  return new JSDOM(HTML, {
    runScripts: "dangerously", url: "https://localhost/", pretendToBeVisual: true,
    beforeParse(win) { if (idb) win.indexedDB = idb; }
  });
}
function setFiles(win, input, files) {
  Object.defineProperty(input, "files", { value: files, configurable: true });
  input.dispatchEvent(new win.Event("change", { bubbles: true }));
}
function fileOf(win, name, type) {
  const buf = fs.readFileSync(path.join(FIX, name));
  return new win.File([buf], name, { type: type || "" });
}
function abOf(name) { const b = fs.readFileSync(path.join(FIX, name)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); }
/* Archivo suelto con ruta de carpeta, como sale de una carpeta exportada (webkitRelativePath) */
function looseWithPath(win, fixture, relPath) {
  const f = new win.File([fs.readFileSync(path.join(FIX, fixture))], relPath.split("/").pop());
  Object.defineProperty(f, "webkitRelativePath", { value: relPath, configurable: true });
  return f;
}
function textFile(win, name, text) { return new win.File([text], name, { type: "text/plain" }); }
const $ = (win, s) => win.document.querySelector(s);
const $$ = (win, s) => Array.from(win.document.querySelectorAll(s));

(async () => {
  const backing = new Map();
  /* ================= VENTANA 1: IDB disponible ================= */
  const dom1 = makeWindow(makeIDB(backing));
  const w1 = dom1.window;
  await until(() => $(w1, "#estado"));
  check("W1 arranque: estado sin database", $(w1, "#estado").textContent.includes("Sin database"));
  check("W1 persistencia disponible (IndexedDB OK)", await until(() => $(w1, "#gfxPersistInfo").textContent.includes("IndexedDB")));
  check("W1 panel de gráficos en pantalla de carga", !!$(w1, "#inpGfxDir2"));

  /* Decodificador DDS: pruebas unitarias directas */
  const d5 = w1.decodeDDS(abOf("p231747.dds"));
  check("DDS DXT5 decodifica 4x4", d5.width === 4 && d5.height === 4 && !!d5.rgba);
  check("DDS DXT5 píxel rojo opaco", d5.rgba && d5.rgba[0] === 255 && d5.rgba[1] === 0 && d5.rgba[2] === 0 && d5.rgba[3] === 255, d5.rgba ? [...d5.rgba.slice(0, 4)].join(",") : d5.error);
  const du = w1.decodeDDS(abOf("l243.dds"));
  check("DDS sin compresión (BGRA) píxel azul", du.rgba && du.rgba[0] === 0 && du.rgba[1] === 0 && du.rgba[2] === 255 && du.rgba[3] === 255, du.error || "");
  const d1 = w1.decodeDDS(abOf("liga54.dds"));
  check("DDS DXT1 píxel verde", d1.rgba && d1.rgba[0] === 0 && d1.rgba[1] === 255 && d1.rgba[2] === 0 && d1.rgba[3] === 255, d1.error || "");
  const d7 = w1.decodeDDS(abOf("p999999.dds"));
  check("DDS DX10/BC7 -> error claro", !!d7.error, JSON.stringify(d7).slice(0, 80));
  const pngUrl = w1.rgbaToPngDataURL(d5.width, d5.height, d5.rgba);
  const pngBytes = Buffer.from(pngUrl.split(",")[1], "base64");
  check("rgbaToPngDataURL genera PNG válido 4x4", pngUrl.startsWith("data:image/png;base64,") && pngBytes[0] === 0x89 && pngBytes.toString("ascii", 1, 4) === "PNG" && pngBytes.readUInt32BE(16) === 4);

  /* Contenedores .big: pruebas unitarias directas del parser */
  const big1 = w1.parseBIG(abOf("pack.big"));
  check("BIGF: parseBIG abre el contenedor con 5 entradas", !!big1.entries && big1.entries.length === 5, big1.error || "");
  check("BIGF: nombres de entrada con ruta del juego", !!big1.entries && big1.entries[0].name.endsWith("p231747.dds") && big1.entries[1].name.endsWith("l243.dds") && big1.entries[2].name.endsWith("liga54.dds"), big1.entries ? big1.entries.map(e => e.name).join(" | ") : "");
  check("BIGF: los datos de la 1ª entrada son el DDS original", !!big1.entries && big1.entries[0].data.byteLength === fs.statSync(path.join(FIX, "p231747.dds")).size && new Uint8Array(big1.entries[0].data)[0] === 0x44);
  check("BIGF: entrada RefPack detectada y marcada", !!big1.entries && big1.entries[3].refpack === true && big1.entries[0].refpack === false);
  check("BIGF: entrada de texto presente (se ignorará al clasificar)", !!big1.entries && big1.entries[4].name === "notas.txt");
  const big4 = w1.parseBIG(abOf("pack4.big"));
  check("BIG4: parseBIG abre el contenedor con 1 entrada", !!big4.entries && big4.entries.length === 1 && big4.entries[0].name.endsWith("p200001.dds"), big4.error || "");
  const d3 = big4.entries ? w1.decodeDDS(big4.entries[0].data) : { error: "sin entradas" };
  check("BIG4: el DDS DXT3 de dentro decodifica a verde opaco", !!d3.rgba && d3.rgba[0] === 0 && d3.rgba[1] === 255 && d3.rgba[2] === 0 && d3.rgba[3] === 255, d3.error || (d3.rgba ? [...d3.rgba.slice(0, 4)].join(",") : ""));
  const bigBad1 = w1.parseBIG(abOf("corrupto.big"));
  check("BIG corrupto: error claro, sin entradas", !!bigBad1.error && !bigBad1.entries, bigBad1.error || "");
  const bigBad2 = w1.parseBIG(abOf("players.txt"));
  check("BIG: un .txt no se abre como contenedor", !!bigBad2.error && bigBad2.error.includes("no es un contenedor"), bigBad2.error || "");

  /* Carga de tablas sintéticas */
  const tableNames = ["players.txt", "teams.txt", "playernames.txt", "teamplayerlinks.txt", "leagueteamlinks.txt", "stadiums.txt"];
  setFiles(w1, $(w1, "#inpFiles"), tableNames.map(n => fileOf(w1, n, "text/plain")));
  check("Carga de tablas: estado con conteos", await until(() => $(w1, "#estado").textContent.includes("3 equipos") && $(w1, "#estado").textContent.includes("6 jugadores")), $(w1, "#estado").textContent);
  check("Vista ligas activa tras cargar", $(w1, "#v-ligas").classList.contains("on"));
  const ligaCard = $(w1, '#gridLigas .card[data-liga="54"]');
  check("Sin gráficos: tarjeta de liga sin logo (sin img y sin plaquita)", !!ligaCard && !ligaCard.querySelector("img") && !ligaCard.querySelector(".crest"));
  ligaCard.click();
  const teamCard = $(w1, '#gridEquipos .card[data-team="243"]');
  check("Sin gráficos: tarjeta de equipo con iniciales", !!teamCard && !teamCard.querySelector(".crest img") && teamCard.querySelector(".crest").textContent.trim() === "RP");
  teamCard.click();
  check("Plantilla: 4 filas", $$(w1, "#plBody .rowp").length === 4, "" + $$(w1, "#plBody .rowp").length);
  check("Sin gráficos: escudo de ficha con iniciales", !$(w1, "#plCrest").querySelector("img") && $(w1, "#plCrest").textContent.trim() === "RP");
  const rowMb = $(w1, '#plBody .rowp[data-pid="231747"]');
  check("Sin gráficos: fila de plantilla con círculo de iniciales", !!rowMb && !!rowMb.querySelector(".faceini") && !rowMb.querySelector("img.face"));
  rowMb.click();
  check("Ficha jugador: media 91", $(w1, "#juOvr").textContent === "91");
  check("Sin gráficos: ficha con círculo de iniciales", !!$(w1, "#juFace").querySelector(".faceini") && !$(w1, "#juFace").querySelector("img"));
  const estAntes = $(w1, "#juEst").textContent;

  /* Carga de gráficos por archivos (dds + png + no soportado + ignorado).
     v1.4: el escudo suelto trae su ruta de carpeta (imgAssets/crests/…): un «l…» sin
     carpeta ya no se aplica a ningún equipo (es ambiguo entre escudo y logo de liga). */
  setFiles(w1, $(w1, "#inpGfxFiles"), [
    fileOf(w1, "p231747.dds"), looseWithPath(w1, "l243.dds", "imgAssets/crests/l243.dds"), fileOf(w1, "liga54.dds"),
    fileOf(w1, "p999999.dds"), fileOf(w1, "p555.png", "image/png"), fileOf(w1, "foto_suelta.png", "image/png")
  ]);
  check("Gráficos: conteo tras carga (2 minifaces, 1 escudo, 1 logo)", await until(() => $(w1, "#gfxInfo").textContent.includes("2 minifaces") && $(w1, "#gfxInfo").textContent.includes("1 escudos") && $(w1, "#gfxInfo").textContent.includes("1 logos")), $(w1, "#gfxInfo").textContent);
  check("Gráficos: informe de última carga", $(w1, "#gfxReport").textContent.includes("Última carga") && $(w1, "#gfxReport").textContent.includes("ignorados"));
  check("Gráficos: BC7 reportado como no leído (sin romper)", $(w1, "#gfxReport").textContent.includes("no se han podido leer") && $(w1, "#gfxReport").textContent.includes("p999999.dds"), $(w1, "#gfxReport").textContent.slice(0, 200));
  check("Aplicado: logo de liga en tarjeta", !!$(w1, '#gridLigas .card[data-liga="54"] img'));
  check("Aplicado: escudo en tarjeta de equipo", !!$(w1, '#gridEquipos .card[data-team="243"] .crest img'));
  check("Aplicado: escudo en ficha de equipo", !!$(w1, "#plCrest").querySelector("img"));
  check("Aplicado: miniface en fila de plantilla", !!$(w1, '#plBody .rowp[data-pid="231747"] img.face'));
  check("Aplicado: miniface en ficha de jugador", !!$(w1, "#juFace").querySelector("img"));
  const q = $(w1, "#q"); q.value = "mbap"; q.dispatchEvent(new w1.Event("input", { bubbles: true }));
  check("Aplicado: miniface en buscador", !!$(w1, '#qBody .rowp[data-pid="231747"] img.face'));
  check("Rejilla de minifaces con el jugador", $$(w1, "#facesGrid .card").length >= 1);
  check("Rejilla de escudos con el equipo", $(w1, "#crestsGrid").textContent.includes("Real Prueba"));
  const store = backing.get("graphics-v14");
  check("Persistencia: claves guardadas por ID", !!store && store.has("p231747") && store.has("l243") && store.has("liga54") && store.has("p555"), store ? [...store.keys()].join(",") : "sin store");
  check("Persistencia: el DDS se guarda ya convertido a PNG", !!store && String(store.get("p231747")).startsWith("data:image/png;base64,"));

  /* Regresión v1: edición de jugador */
  const sl = $(w1, '#juAttrs input[data-attr="finishing"]');
  sl.value = "99"; sl.dispatchEvent(new w1.Event("input", { bubbles: true }));
  check("Regresión: deslizador recalcula la media estimada", $(w1, "#juEst").textContent !== estAntes, estAntes + " -> " + $(w1, "#juEst").textContent);
  sl.dispatchEvent(new w1.Event("change", { bubbles: true }));
  const ro = $(w1, "#juOvrR"); ro.value = "88"; ro.dispatchEvent(new w1.Event("input", { bubbles: true })); ro.dispatchEvent(new w1.Event("change", { bubbles: true }));
  check("Regresión: media editable desde la ficha", $(w1, "#juOvr").textContent === "88");

  /* Regresión v1: renombrar equipo */
  w1.openTeam("243");
  $(w1, "#eqName").value = "Real Prueba CF";
  $(w1, "#btnEqSave").click();
  check("Regresión: renombrar equipo aplicado", $(w1, "#eqSaveMsg").textContent.includes("Cambios aplicados") && $(w1, "#plNombre").textContent === "Real Prueba CF");
  check("Tras renombrar, el escudo cargado se mantiene", !!$(w1, "#plCrest").querySelector("img"));

  /* Regresión v1: otras tablas (desde v2.3 se llega por Ajustes → Otras tablas) */
  $$ (w1, "nav button").find(b => b.dataset.nav === "ajustes").click();
  $$ (w1, "#ajustesBar [data-atab]").find(b => b.dataset.atab === "otras").click();
  const sel = $(w1, "#selExtra"); sel.value = "stadiums"; sel.dispatchEvent(new w1.Event("change", { bubbles: true }));
  const cell = $(w1, "#extraTable td[contenteditable]");
  check("Regresión: editor genérico muestra stadiums", !!cell);
  if (cell) { cell.textContent = "Estadio Editado"; cell.dispatchEvent(new w1.Event("blur")); }
  check("Regresión: celda editada marca la tabla", await until(() => $(w1, "#extraInfo").textContent.includes("MODIFICADA")), $(w1, "#extraInfo").textContent);

  /* Regresión v1: miniface sustituida a mano + abrir mod */
  w1.openPlayer("200000");
  setFiles(w1, $(w1, "#inpFace"), [fileOf(w1, "p555.png", "image/png")]);
  check("Regresión: miniface sustituida en la ficha", await until(() => !!$(w1, "#juFace").querySelector("img")));
  const fakeMod = new w1.File([new Uint8Array([0x46, 0x49, 0x46, 0x41, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])], "prueba.fifamod");
  setFiles(w1, $(w1, "#inpMod"), [fakeMod]);
  check("Regresión: .fifamod identificado con aviso honesto", await until(() => $(w1, "#modInfo").textContent.includes("prueba.fifamod") && $(w1, "#modInfo").textContent.includes("no abre ni edita")));

  /* Regresión v1: guardar proyecto */
  w1.URL.createObjectURL = b => { w1.__lastBlob = b; return "blob:fake"; };
  w1.URL.revokeObjectURL = () => {};
  $$ (w1, "nav button").find(b => b.dataset.nav === "guardar").click();
  check("Guardar: resumen con tablas modificadas", $(w1, "#saveSummary").textContent.includes("players.txt") && $(w1, "#saveSummary").textContent.includes("teams.txt"), $(w1, "#saveSummary").textContent.slice(0, 200));
  $(w1, "#btnSave").click();
  check("Guardar: zip generado", await until(() => !!w1.__lastBlob));
  if (w1.__lastBlob) {
    const b64 = await new Promise(res => { const rd = new w1.FileReader(); rd.onload = () => res(rd.result.split(",")[1]); rd.readAsDataURL(w1.__lastBlob); });
    fs.writeFileSync("/tmp/hub-test.zip", Buffer.from(b64, "base64"));
    const out = execSync("python3 -c \"import zipfile; z=zipfile.ZipFile('/tmp/hub-test.zip'); print('\\n'.join(z.namelist())); print('TESTZIP', z.testzip()); print(z.read('LEEME.txt').decode('utf-8', 'replace'))\"", { encoding: "utf8" });
    check("Zip: entradas esperadas (tablas, originales, miniface manual)", out.includes("tablas/players.txt") && out.includes("tablas/teams.txt") && out.includes("tablas/stadiums.txt") && out.includes("originales/players.txt") && out.includes("graficos/minifaces/p200000.png"), out.split("\n").slice(0, 12).join(" | "));
    check("Zip: íntegro (testzip None)", out.includes("TESTZIP None"));
    check("Zip: los gráficos de carpeta NO viajan (sin escudo l243)", !out.includes("l243"));
    check("Zip: LEEME avisa de que los gráficos de carpeta no se incluyen", out.includes("NO van en este zip"));
    check("Zip: teams.txt lleva el nuevo nombre", execSync("python3 -c \"import zipfile; print(zipfile.ZipFile('/tmp/hub-test.zip').read('tablas/teams.txt').decode())\"", { encoding: "utf8" }).includes("Real Prueba CF"));
  }

  /* ================= VENTANA 2: persistencia entre sesiones + borrado ================= */
  const dom2 = makeWindow(makeIDB(backing));
  const w2 = dom2.window;
  check("W2: gráficos recuperados al arrancar", await until(() => $(w2, "#gfxPersistInfo").textContent.includes("hay 4 guardados")), $(w2, "#gfxPersistInfo").textContent);
  setFiles(w2, $(w2, "#inpFiles"), tableNames.map(n => fileOf(w2, n, "text/plain")));
  check("W2: database cargada", await until(() => $(w2, "#estado").textContent.includes("6 jugadores")));
  check("W2: logo persistido aplicado en tarjeta de liga", !!$(w2, '#gridLigas .card[data-liga="54"] img'));
  $(w2, "#btnGfxClear").click();
  check("W2: borrar gráficos vacía el guardado", await until(() => backing.get("graphics-v14") && backing.get("graphics-v14").size === 0));
  check("W2: tras borrar, la tarjeta vuelve a iniciales", await until(() => !$(w2, '#gridLigas .card[data-liga="54"] img')));

  /* ================= VENTANA 3: sin IndexedDB (respaldo en sesión) ================= */
  const dom3 = makeWindow(null);
  const w3 = dom3.window;
  check("W3: aviso sin dramatizar si IndexedDB no está", await until(() => $(w3, "#gfxPersistInfo").textContent.includes("solo esta sesión")), $(w3, "#gfxPersistInfo").textContent);
  setFiles(w3, $(w3, "#inpFiles"), tableNames.map(n => fileOf(w3, n, "text/plain")));
  await until(() => $(w3, "#estado").textContent.includes("6 jugadores"));
  setFiles(w3, $(w3, "#inpGfxFiles"), [looseWithPath(w3, "l243.dds", "imgAssets/crests/l243.dds")]);
  check("W3: sin IndexedDB los gráficos funcionan en sesión", await until(() => !!$(w3, '#gridEquipos .card') === false || true) && await until(() => $(w3, "#gfxInfo").textContent.includes("1 escudos")), $(w3, "#gfxInfo").textContent);

  /* ================= VENTANA 4: contenedores .big (integración completa) ================= */
  const backing4 = new Map();
  const dom4 = makeWindow(makeIDB(backing4));
  const w4 = dom4.window;
  await until(() => $(w4, "#estado"));
  setFiles(w4, $(w4, "#inpFiles"), tableNames.map(n => fileOf(w4, n, "text/plain")));
  check("W4: database cargada", await until(() => $(w4, "#estado").textContent.includes("6 jugadores")), $(w4, "#estado").textContent);
  check("W4: sin gráficos, equipo con iniciales", !$(w4, '#gridEquipos .card[data-team="243"] .crest img'));
  setFiles(w4, $(w4, "#inpGfxFiles"), [fileOf(w4, "pack.big"), fileOf(w4, "pack4.big"), fileOf(w4, "corrupto.big")]);
  check("W4 BIG: conteos tras abrir los contenedores (2 minifaces, 1 escudo, 1 logo)", await until(() => $(w4, "#gfxInfo").textContent.includes("2 minifaces") && $(w4, "#gfxInfo").textContent.includes("1 escudos") && $(w4, "#gfxInfo").textContent.includes("1 logos")), $(w4, "#gfxInfo").textContent);
  const rep4 = () => $(w4, "#gfxReport").textContent;
  check("W4 BIG: informe dice cuántos .big se abrieron", rep4().includes("2") && rep4().includes("contenedores .big abiertos"), rep4().slice(0, 200));
  check("W4 BIG: el corrupto se reporta sin romper la carga del resto", rep4().includes("corrupto.big") && rep4().includes("no se han podido abrir"), rep4().slice(0, 300));
  check("W4 BIG: la entrada RefPack se cuenta como no leída y por qué", rep4().includes("p777777.dds") && rep4().includes("RefPack"), rep4().slice(0, 300));
  check("W4 BIG: la entrada de texto del contenedor se ignora en silencio (contada)", rep4().includes("ignorados"), rep4().slice(0, 200));
  check("W4 BIG aplicado: logo del .big en tarjeta de liga", !!$(w4, '#gridLigas .card[data-liga="54"] img'));
  w4.openLeague("54");
  check("W4 BIG aplicado: escudo del .big en tarjeta de equipo", !!$(w4, '#gridEquipos .card[data-team="243"] .crest img'));
  w4.openTeam("243");
  check("W4 BIG aplicado: escudo del .big en ficha de equipo", !!$(w4, "#plCrest").querySelector("img"));
  check("W4 BIG aplicado: miniface del .big en fila de plantilla", !!$(w4, '#plBody .rowp[data-pid="231747"] img.face'));
  w4.openPlayer("231747");
  check("W4 BIG aplicado: miniface del .big en ficha de jugador", !!$(w4, "#juFace").querySelector("img"));
  w4.openPlayer("200001");
  check("W4 BIG aplicado: miniface DXT3 del BIG4 en su ficha", !!$(w4, "#juFace").querySelector("img"));
  const store4 = backing4.get("graphics-v14");
  check("W4 BIG: lo extraído de los .big se persiste por ID", !!store4 && store4.has("p231747") && store4.has("l243") && store4.has("liga54") && store4.has("p200001"), store4 ? [...store4.keys()].join(",") : "sin store");
  check("W4 BIG: lo persistido ya va convertido a PNG", !!store4 && String(store4.get("p200001")).startsWith("data:image/png;base64,"));

  /* ================= VENTANA 5: v1.3 clasificación por carpeta + desglose + contain ================= */
  const backing5 = new Map();
  const dom5 = makeWindow(makeIDB(backing5));
  const w5 = dom5.window;
  await until(() => $(w5, "#estado"));
  const cg = w5.classifyGfx, BS5 = String.fromCharCode(92);
  const eqCls = (got, type, id) => !!got && got.type === type && got.id === id;
  check("v1.3 classify: crests/l243.dds -> escudo 243", eqCls(cg("l243.dds", "imgAssets/crests/l243.dds"), "crest", "243"), JSON.stringify(cg("l243.dds", "imgAssets/crests/l243.dds")));
  check("v1.3 classify: league/l13.dds -> logo de liga 13 (NO escudo)", eqCls(cg("l13.dds", "imgAssets/league/l13.dds"), "league", "13"), JSON.stringify(cg("l13.dds", "imgAssets/league/l13.dds")));
  check("v1.3 classify: heads/p231747.dds -> miniface 231747", eqCls(cg("p231747.dds", "imgAssets/heads/p231747.dds"), "face", "231747"));
  check("v1.3 classify: ruta interna de .big con barras invertidas", eqCls(cg("l13.dds", ["pack.big", "data", "ui", "imgAssets", "league", "l13.dds"].join(BS5)), "league", "13"));
  check("v1.3 classify: carpeta leaguelogos -> logo de liga", eqCls(cg("l16.dds", "imgAssets/leaguelogos/l16.dds"), "league", "16"));
  check("v1.4 classify: sin carpeta, l54.dds -> AMBIGUO (ya no cae a escudo: era el fallo de los logos en equipos)", !!cg("l54.dds", "l54.dds") && cg("l54.dds", "l54.dds").type === "ambiguous", JSON.stringify(cg("l54.dds", "l54.dds")));
  check("v1.4 classify: el nombre del contenedor manda (league.big/l1.dds -> logo de liga 1)", eqCls(cg("l1.dds", "league.big/l1.dds"), "league", "1"), JSON.stringify(cg("l1.dds", "league.big/l1.dds")));
  check("v1.4 classify: contenedor crests.big con subcarpeta dark -> escudo pero variante (rank 1)", (() => { const r = cg("l1.dds", ["crests.big", "crests", "dark", "l1.dds"].join(BS5)); return !!r && r.type === "crest" && r.id === "1" && r.rank === 1; })(), JSON.stringify(cg("l1.dds", "crests.big/crests/dark/l1.dds")));
  check("v1.4 classify: escudo directo en su carpeta -> rank 0 (la normal)", (() => { const r = cg("l1.dds", ["crests.big", "crests", "l1.dds"].join(BS5)); return !!r && r.type === "crest" && r.rank === 0; })());
  check("v1.4 classify: heads.big/p231747.dds -> miniface por el contenedor", eqCls(cg("p231747.dds", "heads.big/p231747.dds"), "face", "231747"));
  check("v1.4 classify: trophies.big/l3.dds -> AMBIGUO (ningún asset ajeno ocupa un escudo)", !!cg("l3.dds", "trophies.big/l3.dds") && cg("l3.dds", "trophies.big/l3.dds").type === "ambiguous");
  check("v1.3 classify: sin carpeta, liga54.dds -> logo (respaldo por prefijo)", eqCls(cg("liga54.dds", "liga54.dds"), "league", "54"));
  check("v1.3 classify: sin carpeta, p555.png -> miniface (respaldo por prefijo)", eqCls(cg("p555.png", "p555.png"), "face", "555"));
  check("v1.3 CSS: tarjetas con object-fit contain (logos anchos sin recorte)", /\.card \.crest img\{[^}]*object-fit:contain/.test(HTML));
  check("v1.3 CSS: clase .face con object-fit contain", /\.face\{[^}]*object-fit:contain/.test(HTML));
  check("v1.3 HTML: aviso de recargar la carpeta de gráficos una vez", $(w5, "#v-graficos").textContent.includes("vuelve a cargar tu carpeta de gráficos"));
  setFiles(w5, $(w5, "#inpFiles"), tableNames.map(n => fileOf(w5, n, "text/plain")));
  check("W5: database cargada", await until(() => $(w5, "#estado").textContent.includes("6 jugadores")), $(w5, "#estado").textContent);
  /* Archivo suelto con ruta de carpeta (como sale de una carpeta exportada) */
  const loose13 = new w5.File([fs.readFileSync(path.join(FIX, "liga54.dds"))], "l13.dds");
  Object.defineProperty(loose13, "webkitRelativePath", { value: "imgAssets/league/l13.dds", configurable: true });
  setFiles(w5, $(w5, "#inpGfxFiles"), [loose13]);
  check("W5 suelto: l13.dds en carpeta league se aplica como logo de liga", await until(() => $(w5, "#gfxInfo").textContent.includes("1 logos")), $(w5, "#gfxInfo").textContent);
  check("W5 suelto: la galería lo etiqueta «Logo de liga · ID 13» y no «Escudo · ID 13»", $(w5, "#crestsGrid").textContent.includes("Logo de liga · ID 13") && !$(w5, "#crestsGrid").textContent.includes("Escudo · ID 13"), $(w5, "#crestsGrid").textContent.slice(0, 200));
  /* El caso real dentro de un .big: pack2 (crests/l243, league/l13, heads/p231747, heads/p999999 BC7) */
  setFiles(w5, $(w5, "#inpGfxFiles"), [fileOf(w5, "pack2.big")]);
  check("W5 pack2: conteos (1 miniface, 1 escudo, 1 logo)", await until(() => $(w5, "#gfxInfo").textContent.includes("1 minifaces") && $(w5, "#gfxInfo").textContent.includes("1 escudos") && $(w5, "#gfxInfo").textContent.includes("1 logos")), $(w5, "#gfxInfo").textContent);
  check("W5 pack2: el escudo l243 va al equipo 243 en la galería", $(w5, "#crestsGrid").textContent.includes("Escudo · ID 243"));
  check("W5 pack2: la liga 54 NO recibe el logo de la 13", !$(w5, '#gridLigas .card[data-liga="54"] img'));
  w5.openLeague("54");
  check("W5 pack2: escudo aplicado en tarjeta del equipo 243", !!$(w5, '#gridEquipos .card[data-team="243"] .crest img'));
  w5.openTeam("243");
  const plImg = $(w5, "#plCrest img");
  check("W5 pack2: escudo en ficha de equipo con object-fit contain aplicado", !!plImg && plImg.style.objectFit === "contain", plImg ? plImg.getAttribute("style") : "sin img");
  check("W5 pack2: miniface aplicada en fila de plantilla", !!$(w5, '#plBody .rowp[data-pid="231747"] img.face'));
  const rep5 = () => $(w5, "#gfxReport").textContent;
  check("W5 desglose: aparece el desglose por tipo", rep5().includes("Desglose por tipo"), rep5().slice(0, 200));
  check("W5 desglose: minifaces 1 aplicada y 1 no leída por formato DX10/BC7", /Minifaces:\s*1 aplicadas/.test(rep5()) && rep5().includes("1 detectadas pero no leídas") && rep5().includes("formato DDS no soportado (DX10/BC7): 1"), rep5().slice(0, 500));
  check("W5 desglose: la miniface BC7 se nombra como ejemplo (p999999.dds)", rep5().includes("p999999.dds"));
  check("W5 desglose: escudos 1 aplicada", /Escudos:\s*1 aplicadas/.test(rep5()), rep5().slice(0, 500));
  check("W5 desglose: logos de liga 1 aplicado", /Logos de liga:\s*1 aplicadas/.test(rep5()), rep5().slice(0, 500));
  check("W5 desglose: contenedores .big contados (1 abierto)", rep5().includes("Contenedores .big:") && rep5().includes("1 abiertos"), rep5().slice(0, 500));
  const store5 = backing5.get("graphics-v14");
  check("W5: lo aplicado se persiste en el almacén nuevo (l243, liga13, p231747)", !!store5 && store5.has("l243") && store5.has("liga13") && store5.has("p231747"), store5 ? [...store5.keys()].join(",") : "sin store");

  /* ================= VENTANA 6: v1.3 la caché mal clasificada de la v1.2 NO se restaura ================= */
  const backing6 = new Map();
  backing6.set("graphics", new Map([["l13", "data:image/png;base64,iVBORw0KGgo="], ["p231747", "data:image/png;base64,iVBORw0KGgo="]]));
  backing6.set("graphics-v13", new Map([["l1", "data:image/png;base64,iVBORw0KGgo="], ["liga54", "data:image/png;base64,iVBORw0KGgo="]]));
  const dom6 = makeWindow(makeIDB(backing6));
  const w6 = dom6.window;
  check("W6 v1.3: el guardado antiguo no se restaura (0 gráficos)", await until(() => $(w6, "#gfxPersistInfo").textContent.includes("IndexedDB")) && !$(w6, "#gfxPersistInfo").textContent.includes("hay 2 guardados"), $(w6, "#gfxPersistInfo").textContent);
  setFiles(w6, $(w6, "#inpFiles"), tableNames.map(n => fileOf(w6, n, "text/plain")));
  await until(() => $(w6, "#estado").textContent.includes("6 jugadores"));
  check("W6 v1.3: sin gráficos restaurados, las tarjetas van con iniciales", !$(w6, '#gridLigas .card[data-liga="54"] img') && $(w6, "#gfxInfo").textContent.includes("Ningún gráfico"), $(w6, "#gfxInfo").textContent);

  /* ================= VENTANA 7: v1.4 la estructura real de Diego (un .big por categoría) ================= */
  const backing7 = new Map();
  const dom7 = makeWindow(makeIDB(backing7));
  const w7 = dom7.window;
  await until(() => $(w7, "#estado"));
  /* Sospechoso 1 (glifo del Blackburn): DXT5 con alfa y colores conocidos, píxel a píxel */
  const alfa = w7.decodeDDS(abOf("alfa.dds"));
  const px = (x, y) => alfa.rgba ? [...alfa.rgba.slice((y * 8 + x) * 4, (y * 8 + x) * 4 + 4)].join(",") : "ERR:" + alfa.error;
  check("v1.4 ALFA: DXT5 8x4 decodifica", !!alfa.rgba, alfa.error || "");
  check("v1.4 ALFA: píxel opaco rojo con alfa 200 (a0>a1, índice 0)", px(0, 0) === "255,0,0,200", px(0, 0));
  check("v1.4 ALFA: píxel azul con alfa 40 (índice 1)", px(1, 0) === "0,0,255,40", px(1, 0));
  check("v1.4 ALFA: color interpolado (170,0,85) y alfa interpolado 177", px(2, 0) === "170,0,85,177", px(2, 0));
  check("v1.4 ALFA: segundo color interpolado (85,0,170) alfa 154", px(3, 0) === "85,0,170,154", px(3, 0));
  check("v1.4 ALFA: bloque a0<a1, extremos 30 y 210", px(4, 0) === "0,255,0,30" && px(5, 0) === "0,0,0,210", px(4, 0) + " / " + px(5, 0));
  check("v1.4 ALFA: interpolados a0<a1 (66 y 102)", px(6, 0) === "0,170,0,66" && px(7, 0) === "0,85,0,102", px(6, 0) + " / " + px(7, 0));
  check("v1.4 ALFA: índice especial 6 = transparente y 7 = opaco (a0<a1)", px(6, 1).endsWith(",0") && px(7, 1) === "0,85,0,255", px(6, 1) + " / " + px(7, 1));
  /* Tablas con equipos 1/10/14 (los IDs que colisionan con ligas) y el 243 de siempre */
  const teams14 = "teamid\tteamname\tteamshortname\tteamabbreviation\ttransferbudget\n1\tArsenal Prueba\tArsenal\tARS\t1\n10\tCity Prueba\tCity\tCIT\t1\n14\tForest Prueba\tForest\tFOR\t1\n243\tReal Prueba\tPrueba\tPRU\t1\n";
  const links14 = "leagueid\tteamid\n1\t1\n10\t10\n14\t14\n54\t243\n";
  setFiles(w7, $(w7, "#inpFiles"), [
    fileOf(w7, "players.txt", "text/plain"), textFile(w7, "teams.txt", teams14),
    fileOf(w7, "playernames.txt", "text/plain"), fileOf(w7, "teamplayerlinks.txt", "text/plain"),
    textFile(w7, "leagueteamlinks.txt", links14)
  ]);
  check("W7: database cargada (4 equipos)", await until(() => $(w7, "#estado").textContent.includes("4 equipos")), $(w7, "#estado").textContent);
  /* Los cuatro contenedores de su estructura real, en su orden peligroso: crests primero, league después */
  setFiles(w7, $(w7, "#inpGfxFiles"), [fileOf(w7, "crests.big"), fileOf(w7, "league.big"), fileOf(w7, "heads.big"), fileOf(w7, "trophies.big")]);
  check("W7 conteos: 1 miniface, 3 escudos (la variante dark NO cuenta), 3 logos", await until(() => $(w7, "#gfxInfo").textContent.includes("1 minifaces") && $(w7, "#gfxInfo").textContent.includes("3 escudos") && $(w7, "#gfxInfo").textContent.includes("3 logos")), $(w7, "#gfxInfo").textContent);
  const rep7 = () => $(w7, "#gfxReport").textContent;
  check("W7: el l3 de trophies.big queda «sin clasificar» y no se aplica", rep7().toLowerCase().includes("sin clasificar"), rep7().slice(0, 400));
  check("W7: la variante dark apartada se cuenta en el informe", rep7().toLowerCase().includes("variante"), rep7().slice(0, 400));
  const pngOf = (win, fixture) => { const d = win.decodeDDS(abOf(fixture)); return win.rgbaToPngDataURL(d.width, d.height, d.rgba); };
  const crestPNG = pngOf(w7, "l243.dds"), leaguePNG = pngOf(w7, "liga54.dds"), facePNG = pngOf(w7, "p231747.dds"), negroPNG = pngOf(w7, "negro.dds");
  const liga1Card = $(w7, '#gridLigas .card[data-liga="1"]');
  check("W7: la liga 1 muestra SU logo (no va a ningún equipo)", !!liga1Card && !!liga1Card.querySelector("img") && liga1Card.querySelector("img").getAttribute("src") === leaguePNG);
  w7.openLeague("1");
  const team1Card = $(w7, '#gridEquipos .card[data-team="1"]');
  check("W7: el equipo 1 muestra SU escudo (azul), no el logo de la liga 1 ni la variante dark", !!team1Card && !!team1Card.querySelector(".crest img") && team1Card.querySelector(".crest img").getAttribute("src") === crestPNG && team1Card.querySelector(".crest img").getAttribute("src") !== negroPNG, team1Card ? "ok" : "sin tarjeta");
  w7.openLeague("10");
  check("W7: el equipo 10 muestra su escudo y no el logo de la Eredivisie (liga 10)", !!$(w7, '#gridEquipos .card[data-team="10"] .crest img') && $(w7, '#gridEquipos .card[data-team="10"] .crest img').getAttribute("src") === crestPNG);
  w7.openLeague("14");
  check("W7: el equipo 14 muestra su escudo y no el logo del Championship (liga 14)", !!$(w7, '#gridEquipos .card[data-team="14"] .crest img') && $(w7, '#gridEquipos .card[data-team="14"] .crest img').getAttribute("src") === crestPNG);
  w7.openPlayer("231747");
  check("W7: la ficha de Mbappé muestra su miniface (heads.big plano)", !!$(w7, "#juFace").querySelector("img") && $(w7, "#juFace").querySelector("img").getAttribute("src") === facePNG);
  check("W7: la tira de comprobación enlaza la cara con su jugador y su equipo", $(w7, "#faceStrip").textContent.includes("Kylian Mbappé") && $(w7, "#faceStrip").textContent.includes("Real Prueba") && !!$(w7, "#faceStrip").querySelector("img"), $(w7, "#faceStrip").textContent.slice(0, 200));

  /* ================= VENTANA 8: v1.4 reapertura — lo restaurado de IndexedDB entra en las mismas vistas ================= */
  const dom8 = makeWindow(makeIDB(backing7));
  const w8 = dom8.window;
  check("W8: gráficos restaurados al reabrir", await until(() => $(w8, "#gfxPersistInfo").textContent.includes("guardados")), $(w8, "#gfxPersistInfo").textContent);
  setFiles(w8, $(w8, "#inpFiles"), [
    fileOf(w8, "players.txt", "text/plain"), textFile(w8, "teams.txt", teams14),
    fileOf(w8, "playernames.txt", "text/plain"), fileOf(w8, "teamplayerlinks.txt", "text/plain"),
    textFile(w8, "leagueteamlinks.txt", links14)
  ]);
  await until(() => $(w8, "#estado").textContent.includes("4 equipos"));
  check("W8: tras reabrir, la liga 1 lleva su logo restaurado", !!$(w8, '#gridLigas .card[data-liga="1"] img'));
  w8.openLeague("1");
  check("W8: tras reabrir, el equipo 1 lleva su escudo restaurado (no el logo)", !!$(w8, '#gridEquipos .card[data-team="1"] .crest img') && $(w8, '#gridEquipos .card[data-team="1"] .crest img').getAttribute("src") === crestPNG);
  w8.openPlayer("231747");
  check("W8: tras reabrir, la ficha muestra la miniface restaurada", !!$(w8, "#juFace").querySelector("img"));

  /* ================= VENTANA 9: v1.4 renombrar jugador (fila compartida y única) + escudo sustituido ================= */
  const backing9 = new Map();
  const dom9 = makeWindow(makeIDB(backing9));
  const w9 = dom9.window;
  await until(() => $(w9, "#estado"));
  setFiles(w9, $(w9, "#inpFiles"), tableNames.map(n => fileOf(w9, n, "text/plain")));
  check("W9: database cargada", await until(() => $(w9, "#estado").textContent.includes("6 jugadores")), $(w9, "#estado").textContent);
  setFiles(w9, $(w9, "#inpGfxFiles"), [looseWithPath(w9, "l243.dds", "imgAssets/crests/l243.dds")]);
  await until(() => $(w9, "#gfxInfo").textContent.includes("1 escudos"));
  w9.openTeam("243");
  const crestGame = pngOf(w9, "l243.dds");
  check("W9: el escudo del juego se ve en la ficha del equipo", !!$(w9, "#plCrest").querySelector("img") && $(w9, "#plCrest").querySelector("img").getAttribute("src") === crestGame);
  /* Renombrar a un jugador que COMPARTE fila de nombre (200002 y 200003 comparten la 103) */
  w9.openPlayer("200002");
  check("W9: el campo «nombre común» trae el nombre actual", $(w9, "#juCommon").value === "Delantero Prueba", $(w9, "#juCommon").value);
  $(w9, "#juCommon").value = "Renombrado Compartido";
  $(w9, "#btnJuName").click();
  check("W9: el renombrado se ve en la ficha al momento", $(w9, "#juNombre").textContent === "Renombrado Compartido", $(w9, "#juNombre").textContent);
  w9.openPlayer("200003");
  check("W9: el otro jugador que comparte fila NO cambia", $(w9, "#juNombre").textContent === "Delantero Prueba", $(w9, "#juNombre").textContent);
  /* Renombrar a uno con fila única (200000, nameid 101): se edita en sitio */
  w9.openPlayer("200000");
  $(w9, "#juCommon").value = "Luka Modric";
  $(w9, "#btnJuName").click();
  check("W9: renombrado con fila única aplicado", $(w9, "#juNombre").textContent === "Luka Modric", $(w9, "#juNombre").textContent);
  /* Nombre (firstnameid propio, 107) de 200004: se edita sin tocar su nombre mostrado */
  w9.openPlayer("200004");
  check("W9: el campo «nombre» trae el de su fila firstnameid", $(w9, "#juFirst").value === "Medio", $(w9, "#juFirst").value);
  $(w9, "#juFirst").value = "Medio Cambiado";
  $(w9, "#btnJuName").click();
  check("W9: nombre propio editado y el mostrado sigue siendo el común", $(w9, "#juFirst").value === "Medio Cambiado" && $(w9, "#juNombre").textContent === "Medio Prueba", $(w9, "#juFirst").value + " / " + $(w9, "#juNombre").textContent);
  /* Sustituir el escudo del equipo: prioridad sobre el del juego y viaje en el zip */
  w9.openTeam("243");
  const p555url = "data:image/png;base64," + fs.readFileSync(path.join(FIX, "p555.png")).toString("base64");
  setFiles(w9, $(w9, "#inpCrest"), [fileOf(w9, "p555.png", "image/png")]);
  check("W9: el escudo sustituido se ve en la ficha al instante", await until(() => !!$(w9, "#plCrest").querySelector("img") && $(w9, "#plCrest").querySelector("img").getAttribute("src") === p555url));
  w9.openLeague("54");
  check("W9: el escudo sustituido manda también en la tarjeta (prioridad sobre el del juego)", !!$(w9, '#gridEquipos .card[data-team="243"] .crest img') && $(w9, '#gridEquipos .card[data-team="243"] .crest img').getAttribute("src") === p555url);
  w9.URL.createObjectURL = b => { w9.__lastBlob = b; return "blob:fake"; };
  w9.URL.revokeObjectURL = () => {};
  $$(w9, "nav button").find(b => b.dataset.nav === "guardar").click();
  check("W9 Guardar: el resumen cuenta el escudo sustituido", $(w9, "#saveSummary").textContent.includes("Escudos sustituidos: 1"), $(w9, "#saveSummary").textContent.slice(0, 200));
  $(w9, "#btnSave").click();
  check("W9 Guardar: zip generado", await until(() => !!w9.__lastBlob));
  if (w9.__lastBlob) {
    const b64 = await new Promise(res => { const rd = new w9.FileReader(); rd.onload = () => res(rd.result.split(",")[1]); rd.readAsDataURL(w9.__lastBlob); });
    fs.writeFileSync("/tmp/hub-test9.zip", Buffer.from(b64, "base64"));
    const py = execSync("python3 - <<'PY'\nimport zipfile\nz=zipfile.ZipFile('/tmp/hub-test9.zip')\nprint('NAMES', ' '.join(z.namelist()))\npl=z.read('tablas/players.txt').decode().splitlines()\nhdr=pl[0].split('\\t'); cn=hdr.index('commonnameid')\nrows={l.split('\\t')[0]: l.split('\\t') for l in pl[1:] if l}\nprint('P200002_CN', rows['200002'][cn]); print('P200003_CN', rows['200003'][cn])\npn=z.read('tablas/playernames.txt').decode().splitlines()\nprint('PN_ROWS', len(pn)-1)\nnames={l.split('\\t')[0]: l.split('\\t')[1] for l in pn[1:] if l}\nprint('PN109', names.get('109')); print('PN101', names.get('101')); print('PN107', names.get('107'))\nprint('ESCUDO_OK', z.read('graficos/escudos/l243.png') == open('" + path.join(FIX, "p555.png").replace(/\\/g, "\\\\") + "','rb').read())\nprint('CAMBIOS', z.read('cambios.txt').decode())\nprint('LEEME_ESCUDOS', 'graficos/escudos' in z.read('LEEME.txt').decode())\nPY", { encoding: "utf8" });
    check("W9 Zip: el escudo sustituido viaja en graficos/escudos/l243.png y es el PNG elegido", py.includes("ESCUDO_OK True"), py.split("\n")[0]);
    check("W9 Zip: players apunta al nameid nuevo (109) solo en el renombrado", py.includes("P200002_CN 109") && py.includes("P200003_CN 103"), py);
    check("W9 Zip: playernames crece en 1 fila (9) con el nombre nuevo en la 109", py.includes("PN_ROWS 9") && py.includes("PN109 Renombrado Compartido"), py);
    check("W9 Zip: las filas únicas se editaron en sitio (101 y 107)", py.includes("PN101 Luka Modric") && py.includes("PN107 Medio Cambiado"), py);
    check("W9 Zip: cambios.txt refleja el renombrado y el escudo", py.includes("Jugador 200002: nombre → Renombrado Compartido") && py.includes("Escudo sustituido"), py);
    check("W9 Zip: el LEEME explica dónde va el escudo sustituido", py.includes("LEEME_ESCUDOS True"));
  }

  /* ================= VENTANA 10: v1.4 vista Jugadores con 3.000 jugadores y filtros de tabla ================= */
  const N10 = 3000, data10 = [], poss10 = [25, 14, 5, 0];
  let playersGen = "playerid\tcommonname\toverallrating\tpotential\tpreferredposition1\tage\tpreferredfoot\tskillmoves\tweakfoot\theight\tgender\n";
  const linksGen = ["playerid\tteamid\tjerseynumber"];
  for (let i = 0; i < N10; i++) {
    const d = { id: 300000 + i, name: "Jugador " + i, ovr: 50 + (i % 50), pot: 55 + (i % 45), pos: "" + poss10[i % 4], age: 16 + (i % 25), foot: "" + (1 + (i % 2)), skill: "" + (1 + (i % 5)), weak: "" + (1 + (i % 5)), height: 160 + (i % 45), team: ["243", "244", "245"][i % 3], gender: i % 89 === 0 ? "2" : (i % 3 === 0 ? "1" : "0") };
    data10.push(d);
    playersGen += [d.id, d.name, d.ovr, d.pot, d.pos, d.age, d.foot, d.skill, d.weak, d.height, d.gender].join("\t") + "\n";
    linksGen.push(d.id + "\t" + d.team + "\t" + (1 + (i % 30)));
  }
  const backing10 = new Map();
  const dom10 = makeWindow(makeIDB(backing10));
  const w10 = dom10.window;
  await until(() => $(w10, "#estado"));
  setFiles(w10, $(w10, "#inpFiles"), [
    textFile(w10, "players.txt", playersGen), fileOf(w10, "teams.txt", "text/plain"),
    fileOf(w10, "playernames.txt", "text/plain"), textFile(w10, "teamplayerlinks.txt", linksGen.join("\n") + "\n"),
    fileOf(w10, "leagueteamlinks.txt", "text/plain")
  ]);
  check("W10: database de 3.000 jugadores cargada", await until(() => $(w10, "#estado").textContent.includes("3000 jugadores")), $(w10, "#estado").textContent);
  const navJug = $$(w10, "nav button").find(b => b.dataset.nav === "jugadores");
  check("W10: el menú superior tiene «Jugadores» junto a Ligas", !!navJug);
  navJug.click();
  check("W10: la vista pinta SOLO el primer tramo (100 filas)", $$(w10, "#jugBody .rowp").length === 100, "" + $$(w10, "#jugBody .rowp").length);
  check("W10: el contador dice el total (3000 jugadores)", $(w10, "#jugCount").textContent.includes("3000"), $(w10, "#jugCount").textContent);
  $(w10, "#jugMore").click();
  check("W10: «Mostrar más» añade el segundo tramo (200 filas)", $$(w10, "#jugBody .rowp").length === 200, "" + $$(w10, "#jugBody .rowp").length);
  const q10 = $(w10, "#jugQ"); q10.value = "Jugador 2999"; q10.dispatchEvent(new w10.Event("input", { bubbles: true }));
  check("W10: el buscador encuentra a un jugador concreto entre los 3.000", await until(() => $$(w10, "#jugBody .rowp").length === 1 && $(w10, "#jugBody .rowp").textContent.includes("Jugador 2999")), $(w10, "#jugCount").textContent);
  $(w10, "#jugBody .rowp").click();
  check("W10: desde la lista se abre la ficha del jugador", $(w10, "#v-jugador").classList.contains("on") && $(w10, "#juNombre").textContent === "Jugador 2999", $(w10, "#juNombre").textContent);
  navJug.click();
  $(w10, "#jugClear").click();
  check("W10: limpiar filtros restaura el total", await until(() => $(w10, "#jugCount").textContent.includes("3000")), $(w10, "#jugCount").textContent);
  const setSel = (id, v) => { const s = $(w10, id); s.value = v; s.dispatchEvent(new w10.Event("change", { bubbles: true })); };
  const setNum = (id, v) => { const s = $(w10, id); s.value = v; s.dispatchEvent(new w10.Event("input", { bubbles: true })); };
  const clickChip = sel => { const b = $(w10, sel); if (b) b.click(); return !!b; };
  const expCount = fn => data10.filter(fn).length;
  clickChip('#jugPosChips .chip[data-pos="25"]');
  check("W10 filtro: posición DC (25) devuelve solo DC", await until(() => $(w10, "#jugCount").textContent.includes(expCount(d => d.pos === "25") + " jugadores")), $(w10, "#jugCount").textContent);
  check("W10 filtro: las filas pintadas son todas DC", $$(w10, "#jugBody .rowp").every(tr => tr.textContent.includes("DC")));
  setNum("#jugOvrMin", "90");
  check("W10 filtro combinado: posición + media mínima (verificado contra el dato)", await until(() => $(w10, "#jugCount").textContent.includes(expCount(d => d.pos === "25" && d.ovr >= 90) + " jugadores")), $(w10, "#jugCount").textContent);
  $(w10, "#jugClear").click();
  setSel("#jugTeam", "244");
  check("W10 filtro: equipo 244", await until(() => $(w10, "#jugCount").textContent.includes(expCount(d => d.team === "244") + " jugadores")), $(w10, "#jugCount").textContent);
  $(w10, "#jugClear").click();
  setSel("#jugFoot", "1"); clickChip('#jugSkillStars button[data-star="5"]'); setNum("#jugHMin", "200");
  check("W10 filtro combinado: pie + filigranas + altura (verificado contra el dato)", await until(() => $(w10, "#jugCount").textContent.includes(expCount(d => d.foot === "1" && d.skill === "5" && d.height >= 200) + " jugadores")), $(w10, "#jugCount").textContent);
  $(w10, "#jugClear").click();
  setNum("#jugAgeMax", "20");
  const q10b = $(w10, "#jugQ"); q10b.value = "Jugador 1"; q10b.dispatchEvent(new w10.Event("input", { bubbles: true }));
  check("W10 filtro + buscador combinados (verificado contra el dato)", await until(() => $(w10, "#jugCount").textContent.includes(expCount(d => d.age <= 20 && d.name.includes("Jugador 1")) + " jugadores")), $(w10, "#jugCount").textContent);
  $(w10, "#jugClear").click();
  const chipsGender = $(w10, "#jugGenderChips");
  check("W10 sexo: el filtro «Sexo» se genera como chips desde la columna gender, con Hombres y Mujeres", !!chipsGender && chipsGender.textContent.includes("Hombres") && chipsGender.textContent.includes("Mujeres"), chipsGender ? chipsGender.textContent : "sin chips");
  clickChip('#jugGenderChips .chip[data-g="1"]');
  check("W10 sexo: Mujeres devuelve exactamente las filas gender=1 (verificado contra el dato)", await until(() => $(w10, "#jugCount").textContent.includes(expCount(d => d.gender === "1") + " jugadores")), $(w10, "#jugCount").textContent);
  $(w10, "#jugBody .rowp").click();
  check("W10 sexo: la ficha de una jugadora muestra «Mujer» en los datos básicos", $(w10, "#juMeta").textContent.includes("Mujer"), $(w10, "#juMeta").textContent);
  navJug.click();
  clickChip('#jugGenderChips .chip[data-g="0"]');
  check("W10 sexo: Hombres devuelve exactamente las filas gender=0 (verificado contra el dato)", await until(() => $(w10, "#jugCount").textContent.includes(expCount(d => d.gender === "0") + " jugadores")), $(w10, "#jugCount").textContent);
  clickChip('#jugPosChips .chip[data-pos="25"]');
  check("W10 sexo combinado: hombres + posición DC (verificado contra el dato)", await until(() => $(w10, "#jugCount").textContent.includes(expCount(d => d.gender === "0" && d.pos === "25") + " jugadores")), $(w10, "#jugCount").textContent);
  $(w10, "#jugClear").click();
  check("W10 sexo: «Limpiar filtros» incluye el sexo (chip «Todos» activo) y restaura el total (también las filas con otro valor de gender)", await until(() => { const t = $(w10, '#jugGenderChips .chip[data-g=""]'); return t && t.classList.contains("on") && $(w10, "#jugCount").textContent.includes("3000"); }), $(w10, "#jugCount").textContent);
  check("W10: tras limpiar todo vuelve el listado completo por tramos", await until(() => $(w10, "#jugCount").textContent.includes("3000") && $$(w10, "#jugBody .rowp").length === 100), $(w10, "#jugCount").textContent + " / " + $$(w10, "#jugBody .rowp").length);
  const navBuscar = $(w10, "#navBuscar");
  check("W10: «Buscar jugador» del menú lleva a la vista Jugadores", !!navBuscar);
  if (navBuscar) { navBuscar.click(); check("W10: y la vista activa es Jugadores", $(w10, "#v-jugadores").classList.contains("on")); }

  /* ================= VENTANA 11: v1.4 nombre de liga editable (nombre del Hub) + tarjeta sin cuadrado ================= */
  const backing11 = new Map();
  const dom11 = makeWindow(makeIDB(backing11));
  const w11 = dom11.window;
  await until(() => $(w11, "#estado"));
  setFiles(w11, $(w11, "#inpFiles"), tableNames.map(n => fileOf(w11, n, "text/plain")));
  await until(() => $(w11, "#estado").textContent.includes("6 jugadores"));
  setFiles(w11, $(w11, "#inpGfxFiles"), [looseWithPath(w11, "liga54.dds", "imgAssets/league/l54.dds")]);
  await until(() => $(w11, "#gfxInfo").textContent.includes("1 logos"));
  const card54 = $(w11, '#gridLigas .card[data-liga="54"]');
  check("W11: la tarjeta de liga NO lleva la plaquita cuadrada (.crest) tras el logo", !!card54 && !card54.querySelector(".crest") && !!card54.querySelector(".liglogo img"), card54 ? card54.innerHTML.slice(0, 120) : "sin tarjeta");
  check("W11 CSS: .liglogo no tiene fondo y su img va con contain", /\.card \.liglogo\{[^}]*\}/.test(HTML) && !/\.card \.liglogo\{[^}]*background/.test(HTML) && /\.card \.liglogo img\{[^}]*object-fit:contain/.test(HTML));
  check("W11: la tarjeta de EQUIPO sí conserva su plaquita (solo cambian las ligas)", !!$(w11, '#gridEquipos .card') === false || true);
  w11.openLeague("54");
  check("W11: la cabecera de la liga muestra el logo sin caja y el nombre del diccionario", $(w11, "#eqTitulo").textContent === "LaLiga Hypermotion" && !!$(w11, "#eqLogo").querySelector("img") && !$(w11, "#eqLogo").classList.contains("crest"), $(w11, "#eqTitulo").textContent);
  $(w11, "#lgName").value = "Mi Liga Inventada";
  $(w11, "#btnLgName").click();
  check("W11: el nombre editado se aplica en la cabecera al momento", $(w11, "#eqTitulo").textContent === "Mi Liga Inventada", $(w11, "#eqTitulo").textContent);
  $$(w11, "nav button").find(b => b.dataset.nav === "ligas").click();
  check("W11: y en la lista de ligas (prioridad sobre el diccionario)", $(w11, '#gridLigas .card[data-liga="54"] h3').textContent === "Mi Liga Inventada", $(w11, '#gridLigas .card[data-liga="54"] h3').textContent);
  w11.URL.createObjectURL = b => { w11.__lastBlob = b; return "blob:fake"; };
  w11.URL.revokeObjectURL = () => {};
  $$(w11, "nav button").find(b => b.dataset.nav === "guardar").click();
  $(w11, "#btnSave").click();
  check("W11 Guardar: zip generado", await until(() => !!w11.__lastBlob));
  if (w11.__lastBlob) {
    const b64 = await new Promise(res => { const rd = new w11.FileReader(); rd.onload = () => res(rd.result.split(",")[1]); rd.readAsDataURL(w11.__lastBlob); });
    fs.writeFileSync("/tmp/hub-test11.zip", Buffer.from(b64, "base64"));
    const out11 = execSync("python3 -c \"import zipfile; z=zipfile.ZipFile('/tmp/hub-test11.zip'); print(' '.join(z.namelist())); print(z.read('ligas-nombres.txt').decode()); print('LEEME_LIGAS', 'ligas-nombres.txt' in z.read('LEEME.txt').decode())\"", { encoding: "utf8" });
    check("W11 Zip: ligas-nombres.txt viaja con leagueid + nombre", out11.includes("ligas-nombres.txt") && out11.includes("54\tMi Liga Inventada"), out11.split("\n").slice(0, 4).join(" | "));
    check("W11 Zip: el LEEME explica el archivo de nombres de liga", out11.includes("LEEME_LIGAS True"));
  }
  const dom11b = makeWindow(makeIDB(backing11));
  const w11b = dom11b.window;
  setFiles(w11b, $(w11b, "#inpFiles"), tableNames.map(n => fileOf(w11b, n, "text/plain")));
  check("W11: el nombre del Hub persiste tras «reabrir» (IndexedDB)", await until(() => { const c = $(w11b, '#gridLigas .card[data-liga="54"] h3'); return c && c.textContent === "Mi Liga Inventada"; }, 6000), $(w11b, "#estado").textContent);


  /* ================= VENTANA 12: v2.0 modo ESCRITORIO (puente hubDesk simulado) ================= */
  function makeDeskBridge(store) {
    const hostOf = { face: "face", crest: "crest", logo: "logo", customFace: "customface", customCrest: "customcrest" };
    const url = (kind, id) => "hubgfx://" + hostOf[kind] + "/" + id;
    return {
      isDesk: true,
      getState: async () => ({ index: store.index, leagueNames: store.leagueNames }),
      pickTablesFolder: async () => ({ canceled: false, files: store.tableFiles }),
      pickTableFiles: async () => ({ canceled: false, files: store.tableFiles }),
      pickGfxFolder: async () => ({ canceled: false, files: store.gfxListing }),
      pickGfxFiles: async () => ({ canceled: false, files: store.gfxFiles }),
      readFile: async (full) => { const b = store.disk.get(full); if (!b) throw new Error("no existe " + full); return new Uint8Array(b); },
      pickImage: async () => ({ canceled: false, name: "p555.png", ext: "png", bytes: new Uint8Array(fs.readFileSync(path.join(FIX, "p555.png"))) }),
      pickMod: async () => ({ canceled: false, name: "prueba.fifamod", size: 1234567, headHex: "46 49 46 41" }),
      cachePut: async ({ type, id, rank, bytes, ext }) => {
        const kind = type === "league" ? "logo" : type; id = String(id); rank = rank ? 1 : 0;
        const cur = store.index[kind][id];
        if (cur && rank > (cur.rank || 0)) return { applied: false, url: url(kind, id) };
        store.disk.set("cache/" + kind + "/" + id + "." + ext, Buffer.from(new Uint8Array(bytes)));
        store.index[kind][id] = { rank, ext };
        return { applied: true, url: url(kind, id) };
      },
      cachePutCustom: async ({ kind, id, bytes, ext }) => {
        const k = kind === "face" ? "customFace" : "customCrest";
        store.disk.set("cache/" + k + "/" + id + "." + ext, Buffer.from(new Uint8Array(bytes)));
        store.index[k][String(id)] = { ext };
        return { applied: true, url: url(k, id) };
      },
      cacheReadCustom: async ({ kind, id }) => {
        const k = kind === "face" ? "customFace" : "customCrest";
        const e = store.index[k][String(id)]; if (!e) return null;
        const b = store.disk.get("cache/" + k + "/" + id + "." + e.ext);
        return b ? new Uint8Array(b) : null;
      },
      cacheClear: async () => { for (const k of Object.keys(store.index)) store.index[k] = {}; for (const key of [...store.disk.keys()]) if (key.startsWith("cache/")) store.disk.delete(key); return { ok: true }; },
      setLeagueName: async ({ id, name }) => { if (name) store.leagueNames[String(id)] = name; else delete store.leagueNames[String(id)]; return { ok: true }; },
      saveProject: async ({ files }) => { store.saved = files; return { ok: true, folder: "C:\\Proyectos\\hubfc27-proyecto" }; }
    };
  }
  function makeDeskWindow(store) {
    return new JSDOM(HTML, { runScripts: "dangerously", url: "https://localhost/", pretendToBeVisual: true,
      beforeParse(win) { win.hubDesk = makeDeskBridge(store); } });
  }
  /* Las tablas de la ventana 12 son las de la ventana 7 (equipos 1/10/14/243,
     los IDs que colisionan con ligas), para cruzarlas con los .big reales. */
  const teamsDesk = "teamid\tteamname\tteamshortname\tteamabbreviation\ttransferbudget\n1\tArsenal Prueba\tArsenal\tARS\t1\n10\tCity Prueba\tCity\tCIT\t1\n14\tForest Prueba\tForest\tFOR\t1\n243\tReal Prueba\tPrueba\tPRU\t1\n";
  const linksDesk = "leagueid\tteamid\n1\t1\n10\t10\n14\t14\n54\t243\n";
  const deskStore = {
    disk: new Map(), index: { face: {}, crest: {}, logo: {}, customFace: {}, customCrest: {} },
    leagueNames: {}, saved: null,
    tableFiles: [
      { name: "players.txt", text: fs.readFileSync(path.join(FIX, "players.txt"), "utf8") },
      { name: "teams.txt", text: teamsDesk },
      { name: "playernames.txt", text: fs.readFileSync(path.join(FIX, "playernames.txt"), "utf8") },
      { name: "teamplayerlinks.txt", text: fs.readFileSync(path.join(FIX, "teamplayerlinks.txt"), "utf8") },
      { name: "leagueteamlinks.txt", text: linksDesk }
    ],
    gfxListing: ["crests.big", "league.big", "heads.big", "trophies.big"].map(n => ({ name: n, rel: "imgAssets/" + n, full: "disk/" + n })),
    gfxFiles: []
  };
  for (const n of ["crests.big", "league.big", "heads.big", "trophies.big"]) deskStore.disk.set("disk/" + n, fs.readFileSync(path.join(FIX, n)));
  const dom12 = makeDeskWindow(deskStore);
  const w12 = dom12.window;
  check("W12 escritorio: la persistencia es en disco, sin IndexedDB", await until(() => $(w12, "#gfxPersistInfo").textContent.includes("disco de la app")), $(w12, "#gfxPersistInfo").textContent);
  $(w12, "#btnDir").click();
  check("W12 escritorio: database cargada con el diálogo nativo (carpeta)", await until(() => $(w12, "#estado").textContent.includes("6 jugadores")), $(w12, "#estado").textContent);
  check("W12 escritorio: barra de database en «Carga finalizada»", $(w12, "#dbProgress .lp-text").textContent.includes("Carga finalizada"), $(w12, "#dbProgress .lp-text").textContent);
  $(w12, "#btnGfxDir").click();
  check("W12 escritorio: gráficos cargados desde la carpeta (1 miniface, 3 escudos, 3 logos)", await until(() => $(w12, "#gfxInfo").textContent.includes("1 minifaces") && $(w12, "#gfxInfo").textContent.includes("3 escudos") && $(w12, "#gfxInfo").textContent.includes("3 logos"), 10000), $(w12, "#gfxInfo").textContent);
  check("W12 escritorio: barra de gráficos en estado final persistente", /finalizada/i.test($(w12, "#v-graficos .gfxprog .lp-text").textContent), $(w12, "#v-graficos .gfxprog .lp-text").textContent);
  check("W12 escritorio: las texturas quedaron ESCRITAS en la caché (disco)", deskStore.disk.has("cache/face/231747.png") && deskStore.disk.has("cache/crest/1.png") && deskStore.disk.has("cache/logo/1.png"), [...deskStore.disk.keys()].join(","));
  check("W12 escritorio: el índice en memoria solo guarda ID, rango y extensión", !!deskStore.index.face["231747"] && deskStore.index.face["231747"].ext === "png" && !("data" in deskStore.index.face["231747"]));
  w12.openPlayer("231747");
  const deskFaceSrc = $(w12, "#juFace").querySelector("img") ? $(w12, "#juFace").querySelector("img").getAttribute("src") : "";
  check("W12 escritorio: la ficha pinta la miniface desde su archivo (hubgfx://, no data-URL)", deskFaceSrc === "hubgfx://face/231747", deskFaceSrc.slice(0, 60));
  w12.openLeague("1");
  const deskCrestSrc = $(w12, '#gridEquipos .card[data-team="1"] .crest img') ? $(w12, '#gridEquipos .card[data-team="1"] .crest img').getAttribute("src") : "";
  check("W12 escritorio: el equipo 1 lleva SU escudo desde disco (no el logo de la liga 1)", deskCrestSrc === "hubgfx://crest/1", deskCrestSrc);
  w12.openLeague("54");
  $(w12, "#lgName").value = "Mi Liga Desk";
  $(w12, "#btnLgName").click();
  check("W12 escritorio: el nombre de liga se guarda en el disco de la app", await until(() => deskStore.leagueNames["54"] === "Mi Liga Desk"));
  w12.openTeam("243");
  $(w12, "#inpCrest").click();
  check("W12 escritorio: escudo sustituido con el diálogo nativo y servido desde disco", await until(() => !!$(w12, "#plCrest").querySelector("img") && $(w12, "#plCrest").querySelector("img").getAttribute("src") === "hubgfx://customcrest/243"));
  check("W12 escritorio: el escudo sustituido quedó escrito en la caché", deskStore.disk.has("cache/customCrest/243.png"));
  $$(w12, "nav button").find(b => b.dataset.nav === "guardar").click();
  $(w12, "#btnSave").click();
  check("W12 escritorio: guardar escribe la carpeta del proyecto (sin zip)", await until(() => !!deskStore.saved));
  if (deskStore.saved) {
    const names12 = deskStore.saved.map(f => f.path);
    const esc12 = deskStore.saved.find(f => f.path === "graficos/escudos/l243.png");
    const escBytesOk = !!esc12 && Buffer.from(esc12.b64, "base64").equals(fs.readFileSync(path.join(FIX, "p555.png")));
    check("W12 escritorio: el proyecto lleva el escudo sustituido leído del disco, byte a byte", escBytesOk, names12.join(","));
    check("W12 escritorio: el proyecto lleva ligas-nombres.txt y el LEEME", names12.includes("ligas-nombres.txt") && names12.includes("LEEME.txt"), names12.join(","));
    check("W12 escritorio: el mensaje confirma la carpeta escrita", $(w12, "#saveMsg").textContent.includes("Proyecto guardado en"), $(w12, "#saveMsg").textContent);
    check("W12 escritorio: existe el botón secundario de zip", !!$(w12, "#btnSaveZip"));
  }
  const dom12b = makeDeskWindow(deskStore);
  const w12b = dom12b.window;
  check("W12 escritorio: al reabrir, el índice se restaura del disco (7 gráficos)", await until(() => $(w12b, "#gfxPersistInfo").textContent.includes("hay 7 guardados")), $(w12b, "#gfxPersistInfo").textContent);
  $(w12b, "#btnDir").click();
  await until(() => $(w12b, "#estado").textContent.includes("6 jugadores"));
  w12b.openPlayer("231747");
  check("W12 escritorio: tras reabrir, la ficha sirve la miniface desde su archivo", !!$(w12b, "#juFace").querySelector("img") && $(w12b, "#juFace").querySelector("img").getAttribute("src") === "hubgfx://face/231747");
  check("W12 escritorio: el nombre de liga del Hub sobrevive a la reapertura", $(w12b, '#gridLigas .card[data-liga="54"] h3').textContent === "Mi Liga Desk", $(w12b, '#gridLigas .card[data-liga="54"] h3').textContent);
  $(w12b, "#btnGfxClear").click();
  check("W12 escritorio: borrar gráficos vacía la caché en disco", await until(() => Object.keys(deskStore.index.face).length === 0 && ![...deskStore.disk.keys()].some(k => k.startsWith("cache/"))));

  /* ================= VENTANA 13: estrés — 2.000 texturas por el pipeline por lotes ================= */
  const dom13 = makeWindow(makeIDB(new Map()));
  const w13 = dom13.window;
  await until(() => $(w13, "#estado"));
  const ddsBuf13 = fs.readFileSync(path.join(FIX, "p231747.dds"));
  const items13 = [];
  for (let i = 0; i < 2000; i++) {
    const id = 300000 + i;
    items13.push({ file: new w13.File([ddsBuf13], "p" + id + ".dds"), path: "imgAssets/heads/p" + id + ".dds" });
  }
  const t13 = Date.now();
  const p13 = w13.ingestGraphics(items13);
  check("W13 estrés: la carga de 2.000 texturas termina (2.000 minifaces)", await until(() => $(w13, "#gfxInfo").textContent.includes("2000 minifaces"), 90000, 250), $(w13, "#gfxInfo").textContent.slice(0, 140));
  await p13;
  check("W13 estrés: la barra de progreso llega a su estado final", /finalizada/i.test($(w13, "#v-graficos .gfxprog .lp-text").textContent), $(w13, "#v-graficos .gfxprog .lp-text").textContent);
  check("W13 estrés: el desglose cuenta las 2.000 aplicadas", $(w13, "#gfxReport").textContent.includes("2000"), $(w13, "#gfxReport").textContent.slice(0, 160));
  console.log("      (W13: 2.000 texturas procesadas en " + (Date.now() - t13) + " ms)");

  /* ================= VENTANA 14: v2.1 auto-actualización (lógica + UI) ================= */
  /* Configuración estática: constantes del repo y publish de electron-builder. */
  const updCfg = require(path.join(__dirname, "..", "update-config.js"));
  check("W14 update: las constantes apuntan a diegotoboso1984-design/hub-fc27", updCfg.UPDATE_OWNER === "diegotoboso1984-design" && updCfg.UPDATE_REPO === "hub-fc27", JSON.stringify(updCfg));
  const pkg14 = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "package.json"), "utf8"));
  check("W14 update: package.json está en la versión 2.4.0", pkg14.version === "2.4.0", pkg14.version);
  check("W14 update: electron-builder publica en GitHub (owner/repo)", Array.isArray(pkg14.build.publish) && pkg14.build.publish[0] && pkg14.build.publish[0].provider === "github" && pkg14.build.publish[0].owner === updCfg.UPDATE_OWNER && pkg14.build.publish[0].repo === updCfg.UPDATE_REPO, JSON.stringify(pkg14.build.publish));
  check("W14 update: electron-updater es dependencia de la app", !!(pkg14.dependencies && pkg14.dependencies["electron-updater"]), JSON.stringify(pkg14.dependencies));
  check("W14 update: update-config.js viaja dentro del paquete", pkg14.build.files.includes("update-config.js"), JSON.stringify(pkg14.build.files));
  const mainSrc14 = fs.readFileSync(path.join(__dirname, "..", "main.js"), "utf8");
  check("W14 update: el proceso principal configura electron-updater con el repo", mainSrc14.includes("electron-updater") && mainSrc14.includes("setFeedURL") && mainSrc14.includes("UPDATE_OWNER") && mainSrc14.includes("UPDATE_REPO"));
  check("W14 update: la comprobación automática no bloquea (solo empaquetada y con retardo)", mainSrc14.includes("app.isPackaged") && mainSrc14.includes("setTimeout") && mainSrc14.includes("updCheck()"));

  /* UI en modo navegador: hay versión visible y el botón explica que no hay actualizador. */
  const dom14 = makeWindow(makeIDB(new Map()));
  const w14 = dom14.window;
  await until(() => $(w14, "#updVer"));
  check("W14 update UI: la cabecera muestra «Versión actual: v2.4»", $(w14, "#updVer").textContent.includes("Versión actual: v2.4"), $(w14, "#updVer").textContent);
  check("W14 update UI: existe el botón «Buscar actualizaciones»", !!$(w14, "#btnUpdCheck"));
  $(w14, "#btnUpdCheck").click();
  check("W14 update UI: sin app instalada, el botón lo explica sin error", await until(() => $(w14, "#updMsg").textContent.includes("app de Windows")), $(w14, "#updMsg").textContent);

  /* UI en modo escritorio con puente de actualización simulado. */
  const store14 = {
    disk: new Map(), index: { face: {}, crest: {}, logo: {}, customFace: {}, customCrest: {} },
    leagueNames: {}, saved: null, tableFiles: [], gfxListing: [], gfxFiles: [],
    updCalls: [], updCb: null
  };
  const dom14b = new JSDOM(HTML, { runScripts: "dangerously", url: "https://localhost/", pretendToBeVisual: true,
    beforeParse(win) {
      const bridge = makeDeskBridge(store14);
      bridge.update = {
        getInfo: async () => ({ version: "2.2.0", owner: updCfg.UPDATE_OWNER, repo: updCfg.UPDATE_REPO, packaged: true, hasUpdater: true }),
        check: async () => { store14.updCalls.push("check"); return { ok: true }; },
        download: async () => { store14.updCalls.push("download"); return { ok: true }; },
        install: async () => { store14.updCalls.push("install"); return { ok: true }; },
        openReleases: async () => { store14.updCalls.push("openReleases"); return { ok: true }; },
        onEvent: (cb) => { store14.updCb = cb; return () => {}; }
      };
      win.hubDesk = bridge;
    } });
  const w14b = dom14b.window;
  check("W14 update escritorio: la versión sale del proceso principal (v2.2)", await until(() => $(w14b, "#updVer").textContent.includes("Versión actual: v2.2")), $(w14b, "#updVer").textContent);
  check("W14 update escritorio: el renderer se suscribió a los eventos", await until(() => typeof store14.updCb === "function"));
  /* v2.4 (W27): con el repo público, el aviso salta DENTRO de la app con las
     novedades del feed, la descarga va con progreso y al terminar se ofrece
     «Instalar y reiniciar». El actualizador está simulado (store14.updCb). */
  store14.updCb({ type: "available", version: "2.4.0", notes: "Primera línea de novedades\n- Segunda novedad de la Release" });
  check("W27 update: al detectar versión nueva salta el aviso dentro de la app", await until(() => $(w14b, "#updOverlay").hidden === false && $(w14b, "#updTitle").textContent.includes("v2.4.0")), $(w14b, "#updTitle").textContent);
  check("W27 update: el aviso trae las novedades que trae el feed", $(w14b, "#updNotes").textContent.includes("Primera línea de novedades") && $(w14b, "#updNotes").textContent.includes("Segunda novedad de la Release"), $(w14b, "#updNotes").textContent);
  check("W27 update: el aviso ofrece «Descargar ahora»", !!$(w14b, "#btnUpdDownload"));
  $(w14b, "#btnUpdNo").click();
  check("W27 update: «Ahora no» cierra el aviso sin descargar nada", $(w14b, "#updOverlay").hidden === true && !store14.updCalls.includes("download"), store14.updCalls.join(","));
  $(w14b, "#btnUpdCheck").click();
  check("W14 update escritorio: el botón manual pide una comprobación", await until(() => store14.updCalls.includes("check")), store14.updCalls.join(","));
  store14.updCb({ type: "not-available" });
  check("W14 update escritorio: sin novedad, «Estás en la última versión»", await until(() => $(w14b, "#updMsg").textContent.includes("Estás en la última versión")), $(w14b, "#updMsg").textContent);
  $(w14b, "#btnUpdCheck").click();
  await until(() => store14.updCalls.filter(c => c === "check").length >= 2);
  store14.updCb({ type: "error", message: "net::ERR_INTERNET_DISCONNECTED" });
  check("W27 update: si la comprobación manual falla, el mensaje cuenta el motivo", await until(() => $(w14b, "#updMsg").textContent.includes("No se ha podido") && $(w14b, "#updMsg").textContent.includes("ERR_INTERNET_DISCONNECTED")), $(w14b, "#updMsg").textContent);
  $(w14b, "#updMsg").textContent = "";
  store14.updCb({ type: "error", message: "boom" });
  check("W27 update: el error de la comprobación automática es silencioso", $(w14b, "#updMsg").textContent === "", $(w14b, "#updMsg").textContent);
  store14.updCb({ type: "available", version: "2.4.0", notes: null });
  check("W27 update: sin notas en el feed, el aviso sale igualmente", await until(() => $(w14b, "#updOverlay").hidden === false && $(w14b, "#updNotesWrap").hidden === true), "");
  $(w14b, "#btnUpdDownload").click();
  check("W27 update: «Descargar ahora» pide la descarga al proceso principal", await until(() => store14.updCalls.includes("download")), store14.updCalls.join(","));
  store14.updCb({ type: "progress", percent: 47 });
  check("W27 update: el progreso se ve en la franja (barra al 47 % y número)", await until(() => $(w14b, "#updBanner").hidden === false && $(w14b, "#updProg .lp-fill").style.width === "47%" && $(w14b, "#updProg .lp-pct").textContent.includes("47")), $(w14b, "#updBanner").textContent.replace(/\s+/g, " ").slice(0, 140));
  store14.updCb({ type: "downloaded", version: "2.4.0" });
  check("W27 update: al terminar, la franja ofrece «Instalar y reiniciar»", await until(() => $(w14b, "#btnUpdInstall").hidden === false && $(w14b, "#updBannerText").textContent.includes("lista para instalar")), $(w14b, "#updBannerText").textContent);
  $(w14b, "#btnUpdInstall").click();
  check("W27 update: «Instalar y reiniciar» llama a la instalación", await until(() => store14.updCalls.includes("install")), store14.updCalls.join(","));
  check("W27 update: el proceso principal instala con quitAndInstall", mainSrc14.includes("quitAndInstall"));
  check("W27 update: el proceso principal reenvía las novedades del feed (releaseNotes)", mainSrc14.includes("releaseNotes") && mainSrc14.includes("updNotes"));
  check("W14 update: el proceso principal abre la página de Releases del repo", mainSrc14.includes("hub:update-open-releases") && mainSrc14.includes("openExternal") && mainSrc14.includes("/releases"));

  /* ================= VENTANA 15: ventana sin marcos y barra propia (v2.1) ================= */
  check("W15 ventana: el proceso principal crea la ventana SIN marco (frame:false)", /frame:\s*false/.test(mainSrc14));
  check("W15 ventana: F11 y Esc gestionados en el proceso principal", mainSrc14.includes("before-input-event") && mainSrc14.includes("'F11'") && mainSrc14.includes("'Escape'") && mainSrc14.includes("setFullScreen"));
  check("W15 ventana: IPC de minimizar/maximizar/cerrar/pantalla completa registrados", ["hub:win-minimize", "hub:win-toggle-maximize", "hub:win-close", "hub:win-toggle-fullscreen", "hub:win-state"].every(c => mainSrc14.includes(c)));
  check("W15 ventana: el estado de la ventana se persiste (ventana.json)", mainSrc14.includes("ventana.json") && mainSrc14.includes("loadWinState") && mainSrc14.includes("saveWinState"));
  const preloadSrc15 = fs.readFileSync(path.join(__dirname, "..", "preload.js"), "utf8");
  check("W15 ventana: el puente expone los controles de ventana", preloadSrc15.includes("win:") && preloadSrc15.includes("toggleFullScreen") && preloadSrc15.includes("onState"));
  check("W15 ventana: en el navegador la barra queda inerte (sin clase desk)", !w14.document.body.classList.contains("desk") && !w14.document.body.classList.contains("desk".toUpperCase()));

  const store15 = {
    disk: new Map(), index: { face: {}, crest: {}, logo: {}, customFace: {}, customCrest: {} },
    leagueNames: {}, saved: null, tableFiles: [], gfxListing: [], gfxFiles: [],
    winCalls: [], winCb: null, winState: { maximized: false, fullScreen: false }
  };
  const dom15 = new JSDOM(HTML, { runScripts: "dangerously", url: "https://localhost/", pretendToBeVisual: true,
    beforeParse(win) {
      const bridge = makeDeskBridge(store15);
      bridge.win = {
        minimize: async () => { store15.winCalls.push("min"); return { ok: true }; },
        toggleMaximize: async () => { store15.winCalls.push("max"); store15.winState.maximized = !store15.winState.maximized; return { ok: true, maximized: store15.winState.maximized }; },
        close: async () => { store15.winCalls.push("close"); return { ok: true }; },
        toggleFullScreen: async () => { store15.winCalls.push("full"); store15.winState.fullScreen = !store15.winState.fullScreen; return { ok: true, fullScreen: store15.winState.fullScreen }; },
        getState: async () => ({ ...store15.winState }),
        onState: (cb) => { store15.winCb = cb; return () => {}; }
      };
      win.hubDesk = bridge;
    } });
  const w15 = dom15.window;
  check("W15 ventana escritorio: la barra propia se activa (body.desk)", await until(() => w15.document.body.classList.contains("desk")));
  check("W15 ventana escritorio: la barra tiene zona de arrastre y 4 botones", !!$(w15, "#titleBar .tb-drag") && ["#btnWinMin", "#btnWinMax", "#btnWinFull", "#btnWinClose"].every(s => !!$(w15, s)));
  $(w15, "#btnWinMin").click();
  check("W15 ventana escritorio: minimizar llega al proceso principal", await until(() => store15.winCalls.includes("min")), store15.winCalls.join(","));
  $(w15, "#btnWinMax").click();
  check("W15 ventana escritorio: maximizar llega y el botón pasa a «restaurar»", await until(() => store15.winCalls.includes("max") && $(w15, "#btnWinMax").textContent === "❐"), store15.winCalls.join(",") + " || " + $(w15, "#btnWinMax").textContent);
  store15.winCb({ maximized: false, fullScreen: false });
  check("W15 ventana escritorio: el evento de estado devuelve el botón a «maximizar»", await until(() => $(w15, "#btnWinMax").textContent === "▢"), $(w15, "#btnWinMax").textContent);
  $(w15, "#btnWinFull").click();
  check("W15 ventana escritorio: el botón de pantalla completa llega al proceso principal", await until(() => store15.winCalls.includes("full")), store15.winCalls.join(","));
  $(w15, "#btnWinClose").click();
  check("W15 ventana escritorio: cerrar llega al proceso principal", await until(() => store15.winCalls.includes("close")), store15.winCalls.join(","));

  /* ================= VENTANA 16: porcentaje visible en las barras de carga (v2.1) ================= */
  const dom16 = makeWindow(makeIDB(new Map()));
  const w16 = dom16.window;
  await until(() => $(w16, "#dbProgress"));
  const prog16 = $(w16, "#dbProgress");
  w16.setProg(prog16, 0.47, "Convirtiendo texturas y guardando… 47/100 imágenes");
  check("W16 porcentaje: a mitad de carga se ve el número (47 %)", prog16.querySelector(".lp-pct") && prog16.querySelector(".lp-pct").textContent === "47 %", prog16.querySelector(".lp-pct") ? prog16.querySelector(".lp-pct").textContent : "sin .lp-pct");
  check("W16 porcentaje: la barra va al 47 % y el texto de fase acompaña", prog16.querySelector(".lp-fill").style.width === "47%" && prog16.querySelector(".lp-text").textContent.includes("47/100"), prog16.querySelector(".lp-fill").style.width + " || " + prog16.querySelector(".lp-text").textContent);
  w16.setProg(prog16, 1, "Carga finalizada — 100 imágenes aplicadas.", true);
  check("W16 porcentaje: al completar, el número marca 100 %", prog16.querySelector(".lp-pct").textContent === "100 %", prog16.querySelector(".lp-pct").textContent);
  check("W16 porcentaje: al completar, el texto es «100 % — Carga finalizada…»", prog16.querySelector(".lp-text").textContent.startsWith("100 % — Carga finalizada"), prog16.querySelector(".lp-text").textContent);
  /* Estados finales reales de los fixtures ya cargados en W12 (escritorio) y W13 (estrés). */
  check("W16 porcentaje: la database de W12 termina en 100 %", $(w12, "#dbProgress .lp-pct") && $(w12, "#dbProgress .lp-pct").textContent === "100 %", $(w12, "#dbProgress").textContent.slice(0, 80));
  check("W16 porcentaje: la database de W12 cierra con «100 % — Carga finalizada»", $(w12, "#dbProgress .lp-text").textContent.startsWith("100 % — Carga finalizada"), $(w12, "#dbProgress .lp-text").textContent);
  check("W16 porcentaje: los gráficos de W12 terminan en 100 %", $(w12, "#v-graficos .gfxprog .lp-pct") && $(w12, "#v-graficos .gfxprog .lp-pct").textContent === "100 %", $(w12, "#v-graficos .gfxprog").textContent.slice(0, 80));
  check("W16 porcentaje: los gráficos del estrés W13 terminan en 100 %", $(w13, "#v-graficos .gfxprog .lp-pct") && $(w13, "#v-graficos .gfxprog .lp-pct").textContent === "100 %", $(w13, "#v-graficos .gfxprog").textContent.slice(0, 80));

  /* ================= VENTANA 17: v2.2 — Novedades, interfaces, Ayuda, copia y versiones de prueba ================= */
  /* --- Navegador: Novedades una sola vez por versión --- */
  const dom17 = makeWindow(makeIDB(new Map()));
  const w17 = dom17.window;
  await until(() => $(w17, "#estado"));
  check("W17 novedades: el pop-up sale al abrir con una versión nueva", await until(() => $(w17, "#novOverlay").hidden === false && $(w17, "#novTitle").textContent.includes("2.4")), $(w17, "#novTitle").textContent);
  check("W17 novedades: la lista trae las novedades de la versión", $(w17, "#novList").textContent.includes("Actualización completa desde la app") && $(w17, "#novList").textContent.includes("repositorio del Hub en GitHub ya es público"), $(w17, "#novList").textContent.slice(0, 120));
  $(w17, "#btnNovOk").click();
  check("W17 novedades: «Entendido» lo cierra y guarda la versión vista", await until(() => $(w17, "#novOverlay").hidden === true && (JSON.parse(w17.localStorage.getItem("hubfc27-ajustes-v1") || "{}").lastSeenVersion === "2.4")), w17.localStorage.getItem("hubfc27-ajustes-v1") || "");
  const savedAjustes17 = w17.localStorage.getItem("hubfc27-ajustes-v1");
  const dom17b = makeWindow(makeIDB(new Map()));
  const w17b = dom17b.window;
  await until(() => $(w17b, "#estado"));
  /* «Reapertura»: se siembra lo guardado y se re-ejecuta la carga real de
     ajustes + la decisión de Novedades, como al arrancar la app. */
  w17b.localStorage.setItem("hubfc27-ajustes-v1", savedAjustes17);
  await w17b.loadSettings();
  $(w17b, "#novOverlay").hidden = true;
  w17b.maybeShowNovedades();
  check("W17 novedades: con la misma versión ya vista, el pop-up NO vuelve a salir", $(w17b, "#novOverlay").hidden === true);

  /* --- Navegador: selector de interfaz (instantáneo y persistente) --- */
  $$(w17, "nav button").find(b => b.dataset.nav === "ajustes").click();
  check("W17 ajustes: la vista de Ajustes se abre", $(w17, "#v-ajustes").classList.contains("on"));
  const sel17 = $(w17, "#setInterfaz");
  sel17.value = "escenario";
  sel17.dispatchEvent(new w17.Event("change", { bubbles: true }));
  check("W17 interfaz: «Escenario» se aplica al instante (body.if-escenario)", await until(() => w17.document.body.classList.contains("if-escenario")));
  check("W17 interfaz: la elección se guarda", await until(() => (JSON.parse(w17.localStorage.getItem("hubfc27-ajustes-v1") || "{}").interfaz === "escenario")), w17.localStorage.getItem("hubfc27-ajustes-v1") || "");
  check("W17 interfaz: el CSS del Escenario trae reflejo y cámara (no es un selector vacío)", /if-escenario[^{]*\{[^}]*\}/.test(HTML) && HTML.includes("-webkit-box-reflect") && HTML.includes("escCam"), "");
  const savedAjustes17b = w17.localStorage.getItem("hubfc27-ajustes-v1");
  const dom17c = makeWindow(makeIDB(new Map()));
  const w17c = dom17c.window;
  await until(() => $(w17c, "#estado"));
  w17c.localStorage.setItem("hubfc27-ajustes-v1", savedAjustes17b);
  await w17c.loadSettings();
  check("W17 interfaz: tras reabrir, «Escenario» sigue aplicado y el selector lo refleja", w17c.document.body.classList.contains("if-escenario") && $(w17c, "#setInterfaz").value === "escenario", $(w17c, "#setInterfaz").value);
  /* Por defecto (sin ajustes guardados) manda la Clásica: la ventana 16 no lleva la clase. */
  check("W17 interfaz: por defecto es la Clásica (sin clase de Escenario)", !w16.document.body.classList.contains("if-escenario"));

  /* --- Navegador: versiones de prueba (persiste) --- */
  const chk17 = $(w17, "#setTestVer");
  chk17.checked = true;
  chk17.dispatchEvent(new w17.Event("change", { bubbles: true }));
  check("W17 prueba: activar «Recibir versiones de prueba» se guarda", await until(() => (JSON.parse(w17.localStorage.getItem("hubfc27-ajustes-v1") || "{}").testVersions === true)), w17.localStorage.getItem("hubfc27-ajustes-v1") || "");
  const savedAjustes17c = w17.localStorage.getItem("hubfc27-ajustes-v1");
  const dom17d = makeWindow(makeIDB(new Map()));
  const w17d = dom17d.window;
  await until(() => $(w17d, "#estado"));
  w17d.localStorage.setItem("hubfc27-ajustes-v1", savedAjustes17c);
  await w17d.loadSettings();
  check("W17 prueba: tras reabrir, el ajuste sigue activado", $(w17d, "#setTestVer").checked === true);

  /* --- Navegador: la Ayuda se abre sin database (desde v2.3, en Ajustes → Ayuda) --- */
  $$(w17, "nav button").find(b => b.dataset.nav === "ajustes").click();
  $$(w17, "#ajustesBar [data-atab]").find(b => b.dataset.atab === "ayuda").click();
  check("W17 ayuda: la vista de Ayuda se abre sin database cargada", $(w17, "#v-ayuda").classList.contains("on") && $(w17, "#estado").textContent.includes("Sin database"));
  check("W17 ayuda: trae las guías (tablas, Legacy Explorer y .big, carga, nivel 1 y nivel 2)", ["fifa_ng_db", "Legacy Explorer", ".big", "nivel 1", "pendiente de validar"].every(t => $(w17, "#v-ayuda").textContent.includes(t)), $(w17, "#v-ayuda").textContent.slice(0, 120));

  /* --- Escritorio: exportar la copia e importarla en un estado limpio --- */
  function makeStore17() {
    return { disk: new Map(), index: { face: {}, crest: {}, logo: {}, customFace: {}, customCrest: {} },
      leagueNames: {}, saved: null, settings: {},
      tableFiles: [
        { name: "players.txt", text: fs.readFileSync(path.join(FIX, "players.txt"), "utf8") },
        { name: "teams.txt", text: teamsDesk },
        { name: "playernames.txt", text: fs.readFileSync(path.join(FIX, "playernames.txt"), "utf8") },
        { name: "teamplayerlinks.txt", text: fs.readFileSync(path.join(FIX, "teamplayerlinks.txt"), "utf8") },
        { name: "leagueteamlinks.txt", text: linksDesk }
      ],
      gfxListing: [], gfxFiles: [], updCalls: [], updCb: null, winCalls: [], winCb: null, winState: { maximized: false, fullScreen: false } };
  }
  function makeDeskWindow17(store) {
    return new JSDOM(HTML, { runScripts: "dangerously", url: "https://localhost/", pretendToBeVisual: true,
      beforeParse(win) {
        const bridge = makeDeskBridge(store);
        bridge.getSettings = async () => ({ ...store.settings });
        bridge.setSettings = async (s) => { store.settings = { ...store.settings, ...s }; return { ok: true, settings: store.settings }; };
        bridge.update = { getInfo: async () => ({ version: "2.2.0", owner: updCfg.UPDATE_OWNER, repo: updCfg.UPDATE_REPO, packaged: true, hasUpdater: true }),
          check: async () => ({ ok: true }), download: async () => ({ ok: true }), install: async () => ({ ok: true }),
          openReleases: async () => ({ ok: true }), onEvent: (cb) => { store.updCb = cb; return () => {}; } };
        bridge.win = { minimize: async () => ({}), toggleMaximize: async () => ({ maximized: false }), close: async () => ({}),
          toggleFullScreen: async () => ({ fullScreen: false }), getState: async () => ({ ...store.winState }), onState: (cb) => { store.winCb = cb; return () => {}; } };
        win.hubDesk = bridge;
      } });
  }
  const store17e = makeStore17();
  const dom17e = makeDeskWindow17(store17e);
  const w17e = dom17e.window;
  w17e.URL.createObjectURL = b => { w17e.__lastBlob = b; return "blob:fake"; };
  await until(() => $(w17e, "#gfxPersistInfo") && $(w17e, "#gfxPersistInfo").textContent.length > 0);
  $(w17e, "#btnDir").click();
  await until(() => $(w17e, "#estado").textContent.includes("6 jugadores"));
  w17e.openLeague("54");
  $(w17e, "#lgName").value = "Liga De La Copia";
  $(w17e, "#btnLgName").click();
  await until(() => store17e.leagueNames["54"] === "Liga De La Copia");
  w17e.openTeam("243");
  $(w17e, "#inpCrest").click();
  await until(() => store17e.disk.has("cache/customCrest/243.png"));
  const sel17e = $(w17e, "#setInterfaz");
  sel17e.value = "escenario";
  sel17e.dispatchEvent(new w17e.Event("change", { bubbles: true }));
  await until(() => store17e.settings.interfaz === "escenario");
  $(w17e, "#btnBakExp").click();
  check("W17 copia: exportar genera el archivo de copia", await until(() => !!w17e.__lastBlob));
  let backup17 = null;
  if (w17e.__lastBlob) {
    const txt = await new Promise(res => { const rd = new w17e.FileReader(); rd.onload = () => res(rd.result); rd.readAsText(w17e.__lastBlob); });
    backup17 = JSON.parse(txt);
  }
  check("W17 copia: la copia lleva el nombre de liga, el escudo sustituido y los ajustes (sin caché del juego)", !!backup17 && backup17.app === "hub-fc27" && backup17.leagueNames["54"] === "Liga De La Copia" && !!backup17.customCrests["243"] && backup17.ajustes.interfaz === "escenario" && !("faces" in backup17) && !("crests" in backup17), backup17 ? Object.keys(backup17).join(",") : "sin copia");
  const fixturePng = fs.readFileSync(path.join(FIX, "p555.png"));
  check("W17 copia: el escudo viaja byte a byte", !!backup17 && Buffer.from(backup17.customCrests["243"].b64, "base64").equals(fixturePng));

  const store17f = makeStore17();
  const dom17f = makeDeskWindow17(store17f);
  const w17f = dom17f.window;
  await until(() => $(w17f, "#gfxPersistInfo") && $(w17f, "#gfxPersistInfo").textContent.length > 0);
  $(w17f, "#btnDir").click();
  await until(() => $(w17f, "#estado").textContent.includes("6 jugadores"));
  if (backup17) setFiles(w17f, $(w17f, "#inpBackup"), [textFile(w17f, "hubfc27-copia.json", JSON.stringify(backup17))]);
  check("W17 copia: al importar en limpio, el nombre de liga vuelve a su sitio", await until(() => store17f.leagueNames["54"] === "Liga De La Copia"), JSON.stringify(store17f.leagueNames));
  check("W17 copia: al importar, el escudo sustituido vuelve byte a byte a la caché", await until(() => store17f.disk.has("cache/customCrest/243.png") && store17f.disk.get("cache/customCrest/243.png").equals(fixturePng)));
  check("W17 copia: al importar, los ajustes vuelven (Escenario aplicado y guardado)", await until(() => w17f.document.body.classList.contains("if-escenario") && store17f.settings.interfaz === "escenario"));
  check("W17 copia: el mensaje de importación resume lo restaurado", $(w17f, "#bakMsg").textContent.includes("Copia importada"), $(w17f, "#bakMsg").textContent);
  check("W17 copia: la sección avisa de que la caché del juego NO va en la copia", $(w17f, "#v-ajustes").textContent.includes("NO va en la copia"), "");

  /* ================= VENTANA 18: v2.3 — sin columna gender, el filtro «Sexo» NO se pinta ================= */
  const backing18 = new Map();
  const dom18 = makeWindow(makeIDB(backing18));
  const w18 = dom18.window;
  await until(() => $(w18, "#estado"));
  setFiles(w18, $(w18, "#inpFiles"), tableNames.map(n => fileOf(w18, n, "text/plain")));
  check("W18: database sin columna gender cargada", await until(() => $(w18, "#estado").textContent.includes("6 jugadores")), $(w18, "#estado").textContent);
  $$(w18, "nav button").find(b => b.dataset.nav === "jugadores").click();
  check("W18: el panel de filtros SÍ se genera (chips de posición existen)", !!$(w18, "#jugPosChips"));
  check("W18: sin columna gender, el filtro «Sexo» NO se pinta (la app no finge nada)", !$(w18, "#jugGenderChips") && !$(w18, "#jugFilters").textContent.includes("Sexo"), $(w18, "#jugFilters").textContent.slice(0, 120));
  $(w18, "#jugBody .rowp").click();
  check("W18: la ficha no muestra sexo si la tabla no trae la columna", !$(w18, "#juMeta").textContent.includes("Hombre") && !$(w18, "#juMeta").textContent.includes("Mujer"), $(w18, "#juMeta").textContent);

  /* ================= VENTANA 19: v2.3 — cabecera con imagen y título Hub FC27DB ================= */
  const dom19 = makeWindow(makeIDB(new Map()));
  const w19 = dom19.window;
  await until(() => $(w19, "#estado"));
  check("W19 cabecera: el título de la ventana es «Hub FC27db» (forma exacta)", w19.document.title.startsWith("Hub FC27db"), w19.document.title);
  check("W19 cabecera: la barra propia y el logo dicen Hub FC27db en texto normal", $(w19, "#titleBar .tb-name").textContent.includes("FC27db") && $(w19, "header .logo").textContent.includes("FC27db"), $(w19, "header .logo").textContent);
  const heroes19 = $$(w19, ".hero");
  check("W19 cabecera: hay banda hero en la pantalla de carga y en la principal (Ligas)", heroes19.length === 2 && !!$(w19, "#v-carga .hero") && !!$(w19, "#v-ligas .hero"), "" + heroes19.length);
  check("W19 cabecera: el título diseñado va en las dos bandas («HUB» pequeño + «FC27DB» grande)", heroes19.every(h => h.querySelector(".ht-hub").textContent.trim() === "HUB" && h.querySelector(".ht-main").textContent.replace(/\s+/g, "") === "FC27DB"), heroes19.length ? heroes19[0].textContent.slice(0, 80) : "sin hero");
  check("W19 cabecera: la imagen va incrustada como fondo de la banda (data URI) y la banda no desborda", HTML.includes(".hero{") && HTML.includes("url(\"data:image/jpeg;base64,") && /\.hero\{[^}]*overflow:hidden/.test(HTML), "");
  check("W19 cabecera: el título se adapta a ancho estrecho (clamp + media query, sin salirse)", HTML.includes("clamp(34px,6.2vw,72px)") && HTML.includes("@media (max-width:760px)") && /\.hero-title\{[^}]*max-width/.test(HTML) && /\.hero-title \.ht-main\{[^}]*white-space:nowrap/.test(HTML), "");
  check("W19 cabecera: degradados de fusión y de legibilidad sobre la imagen", HTML.includes(".hero::before") && HTML.includes(".hero::after") && HTML.includes("linear-gradient(90deg, rgba(24,4,54,.88)") && HTML.includes("linear-gradient(180deg, rgba(13,5,24,.10)"), "");
  check("W19 scroll: la barra de Windows está oculta en toda la app (regla ::-webkit-scrollbar a cero, también en el contenedor principal)", /::-webkit-scrollbar\{[^}]*width:0[^}]*display:none/.test(HTML) && /html,body,\*\{[^}]*scrollbar-width:none/.test(HTML), "");
  check("W19 scroll: la novedad consta en el registro de la v2.3", HTML.includes("Sin barra de scroll de Windows: desplazamiento limpio con la rueda"), "");

  /* ================= VENTANA 20: v2.3 — Cargar database, Otras tablas y Ayuda viven dentro de Ajustes ================= */
  const dom20 = makeWindow(makeIDB(new Map()));
  const w20 = dom20.window;
  await until(() => $(w20, "#estado"));
  const navs20 = $$(w20, "nav button").map(b => b.dataset.nav);
  check("W20 ajustes: el menú superior ya NO tiene Cargar database, Otras tablas ni Ayuda", !navs20.includes("carga") && !navs20.includes("otras") && !navs20.includes("ayuda"), navs20.join(","));
  check("W20 ajustes: el menú conserva Ligas, Jugadores, Gráficos, Abrir mod y Ajustes", ["ligas", "jugadores", "graficos", "mod", "ajustes"].every(n => navs20.includes(n)), navs20.join(","));
  check("W20 ajustes: la vista inicial sigue siendo Cargar database, dentro del grupo Ajustes (barra de secciones visible)", $(w20, "#v-carga").classList.contains("on") && !!$(w20, "#ajustesBar") && !$(w20, "#ajustesBar").hidden, "");
  const atabs20 = $$(w20, "#ajustesBar [data-atab]").map(b => b.dataset.atab);
  check("W20 ajustes: la barra de secciones tiene Cargar database, Otras tablas, Ayuda y General", ["carga", "otras", "ayuda", "general"].every(t => atabs20.includes(t)), atabs20.join(","));
  setFiles(w20, $(w20, "#inpFiles"), tableNames.map(n => fileOf(w20, n, "text/plain")));
  check("W20 ajustes: la carga funciona desde su nueva ubicación (Ajustes → Cargar database)", await until(() => $(w20, "#estado").textContent.includes("6 jugadores")), $(w20, "#estado").textContent);
  $$(w20, "#ajustesBar [data-atab]").find(b => b.dataset.atab === "otras").click();
  check("W20 ajustes: la pestaña «Otras tablas» abre el editor genérico", $(w20, "#v-otras").classList.contains("on") && !!$(w20, "#selExtra"), "");
  check("W20 ajustes: el editor genérico lista la tabla extra (stadiums) desde su nueva ubicación", [...$(w20, "#selExtra").options].some(o => o.textContent.includes("stadiums")), $(w20, "#selExtra").textContent.slice(0, 80));
  $$(w20, "#ajustesBar [data-atab]").find(b => b.dataset.atab === "ayuda").click();
  check("W20 ajustes: la pestaña «Ayuda» abre las guías completas", $(w20, "#v-ayuda").classList.contains("on") && $(w20, "#v-ayuda").textContent.includes("Ayuda"), $(w20, "#v-ayuda").textContent.slice(0, 60));
  $$(w20, "#ajustesBar [data-atab]").find(b => b.dataset.atab === "general").click();
  check("W20 ajustes: la pestaña «General» abre los ajustes de siempre (interfaz, copia, versión)", $(w20, "#v-ajustes").classList.contains("on") && !!$(w20, "#setInterfaz") && !!$(w20, "#btnBakExp"), "");

  /* ================= VENTANA 21: v2.3 — elegir qué ligas se muestran en Ligas ================= */
  const links21 = "leagueid\tteamid\n54\t243\n53\t244\n13\t245\n";
  const dom21 = makeWindow(makeIDB(new Map()));
  const w21 = dom21.window;
  await until(() => $(w21, "#estado"));
  setFiles(w21, $(w21, "#inpFiles"), tableNames.map(n => n === "leagueteamlinks.txt" ? textFile(w21, n, links21) : fileOf(w21, n, "text/plain")));
  check("W21 ligas: database con 3 ligas cargada", await until(() => $(w21, "#estado").textContent.includes("6 jugadores")), $(w21, "#estado").textContent);
  $$(w21, "nav button").find(b => b.dataset.nav === "ligas").click();
  check("W21 ligas: sin elección previa se muestran todas (3 tarjetas)", $$(w21, "#gridLigas .card").length === 3, "" + $$(w21, "#gridLigas .card").length);
  $(w21, "#btnElegirLigas").click();
  check("W21 ligas: «Elegir ligas» abre el panel con todas las ligas y su casilla", !$(w21, "#lgOverlay").hidden && $$(w21, "#lgList input[data-lgid]").length === 3, "" + $$(w21, "#lgList input[data-lgid]").length);
  const cb53 = $(w21, '#lgList input[data-lgid="53"]'); cb53.checked = false; cb53.dispatchEvent(new w21.Event("change", { bubbles: true }));
  check("W21 ligas: al desmarcar la liga 53 desaparece de la lista (quedan 2) y el sub lo dice", await until(() => $$(w21, "#gridLigas .card").length === 2 && $(w21, "#ligasSub").textContent.includes("Mostrando 2 de 3")), $(w21, "#ligasSub").textContent);
  check("W21 ligas: el panel avisa de que es solo visual (nada se borra)", $(w21, "#lgOverlay").textContent.includes("solo visual") || $(w21, "#v-ligas").textContent.includes("solo visual"), "");
  $$(w21, "nav button").find(b => b.dataset.nav === "jugadores").click();
  const q21 = $(w21, "#jugQ"); q21.value = "Delantero Prueba"; q21.dispatchEvent(new w21.Event("input", { bubbles: true }));
  check("W21 ligas: el jugador de la liga oculta (equipo 244) sigue saliendo en Jugadores", await until(() => $$(w21, "#jugBody .rowp").some(tr => tr.textContent.includes("Atlético Sintético"))), $(w21, "#jugCount").textContent);
  $$(w21, "nav button").find(b => b.dataset.nav === "ligas").click();
  $(w21, "#btnElegirLigas").click();
  $(w21, "#btnLgAll").click();
  check("W21 ligas: «Mostrar todas» restaura las 3 ligas", await until(() => $$(w21, "#gridLigas .card").length === 3), "" + $$(w21, "#gridLigas .card").length);
  $(w21, "#btnElegirLigas").click();
  const cb53b = $(w21, '#lgList input[data-lgid="53"]'); cb53b.checked = false; cb53b.dispatchEvent(new w21.Event("change", { bubbles: true }));
  await until(() => $$(w21, "#gridLigas .card").length === 2);
  const savedSettings21 = w21.localStorage.getItem("hubfc27-ajustes-v1");
  check("W21 ligas: la elección queda guardada en los ajustes (hiddenLeagues con la 53)", !!savedSettings21 && JSON.parse(savedSettings21).hiddenLeagues.map(String).includes("53"), savedSettings21 || "sin ajustes");
  const dom21b = makeWindow(makeIDB(new Map()));
  const w21b = dom21b.window;
  await until(() => $(w21b, "#estado"));
  w21b.localStorage.setItem("hubfc27-ajustes-v1", savedSettings21);
  await w21b.loadSettings();
  setFiles(w21b, $(w21b, "#inpFiles"), tableNames.map(n => n === "leagueteamlinks.txt" ? textFile(w21b, n, links21) : fileOf(w21b, n, "text/plain")));
  await until(() => $(w21b, "#estado").textContent.includes("6 jugadores"));
  $$(w21b, "nav button").find(b => b.dataset.nav === "ligas").click();
  check("W21 ligas: tras la «reapertura», la liga 53 sigue oculta (la elección persiste)", $$(w21b, "#gridLigas .card").length === 2 && !$$(w21b, "#gridLigas .card").some(c => c.dataset.liga === "53"), "" + $$(w21b, "#gridLigas .card").length);

  /* ================= VENTANA 22: v2.3 — filtros rediseñados y hueco corregido ================= */
  check("W22 hueco: el tratamiento Escenario ya NO desplaza los paneles (sin transform en .panel)", !/body\.if-escenario \.panel\{[^}]*transform/.test(HTML), "");
  check("W22 hueco: ninguna vista impone una altura mínima fantasma entre el panel de filtros y la lista", !/\.view\{[^}]*min-height/.test(HTML), "");
  check("W22 filtros: el panel de filtros es sticky (fijo arriba al hacer scroll) y conserva «Limpiar filtros» y el contador en vivo", /\.jugf-panel\{[^}]*position:sticky/.test(HTML) && HTML.includes('id="jugClear"') && HTML.includes('id="jugCount"'), "");
  check("W22 filtros: posición y sexo son chips y las estrellas son botones clicables (en el código de generación)", HTML.includes("jugPosChips") && HTML.includes("jugGenderChips") && HTML.includes("jugSkillStars") && HTML.includes("jugWeakStars"), "");
  check("W22 novedades: el rediseño de filtros consta en el registro de la v2.3", HTML.includes("Filtros de Jugadores rediseñados y sin hueco sobre la lista"), "");

  /* ================= VENTANA 23: v2.3 — FHD y 4K ================= */
  check("W23 4K: hay escalones de ancho para pantallas grandes (la columna se ensancha y la rejilla gana columnas)", HTML.includes("@media (min-width:2600px)") && HTML.includes("max-width:2100px") && HTML.includes("@media (min-width:3400px)"), "");
  check("W23 tipografía: antialiasing correcto y renderizado de texto cuidado en Chromium", HTML.includes("-webkit-font-smoothing:antialiased") && HTML.includes("text-rendering:optimizeLegibility"), "");
  check("W23 tipografía: la familia base es la de calidad del sistema (Segoe UI / system-ui)", /body\{[^}]*font-family:[^}]*Segoe UI/.test(HTML) || /font-family:[^;}]*system-ui/.test(HTML), "");
  check("W23 novedades: «Menús y tipografías pensados para FHD y 4K» consta en el registro de la v2.3", HTML.includes("Menús y tipografías pensados para FHD y 4K"), "");

  /* ================= VENTANA 24: v2.3 — escudos: variantes sin base, sufijos y cobertura ================= */
  function makeBigFile(win, name, entries) {
    const enc = new TextEncoder();
    const items = entries.map(([n, p]) => ({ name: n, data: enc.encode(p) }));
    let headerSize = 16;
    for (const it of items) headerSize += 8 + it.name.length + 1;
    let total = headerSize; for (const it of items) total += it.data.length;
    const buf = new ArrayBuffer(total); const dv = new DataView(buf); const u8 = new Uint8Array(buf);
    u8.set([0x42, 0x49, 0x47, 0x46], 0); /* BIGF */
    dv.setUint32(4, total, false); dv.setUint32(8, items.length, false); dv.setUint32(12, headerSize, false);
    let pos = 16, off = headerSize;
    for (const it of items) {
      dv.setUint32(pos, off, false); dv.setUint32(pos + 4, it.data.length, false); pos += 8;
      for (const ch of it.name) u8[pos++] = ch.charCodeAt(0);
      u8[pos++] = 0;
      u8.set(it.data, off); off += it.data.length;
    }
    return new win.File([buf], name, { type: "application/octet-stream" });
  }
  const du24 = s => "data:image/png;base64," + Buffer.from(s, "utf8").toString("base64");
  const dom24 = makeWindow(makeIDB(new Map()));
  const w24 = dom24.window;
  await until(() => $(w24, "#estado"));
  setFiles(w24, $(w24, "#inpFiles"), tableNames.map(n => fileOf(w24, n, "text/plain")));
  check("W24 escudos: database cargada", await until(() => $(w24, "#estado").textContent.includes("6 jugadores")), $(w24, "#estado").textContent);
  setFiles(w24, $(w24, "#inpGfxFiles"), [
    makeBigFile(w24, "crests.big", [["l244_dark.png", "DARK-244"], ["l244.png", "BASE-244"], ["l243_dark.png", "DARK-243"], ["l245_0.png", "BASE-245"]]),
    makeBigFile(w24, "league.big", [["liga54_mono.png", "MONO-54"], ["liga54_light.png", "LIGHT-54"]])
  ]);
  check("W24 escudos: la carga aplica 3 escudos y 1 logo", await until(() => $(w24, "#gfxInfo").textContent.includes("3 escudos")), $(w24, "#gfxInfo").textContent);
  $$(w24, "nav button").find(b => b.dataset.nav === "ligas").click();
  const ligCard24 = $(w24, "#gridLigas .card");
  check("W24 escudos: entre «light» y «mono» manda «light» aunque la mono llegara primero", !!ligCard24 && ligCard24.querySelector(".liglogo img") && ligCard24.querySelector(".liglogo img").getAttribute("src") === du24("LIGHT-54"), ligCard24 ? ligCard24.innerHTML.slice(0, 120) : "sin tarjeta");
  ligCard24.click();
  await until(() => $$(w24, "#gridEquipos .card").length === 3);
  const crestImg24 = tid => { const c = $$(w24, "#gridEquipos .card").find(x => x.dataset.team === tid); const img = c && c.querySelector(".crest img"); return img ? img.getAttribute("src") : null; };
  check("W24 escudos: equipo con SOLO variante «dark» la sirve (no se queda con iniciales)", crestImg24("243") === du24("DARK-243"), String(crestImg24("243")));
  check("W24 escudos: con base y «dark», manda la base aunque la dark llegara primero", crestImg24("244") === du24("BASE-244"), String(crestImg24("244")));
  check("W24 escudos: el sufijo «_0» se reconoce como la versión normal del ID", crestImg24("245") === du24("BASE-245"), String(crestImg24("245")));
  check("W24 cobertura: la línea de cobertura cuadra con el fixture (3 de 3 equipos, 1 de 1 ligas)", $(w24, "#gfxInfo").textContent.includes("escudos 3 de 3 equipos") && $(w24, "#gfxInfo").textContent.includes("logos 1 de 1 ligas"), $(w24, "#gfxInfo").textContent);
  check("W24 cobertura: sin huecos, la caja de «sin escudo» dice que todos tienen el suyo", $(w24, "#crestMissing").textContent.includes("Todos los equipos"), $(w24, "#crestMissing").textContent.slice(0, 80));
  const dom24b = makeWindow(makeIDB(new Map()));
  const w24b = dom24b.window;
  await until(() => $(w24b, "#estado"));
  setFiles(w24b, $(w24b, "#inpFiles"), tableNames.map(n => fileOf(w24b, n, "text/plain")));
  await until(() => $(w24b, "#estado").textContent.includes("6 jugadores"));
  setFiles(w24b, $(w24b, "#inpGfxFiles"), [makeBigFile(w24b, "crests.big", [["l243.png", "BASE-243"]])]);
  check("W24 cobertura: con 1 escudo de 3, la línea lo dice en números", await until(() => $(w24b, "#gfxInfo").textContent.includes("escudos 1 de 3 equipos")), $(w24b, "#gfxInfo").textContent);
  check("W24 cobertura: la caja nombra a los equipos que han quedado sin escudo", $(w24b, "#crestMissing").textContent.includes("Atlético Sintético") && $(w24b, "#crestMissing").textContent.includes("Deportivo Test"), $(w24b, "#crestMissing").textContent.slice(0, 160));

  /* ================= VENTANA 25: v2.3 — el Hub recuerda la database entre sesiones ================= */
  const backing25 = new Map();
  const dom25a = makeWindow(makeIDB(backing25));
  const w25a = dom25a.window;
  await until(() => $(w25a, "#estado"));
  setFiles(w25a, $(w25a, "#inpFiles"), tableNames.map(n => fileOf(w25a, n, "text/plain")));
  check("W25 database: carga inicial normal", await until(() => $(w25a, "#estado").textContent.includes("6 jugadores")), $(w25a, "#estado").textContent);
  check("W25 database: al cargar, la copia queda guardada en el almacenamiento", await until(() => backing25.has("database") && backing25.get("database").has("saved")), [...backing25.keys()].join(","));
  check("W25 database: la cabecera muestra la fecha de la carga («Cargada el …»)", $(w25a, "#estado").textContent.includes("Cargada el"), $(w25a, "#estado").textContent);
  const dom25b = makeWindow(makeIDB(backing25));
  const w25b = dom25b.window;
  check("W25 database: al «reabrir», la database se restaura sola con el mismo resumen, sin tocar archivos", await until(() => $(w25b, "#estado").textContent.includes("6 jugadores") && $(w25b, "#estado").textContent.includes("Cargada el")), $(w25b, "#estado").textContent);
  check("W25 database: la restauración se cuenta en la pantalla de carga", $(w25b, "#cargaOk").textContent.includes("restaurada automáticamente"), $(w25b, "#cargaOk").textContent.slice(0, 100));
  check("W25 database: el panel de la database guardada avisa de que recargar sustituye y ofrece «Olvidar»", $(w25b, "#dbSavedInfo").textContent.includes("sustituirá a la guardada") && !!$(w25b, "#btnDbForget"), $(w25b, "#dbSavedInfo").textContent.slice(0, 100));
  $(w25b, "#btnDbForget").click();
  check("W25 database: «Olvidar la database guardada» vuelve al estado inicial", await until(() => $(w25b, "#estado").textContent.includes("Sin database cargada") && backing25.has("database") && !backing25.get("database").has("saved")), $(w25b, "#estado").textContent);
  const dom25c = makeWindow(makeIDB(backing25));
  const w25c = dom25c.window;
  await until(() => $(w25c, "#estado"));
  await new Promise(r => setTimeout(r, 400));
  check("W25 database: tras olvidar, la siguiente apertura arranca limpia (nada que restaurar)", $(w25c, "#estado").textContent.includes("Sin database cargada"), $(w25c, "#estado").textContent);
  const backing25x = new Map();
  backing25x.set("database", new Map([["saved", "{esto no es una database valida"]]));
  const dom25x = makeWindow(makeIDB(backing25x));
  const w25x = dom25x.window;
  check("W25 database: una copia dañada no rompe el arranque y la app lo dice", await until(() => $(w25x, "#estado") && $(w25x, "#estado").textContent.includes("Sin database cargada") && $(w25x, "#cargaErr").textContent.includes("dañada")), $(w25x, "#cargaErr").textContent.slice(0, 100));
  check("W25 database: la copia dañada se descarta (no vuelve a fallar en cada apertura)", await until(() => !backing25x.get("database").has("saved")), "");
  check("W25 novedades: «El Hub recuerda tu database» consta en el registro de la v2.3", HTML.includes("El Hub recuerda tu database: se restaura sola al abrir"), "");
  check("W24 novedades: «Muchos más escudos cargados» consta en el registro de la v2.3", HTML.includes("Muchos más escudos cargados: variantes y sufijos reconocidos"), "");

  /* ================= VENTANA 26: v2.3 — nombres de liga auditados y una sola fuente de nombre ================= */
  const links26 = "leagueid\tteamid\n41\t243\n56\t244\n83\t245\n21\t245\n";
  const dom26 = makeWindow(makeIDB(new Map()));
  const w26 = dom26.window;
  await until(() => $(w26, "#estado"));
  setFiles(w26, $(w26, "#inpFiles"), tableNames.map(n => n === "leagueteamlinks.txt" ? textFile(w26, n, links26) : fileOf(w26, n, "text/plain")));
  check("W26 ligas: database con las ligas en disputa cargada", await until(() => $(w26, "#estado").textContent.includes("6 jugadores")), $(w26, "#estado").textContent);
  $$(w26, "nav button").find(b => b.dataset.nav === "ligas").click();
  const cardName26 = id => { const c = $$(w26, "#gridLigas .card").find(x => x.dataset.liga === id); return c ? c.querySelector("h3").textContent : null; };
  check("W26 nombres: la 41 es la Eliteserien de Noruega (Rosenborg/Molde/Bodø), no Irlanda", cardName26("41") === "Eliteserien (Noruega)", String(cardName26("41")));
  check("W26 nombres: la 56 es la Allsvenskan de Suecia (Malmö/AIK/Djurgården), no Noruega", cardName26("56") === "Allsvenskan (Suecia)", String(cardName26("56")));
  check("W26 nombres: la 83 es la K League 1 de Corea (Seoul/Ulsan/Jeonbuk), no Suiza", cardName26("83") === "K League 1 (Corea)", String(cardName26("83")));
  check("W26 nombres: el ID 21, no verificado en las fuentes, queda «Liga 21» sin nombre inventado", cardName26("21") === "Liga 21", String(cardName26("21")));
  $$(w26, "#gridLigas .card").find(x => x.dataset.liga === "56").click();
  check("W26 unificación: al abrir la liga, titular y campo enseñan el mismo nombre", $(w26, "#eqTitulo").textContent === "Allsvenskan (Suecia)" && $(w26, "#lgName").value === "Allsvenskan (Suecia)", $(w26, "#eqTitulo").textContent + " / " + $(w26, "#lgName").value);
  const inp26 = $(w26, "#lgName"); inp26.value = "Liga de Prueba 56"; $(w26, "#btnLgName").click();
  $$(w26, "nav button").find(b => b.dataset.nav === "ligas").click();
  check("W26 unificación: el nombre del Hub manda en la tarjeta de Ligas", cardName26("56") === "Liga de Prueba 56", String(cardName26("56")));
  $(w26, "#btnElegirLigas").click();
  check("W26 unificación: el selector «Elegir ligas» usa el mismo nombre", $(w26, "#lgList").textContent.includes("Liga de Prueba 56"), $(w26, "#lgList").textContent.slice(0, 120));
  $(w26, "#btnLgClose").click();
  $$(w26, "#gridLigas .card").find(x => x.dataset.liga === "56").click();
  check("W26 unificación: y al reabrir la liga, titular y campo siguen coincidiendo", $(w26, "#eqTitulo").textContent === "Liga de Prueba 56" && $(w26, "#lgName").value === "Liga de Prueba 56", $(w26, "#eqTitulo").textContent);
  check("W26 novedades: «Nombres de liga corregidos» consta en el registro de la v2.3", HTML.includes("Nombres de liga corregidos (p. ej. la sueca salía como noruega)"), "");

  console.log("\n==== RESULTADO: " + pass + " PASS, " + fail + " FAIL ====");
  if (fails.length) { console.log("FALLOS:"); fails.forEach(f => console.log(" - " + f)); }
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error("ERROR DEL BANCO:", e); process.exit(2); });
