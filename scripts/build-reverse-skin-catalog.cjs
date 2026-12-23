'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const source = process.argv[2] || 'F:\\无畏契约逆向\\exports\\skins_full';
const output = process.argv[3] || path.join(root, 'app', 'site', 'local', 'reverse-skin-catalog.json');
const map = { AK:'vandal', Carbine:'bulldog', Burst:'bulldog', BattleRifle:'outlaw', MP5:'spectre', Vector:'stinger', PumpShotgun:'bucky', AutoShotgun:'judge', BasePistol:'classic', Revolver:'sheriff', Slim:'shorty', Luger:'ghost', AutoPistol:'frenzy', HMG:'odin', LMG:'ares', Boltsniper:'operator', DMR:'guardian', Leversniper:'marshal', Doublesniper:'outlaw', Compact:'classic' };
const walk = dir => { const out=[]; for (const item of fs.readdirSync(dir,{withFileTypes:true})) { const full=path.join(dir,item.name); if(item.isDirectory()) out.push(...walk(full)); else if(item.isFile()) out.push(full); } return out; };
const rows=[];
const customRoot = path.join(root, 'CustomSkins');
const convertedAliases = {
  'rifles-ak-dragon': 'dragon-vandal',
  'shotguns-autoshotgun-dragon': 'dragon-judge',
  'sniperrifles-boltsniper-dragon': 'dragon-operator'
};
for (const entry of fs.readdirSync(source,{withFileTypes:true})) {
  if (!entry.isDirectory()) continue;
  const parts=entry.name.split('__'); if(parts.length<3) continue;
  const files=walk(path.join(source,entry.name)); const family=parts[1];
  const id=entry.name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/(^-|-$)/g,'');
  const convertedId = convertedAliases[id] || id;
  const converted=fs.existsSync(path.join(customRoot,convertedId,'viewmodel',convertedId+'.pack'));
  rows.push({ id, title:family+' · '+parts.slice(2).join(' · '), category:parts[0], sourceFamily:family, sourceSkin:parts.slice(2).join('__'), weapon:map[family]||'attachment', files:files.length, glb:files.filter(x=>x.toLowerCase().endsWith('.glb')).length, png:files.filter(x=>x.toLowerCase().endsWith('.png')).length, json:files.filter(x=>x.toLowerCase().endsWith('.json')).length, wav:files.filter(x=>x.toLowerCase().endsWith('.wav')).length, bytes:files.reduce((n,x)=>n+fs.statSync(x).size,0), converted, status:converted?'converted':map[family]?'exported-ue-assets':'attachment-only' });
}
const payload={format:1,source,generatedAt:new Date().toISOString(),items:rows};
fs.mkdirSync(path.dirname(output),{recursive:true}); fs.writeFileSync(output,JSON.stringify(payload,null,2)+'\n');
console.log('reverse skin catalog',rows.length,'items ->',output);
