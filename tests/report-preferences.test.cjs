const {test}=require('node:test');
const assert=require('node:assert/strict');
const prefs=require('../frontend/report-preferences-core.js');
test('all recipient masks honor master, source and railroad while master leaves visibility intact',()=>{
 for(const source of ['amtrak','heritage']) for(const railroad of ['AMTRAK','CSX','BNSF','NYSW']) {
  const accepted=prefs.filters(source,railroad)[0].value.split(',').map(Number);
  for(let mask=0;mask<128;mask++) {
   const value=Object.fromEntries(Object.entries(prefs.bits).map(([key,bit])=>[key,Boolean(mask&bit)]));
   assert.equal(prefs.mask(value),mask);
   assert.equal(prefs.allows(value,source,railroad),value[source]&&value[railroad]);
   assert.equal(accepted.includes(mask),value.enabled&&value[source]&&value[railroad]);
  }
 }
 assert.equal(prefs.mask(prefs.normalize(null)),127);
 assert.equal(prefs.allows({},'unknown','CSX'),false);
});
const fs=require('node:fs'),vm=require('node:vm');
test('settings choices persist, synchronize to the map, dismiss banners and restore defaults',()=>{
 const listeners={},inputs=Object.keys(prefs.bits).map(key=>({dataset:{reportSetting:key},checked:true}));
 const storage=new Map();const messages=[];const root={toggleAttribute(key,value){this[key]=value;}};
 const elements={reportChoices:{querySelectorAll:()=>inputs,addEventListener(type,fn){listeners.change=fn;}},mapFrame:{contentWindow:{postMessage(message){messages.push(message);}},addEventListener(){}},resetPreferences:{addEventListener(type,fn){listeners.reset=fn;}}};
 for(const id of ['heritageAlert','favoriteUnitAlert','cameraApproachAlert','reportChoicesStatus']) elements[id]={hidden:false};
 const window={ReportPreferenceCore:prefs};
 const context={window,localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)},document:{getElementById:id=>elements[id],documentElement:root,dispatchEvent(){}},location:{origin:'https://example.test'},CustomEvent:class {},addEventListener(){}};
 const code=fs.readFileSync('frontend/app-report-preferences.js','utf8');vm.runInNewContext(code,context);
 const toggle=key=>{const input=inputs.find(i=>i.dataset.reportSetting===key);input.checked=false;listeners.change({stopPropagation(){},target:{closest:()=>input}});};
 toggle('CSX');toggle('enabled');
 assert.equal(window.ReportPreferences.allows({kind:'Live Amtrak',railroad:'AMTRAK'}),true);
 assert.equal(window.ReportPreferences.notifies({kind:'Live Amtrak',railroad:'AMTRAK'}),false);
 assert.equal(root['data-notifications-off'],true);assert.equal(elements.cameraApproachAlert.hidden,true);
 vm.runInNewContext(code,context);
 assert.equal(window.ReportPreferences.get().CSX,false);assert.equal(window.ReportPreferences.get().enabled,false);
 assert.equal(messages.at(-1).value.enabled,false);
 listeners.reset();assert.equal(prefs.mask(window.ReportPreferences.get()),127);
});
