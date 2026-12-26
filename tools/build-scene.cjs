'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const native = path.resolve(__dirname,'../src/native');
function compileScene(ifNeeded = false) {
  const source = path.join(native,'DesktopScene.cs');
  const binary = path.join(native,'DesktopScene.exe');
  if (ifNeeded && fs.existsSync(binary) && fs.statSync(binary).mtimeMs >= fs.statSync(source).mtimeMs) return;
  const csc = path.join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319','csc.exe');
  execFileSync(csc, ['/nologo','/optimize+','/target:exe','/platform:x64','/codepage:65001',
    '/out:'+binary,source],{windowsHide:true,stdio:'inherit'});
}
if (require.main===module) compileScene(process.argv.includes('--if-needed'));
module.exports = compileScene;
