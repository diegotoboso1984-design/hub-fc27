const fs = require('fs');
const path = require('path');
const ResEdit = require('resedit');
const pkg = require('../package.json');
const versionParts = pkg.version.split('.').map(Number);

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
  const exePath = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.exe`);
  const iconPath = path.join(__dirname, '..', 'build', 'icon.ico');
  const exe = ResEdit.NtExecutable.from(fs.readFileSync(exePath));
  const res = ResEdit.NtExecutableResource.from(exe);
  const iconFile = ResEdit.Data.IconFile.from(fs.readFileSync(iconPath));
  const iconGroups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
  const iconGroupId = iconGroups.length ? iconGroups[0].id : 1;
  ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
    res.entries,
    iconGroupId,
    1033,
    iconFile.icons.map((item) => item.data)
  );

  const versionInfos = ResEdit.Resource.VersionInfo.fromEntries(res.entries);
  if (versionInfos.length) {
    const vi = versionInfos[0];
    vi.setFileVersion(versionParts[0], versionParts[1], versionParts[2], 0, 1033);
    vi.setProductVersion(versionParts[0], versionParts[1], versionParts[2], 0, 1033);
    vi.setStringValues(
      { lang: 1033, codepage: 1200 },
      {
        CompanyName: 'Diego',
        FileDescription: 'Hub FC 27',
        FileVersion: pkg.version,
        InternalName: 'Hub FC 27',
        LegalCopyright: 'Copyright © 2026 Diego',
        OriginalFilename: 'Hub FC 27.exe',
        ProductName: 'Hub FC 27',
        ProductVersion: pkg.version
      }
    );
    vi.outputToResourceEntries(res.entries);
  }

  res.outputResource(exe);
  fs.writeFileSync(exePath, Buffer.from(exe.generate()));
  console.log(`Icono y metadatos Windows aplicados: ${exePath}`);
};
