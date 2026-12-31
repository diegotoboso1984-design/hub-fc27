const path = require('path');
const { UninstallerReader } = require('app-builder-lib/out/targets/nsis/nsisUtil');

async function main() {
  const installerPath = process.argv[2];
  if (!installerPath) throw new Error('Falta la ruta del instalador NSIS');
  const uninstallerPath = process.argv[3] || path.join(
    path.dirname(installerPath),
    `${path.basename(installerPath, 'exe')}__uninstaller.exe`
  );
  await UninstallerReader.exec(installerPath, uninstallerPath);
  console.log(`Desinstalador extraído: ${uninstallerPath}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
