(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.DetectorTimer=api;})(globalThis,()=>{
'use strict';
const stationMp=237.5;
function estimate(report,history=[]){
 const miles=Math.abs(report.mp-stationMp);
 const samples=history.filter(h=>h.detector===report.detector&&h.track===report.track&&h.mph>=5&&h.mph<=100).slice(-30).map(h=>h.mph).sort((a,b)=>a-b);
 const middle=Math.floor(samples.length/2);
 const median=samples.length?(samples.length%2?samples[middle]:(samples[middle-1]+samples[middle])/2):null;
 const speed=report.speed||median||55;
 const low=report.speed?Math.max(5,speed*.75):samples.length>=3?Math.max(5,samples[Math.floor((samples.length-1)*.15)]*.85):25;
 const high=report.speed?speed*1.15:samples.length>=3?samples[Math.ceil((samples.length-1)*.85)]*1.1:50;
 return {miles,speed,samples:samples.length,basis:report.speed?'Radio speed':median?'Your confirmed passes':'55 mph assumption',
  duration:miles/speed*3600000+120000,earliest:miles/Math.min(high,report.maxSpeed||Infinity)*3600000+120000,latest:miles/low*3600000+120000};
}
function progress(report,now=Date.now()){
 const duration=report.duration;
 return report.pausedAt?Math.min(1,Math.max(0,(report.pausedAt-report.started)/duration)):Math.min(1,Math.max(0,(now-report.started)/duration));
}
function routePoint(route,fraction){
 const lengths=[];let total=0;for(let i=1;i<route.length;i++){total+=Math.hypot((route[i][0]-route[i-1][0])*Math.cos(route[i][1]*Math.PI/180),route[i][1]-route[i-1][1]);lengths.push(total);}
 const wanted=total*Math.max(0,Math.min(1,fraction));let i=lengths.findIndex(d=>d>=wanted);if(i<0)return route.at(-1);
 const before=i?lengths[i-1]:0,t=(wanted-before)/(lengths[i]-before||1);return route[i].map((v,k)=>v+(route[i+1][k]-v)*t);
}
function isAmtrak(axles){return [24,28,48,52,56,58].includes(Number(axles));}
function trainAppearance(axles){
 if(isAmtrak(axles))return {type:'amtrak',label:'Amtrak',image:'images/amtrak-standard-front-102.png'};
 const count=Number(axles);
 if(Number.isInteger(count)&&count>0)return {type:'csx',label:'CSX',image:'images/heritage-csx.png'};
 return {type:'unknown',label:'Train',image:'images/heritage-default.png'};
}
function isApproaching(report,now=Date.now()){
 const remaining=report.started+report.duration-now;
 return !report.pausedAt && remaining>0 && remaining<=120000;
}
return {estimate,progress,routePoint,stationMp,isAmtrak,trainAppearance,isApproaching};
});
