'use strict';

const {choices}=require('./gestures.js');
const {validBirthday}=require('./calendar.js');
const fields=['quiet','explore','seasons','holidays'];
const intervals=[0,30,45,60,90];
function options(value={}) {
  const stored=value && typeof value==='object' ? value : {};
  const result={};
  for(const k of fields) result[k]=typeof stored[k]==='boolean'?stored[k]:true;
  result.breakMinutes=intervals.includes(stored.breakMinutes)?stored.breakMinutes:45;
  result.birthday=typeof stored.birthday==='string' && validBirthday(stored.birthday)?stored.birthday:'';
  result.weights=Object.fromEntries(choices.map(key=>{
    const n=stored.weights?.[key];
    return [key,Number.isInteger(n) && n>=0 && n<=10?n:5];
  }));
  return result;
}

// Estimate a continuous session using only elapsed time and Windows idle seconds.
function breakClock() {
  let start=null, previous=null;
  function reset(){start=previous=null;}
  function tick(now,idleSeconds,minutes) {
    if (!minutes || idleSeconds>=300) { reset(); return false; }
    if (previous===null || now<previous || now-previous>300000) start=now;
    previous=now;
    if (idleSeconds>60 || now-start < minutes*60000) return false;
    start=now;
    return true;
  }
  return {tick,reset};
}
module.exports={options,breakClock};
