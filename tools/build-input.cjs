'use strict';
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const native = path.resolve(__dirname, '../src/native');
function compile(out = path.join(native,'CodexInput.exe'), fixture = false) {
  const fw = path.join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319');
  const refs = ['WindowsBase', 'UIAutomationClient', 'UIAutomationTypes']
    .map(n => '/reference:' + path.join(fw,'WPF',n+'.dll'));
  execFileSync(path.join(fw,'csc.exe'), [
    '/nologo','/optimize+','/target:exe','/platform:x64','/out:' + out,
    ...refs, ...(fixture ? ['/define:UI_FIXTURE'] : []),path.join(native, 'CodexInput.cs')
  ],{windowsHide:true, stdio:'inherit'});
  if (!fixture) require('./build-scene.cjs')();
}
if (require.main === module) {
  const fs = require('node:fs');
  const binary = path.join(native, 'CodexInput.exe');
  const source = path.join(native, 'CodexInput.cs');
  if (!process.argv.includes('--if-needed') || !fs.existsSync(binary) ||
      fs.statSync(source).mtimeMs > fs.statSync(binary).mtimeMs) compile();
  else require('./build-scene.cjs')(true);
}
module.exports = compile;
