"use strict";
/* Genera los fixtures .big sintéticos del banco de pruebas (BIGF, BIG4 y uno corrupto).
   Formato EA BIG: magia(4) + tamaño total LE + nº archivos BE + tamaño cabecera BE;
   índice desde el byte 16: offset BE + tamaño BE + nombre terminado en nulo. */
const fs = require("fs"), path = require("path");
const FIX = __dirname + "/fixtures";
const rd = n => fs.readFileSync(path.join(FIX, n));

function buildBIG(magic, entries) {
  const names = entries.map(e => Buffer.from(e.name + "\0", "ascii"));
  let indexSize = 0; names.forEach(n => indexSize += 8 + n.length);
  const headerSize = 16 + indexSize;
  const total = headerSize + entries.reduce((a, e) => a + e.data.length, 0);
  const head = Buffer.alloc(16);
  head.write(magic, 0, "ascii");
  head.writeUInt32LE(total, 4);
  head.writeUInt32BE(entries.length, 8);
  head.writeUInt32BE(headerSize, 12);
  const parts = [head]; let off = headerSize;
  entries.forEach((e, i) => {
    const rec = Buffer.alloc(8);
    rec.writeUInt32BE(off, 0); rec.writeUInt32BE(e.data.length, 4);
    parts.push(rec, names[i]); off += e.data.length;
  });
  entries.forEach(e => parts.push(e.data));
  return Buffer.concat(parts);
}

/* DDS DXT3 4x4 verde opaco, generado a mano (cabecera de 128 bytes + un bloque de 16) */
function ddsDXT3Verde() {
  const hdr = Buffer.alloc(128);
  hdr.write("DDS ", 0, "ascii");
  hdr.writeUInt32LE(124, 4);
  hdr.writeUInt32LE(4, 12);          // height
  hdr.writeUInt32LE(4, 16);          // width
  hdr.writeUInt32LE(0x4, 80);        // pfFlags = DDPF_FOURCC
  hdr.write("DXT3", 84, "ascii");
  const blk = Buffer.alloc(16);
  blk.fill(0xFF, 0, 8);              // alfa: 16 nibbles a 0xF -> 255
  blk.writeUInt16LE(0x07E0, 8);      // c0 = verde puro en RGB565
  blk.writeUInt16LE(0x0000, 10);     // c1 = negro
  blk.writeUInt32LE(0, 12);          // índices: todos al color 0
  return Buffer.concat([hdr, blk]);
}

/* Entrada «comprimida» falsa: firma RefPack (0x10 0xFB …) sobre basura */
const refpackFake = Buffer.concat([Buffer.from([0x10, 0xFB, 0x00, 0x00, 0x40]), Buffer.alloc(59, 0xAB)]);

const packF = buildBIG("BIGF", [
  { name: "data\\ui\\imgAssets\\heads\\p231747.dds", data: rd("p231747.dds") },
  { name: "data\\ui\\imgAssets\\crests\\l243.dds", data: rd("l243.dds") },
  { name: "data\\ui\\imgAssets\\league\\liga54.dds", data: rd("liga54.dds") },
  { name: "data\\ui\\imgAssets\\heads\\p777777.dds", data: refpackFake },
  { name: "notas.txt", data: Buffer.from("esto no es una imagen y debe ignorarse", "utf8") }
]);
fs.writeFileSync(path.join(FIX, "pack.big"), packF);

const pack4 = buildBIG("BIG4", [
  { name: "data\\ui\\imgAssets\\heads\\p200001.dds", data: ddsDXT3Verde() }
]);
fs.writeFileSync(path.join(FIX, "pack4.big"), pack4);

/* Corrupto: magia BIGF válida pero índice truncado/absurdo */
const cor = Buffer.alloc(64);
cor.write("BIGF", 0, "ascii");
cor.writeUInt32LE(64, 4);
cor.writeUInt32BE(3, 8);
cor.writeUInt32BE(4096, 12);   // cabecera imposible: mayor que el archivo
cor.fill(0x41, 16);
fs.writeFileSync(path.join(FIX, "corrupto.big"), cor);

/* v1.3: el caso real de Diego — escudos y logos de liga comparten prefijo «l» y
   solo se distinguen por la carpeta. El contenido de l13.dds es el DDS DXT1 de
   liga54.dds (lo que importa es el nombre y la ruta). p999999.dds es DX10/BC7:
   debe contarse como miniface detectada pero no leída por formato. */
const BS = String.fromCharCode(92);
const ruta = (...partes) => partes.join(BS);
const pack2 = buildBIG("BIGF", [
  { name: ruta("data","ui","imgAssets","crests","l243.dds"), data: rd("l243.dds") },
  { name: ruta("data","ui","imgAssets","league","l13.dds"), data: rd("liga54.dds") },
  { name: ruta("data","ui","imgAssets","heads","p231747.dds"), data: rd("p231747.dds") },
  { name: ruta("data","ui","imgAssets","heads","p999999.dds"), data: rd("p999999.dds") }
]);
fs.writeFileSync(path.join(FIX, "pack2.big"), pack2);

/* ---------- v1.4: DDS DXT5 con alfa conocido (sospechoso 1: decodificación con alfa) ----------
   Bloque DXT5 construido a mano: a0/a1, índices de alfa de 3 bits e índices de color de 2 bits. */
function ddsDXT5Block(a0, a1, c0, c1, alphaIdx, colorIdx) {
  const blk = Buffer.alloc(16);
  blk[0] = a0; blk[1] = a1;
  let stream = 0n; for (let i = 0; i < 16; i++) stream |= BigInt(alphaIdx[i] & 7) << BigInt(3 * i);
  blk.writeUInt32LE(Number(stream & 0xFFFFFFFFn), 2); blk.writeUInt16LE(Number((stream >> 32n) & 0xFFFFn), 6);
  blk.writeUInt16LE(c0, 8); blk.writeUInt16LE(c1, 10);
  let bits = 0; for (let i = 0; i < 16; i++) bits |= (colorIdx[i] & 3) << (2 * i);
  blk.writeUInt32LE(bits >>> 0, 12);
  return blk;
}
function ddsDXT5File(w, h, blocks) {
  const hdr = Buffer.alloc(128);
  hdr.write("DDS ", 0, "ascii"); hdr.writeUInt32LE(124, 4);
  hdr.writeUInt32LE(h, 12); hdr.writeUInt32LE(w, 16);
  hdr.writeUInt32LE(0x4, 80); hdr.write("DXT5", 84, "ascii");
  return Buffer.concat([hdr, ...blocks]);
}
/* alfa.dds: 8x4, dos bloques. Bloque A: a0=200>a1=40, c0=rojo, c1=azul.
   Bloque B: a0=30<a1=210 (rama con índices especiales 6=transparente, 7=opaco), c0=verde, c1=negro. */
const idxA = [0, 1, 2, 3, 4, 5, 6, 7, 0, 1, 2, 3, 4, 5, 6, 7], idxC = [0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3];
const alfa = ddsDXT5File(8, 4, [
  ddsDXT5Block(200, 40, 0xF800, 0x001F, idxA, idxC),
  ddsDXT5Block(30, 210, 0x07E0, 0x0000, idxA, idxC)
]);
fs.writeFileSync(path.join(FIX, "alfa.dds"), alfa);
/* negro.dds: DXT5 todo negro opaco (contenido de la «variante dark» y del asset intruso) */
const negro = ddsDXT5File(4, 4, [ddsDXT5Block(255, 255, 0x0000, 0x0000, new Array(16).fill(0), new Array(16).fill(0))]);
fs.writeFileSync(path.join(FIX, "negro.dds"), negro);

/* ---------- v1.4: la estructura real de Diego — un .big por categoría, entradas planas ----------
   league.big trae l1/l10/l14 PLANOS (sin ruta): solo el nombre del contenedor dice que son logos.
   crests.big trae los escudos con su ruta y, DESPUÉS del normal, la variante dark de l1 en subcarpeta.
   heads.big trae p231747 plano. trophies.big trae un l3.dds que NO debe ocupar ningún escudo. */
const leagueBig = buildBIG("BIGF", [
  { name: "l1.dds", data: rd("liga54.dds") },
  { name: "l10.dds", data: rd("liga54.dds") },
  { name: "l14.dds", data: rd("liga54.dds") }
]);
fs.writeFileSync(path.join(FIX, "league.big"), leagueBig);
const crestsBig = buildBIG("BIGF", [
  { name: ruta("crests", "l1.dds"), data: rd("l243.dds") },
  { name: ruta("crests", "l10.dds"), data: rd("l243.dds") },
  { name: ruta("crests", "l14.dds"), data: rd("l243.dds") },
  { name: ruta("crests", "dark", "l1.dds"), data: negro }
]);
fs.writeFileSync(path.join(FIX, "crests.big"), crestsBig);
const headsBig = buildBIG("BIGF", [
  { name: "p231747.dds", data: rd("p231747.dds") }
]);
fs.writeFileSync(path.join(FIX, "heads.big"), headsBig);
const trophiesBig = buildBIG("BIGF", [
  { name: "l3.dds", data: negro }
]);
fs.writeFileSync(path.join(FIX, "trophies.big"), trophiesBig);

console.log("fixtures .big generados:", packF.length, pack4.length, cor.length, pack2.length, leagueBig.length, crestsBig.length, headsBig.length, trophiesBig.length, "bytes");
