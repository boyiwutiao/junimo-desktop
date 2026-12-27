'use strict';
const fs = require('node:fs');
const path = require('node:path');
const re = require('resedit');
const root = path.resolve(__dirname,'..');
const pkg = require('../package.json');
const electron = require('electron');
const out = path.join(root, 'dist', pkg.productName);
const dest = path.join(out, 'resources', 'app');
if (process.platform !== 'win32' || process.arch !== 'x64') throw Error('使用 Windows x64 Node.js 打包');
require('./build-input.cjs')();
fs.mkdirSync(dest, {recursive:true});
const runtime = path.dirname(electron);
for (const file of fs.readdirSync(runtime)) {
  if (file === 'electron.exe' || file === 'resources') continue;
  fs.cpSync(path.join(runtime,file),path.join(out,file),{recursive:true});
}
// Give this local build its own multi-resolution icon. Keep Electron's original untouched.
const exe = re.NtExecutable.from(fs.readFileSync(electron));
const res = re.NtExecutableResource.from(exe);
const ico = re.Data.IconFile.from(fs.readFileSync(path.join(root,'assets/junimo.ico')));
const group = re.Resource.IconGroupEntry.fromEntries(res.entries)[0];
re.Resource.IconGroupEntry.replaceIconsForResource(res.entries, group.id, group.lang, ico.icons.map(entry => entry.data));
for (const details of re.Resource.VersionInfo.fromEntries(res.entries)) {
  for (const lang of details.getAllLanguagesForStringValues()) {
    details.setStringValues(lang, {
      FileDescription:pkg.productName, ProductName:pkg.productName,
      InternalName:pkg.name, OriginalFilename:pkg.productName + '.exe'
    });
    details.setFileVersion(pkg.version,lang.lang);
    details.setProductVersion(pkg.version,lang.lang);
  }
  details.outputToResourceEntries(res.entries);
}
res.outputResource(exe);
fs.writeFileSync(path.join(out,pkg.productName+'.exe'), Buffer.from(exe.generate()));
for (const part of ['assets','src','client.cjs','package.json']) {
  fs.cpSync(path.join(root,part),path.join(dest,part),{recursive:true});
}
fs.copyFileSync(path.join(root,'README.md'), path.join(out,'使用说明.md'));
fs.mkdirSync(path.join(out,'preview'), {recursive:true});
for (const file of ['colors.png','gallery.png','actions.gif','adventures.gif','daily.gif',
  'cottage.png','chat.png','memos.png','preferences.png','weights.png','meal.png','meal-menu.png',
  'festivals.png','terms.png','farm.gif','garden.png','garden-harvest.png','farm-weights.png']) {
  fs.copyFileSync(path.join(root,'preview',file),path.join(out,'preview',file));
}
console.log(path.join(out,pkg.productName+'.exe'));
