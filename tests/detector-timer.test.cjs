const assert=require('node:assert/strict'), test=require('node:test'),core=require('../frontend/detector-timer-core');
test('Utica estimates use rail mileposts and a supplied speed',()=>{
 const estimate=core.estimate({mp:220,speed:35,detector:'herkimer',track:'1'});
 assert.equal(estimate.miles,17.5);assert.equal(estimate.duration,32*60000);
 assert(estimate.earliest<estimate.duration && estimate.latest>estimate.duration);
 assert.equal(core.estimate({mp:241.4,speed:39}).duration.toFixed(0),String(8*60000));
});
test('confirmed pass statistics stay detector and track specific',()=>{
 const history=[{detector:'rome',track:'1',mph:30},{detector:'rome',track:'1',mph:40},{detector:'rome',track:'1',mph:35},{detector:'rome',track:'2',mph:70}];
 const result=core.estimate({detector:'rome',track:'1',mp:254},history);
 assert.equal(result.speed,35);assert.equal(result.samples,3);
 assert.equal(core.estimate({detector:'verona',track:'1',mp:262.7},history).basis,'55 mph assumption');
});
test('paused and overdue trains have bounded progress and interpolated coordinates',()=>{
 const report={started:1000,duration:1000,pausedAt:1500};
 assert.equal(core.progress(report,5000),.5);delete report.pausedAt;assert.equal(core.progress(report,5000),1);
 assert.equal(core.progress(report,0),0);
 const route=[[-75,43],[-75,44],[-75,45]];
 assert.deepEqual(core.routePoint(route,0),route[0]);assert.deepEqual(core.routePoint(route,1),route[2]);
 assert.deepEqual(core.routePoint(route,.5),route[1]);
});
test('slider range ceiling keeps the earliest estimate within its planning range',()=>{
 const report={mp:220,speed:79,maxSpeed:79};
 const estimate=core.estimate(report);
 assert.equal(estimate.earliest,estimate.duration);
 assert(estimate.latest>estimate.duration);
});

test('axle rule includes corridor Amtrak and Lake Shore Limited patterns, including restored strings',()=>{
 for(const axles of [24,28,48,52,56,58,'24','52'])assert.equal(core.isAmtrak(axles),true);
 for(const axles of [null,undefined,0,20,32,100])assert.equal(core.isAmtrak(axles),false);
});
test('timer artwork distinguishes passenger patterns, freight counts and unspecified axles',()=>{
 for(const axles of [24,28,48,52,56,58,'52']){
  const appearance=core.trainAppearance(axles);
  assert.equal(appearance.type,'amtrak');assert.equal(appearance.image,'images/amtrak-standard-front-102.png');
 }
 for(const axles of [20,32,60,100,286,'400']){
  const appearance=core.trainAppearance(axles);
  assert.equal(appearance.label,'CSX');assert.equal(appearance.image,'images/heritage-csx.png');
 }
 for(const axles of [null,undefined,'',0,-1,28.5,'bad',Infinity])assert.equal(core.trainAppearance(axles).type,'unknown');
});
test('arrival cue is active only in the last two minutes of a running estimate',()=>{
 const report={started:1000,duration:300000};
 assert.equal(core.isApproaching(report,180999),false);
 assert.equal(core.isApproaching(report,181000),true);
 assert.equal(core.isApproaching(report,300999),true);
 assert.equal(core.isApproaching(report,301000),false);
 report.pausedAt=200000;assert.equal(core.isApproaching(report,200001),false);
});
test('detector pins match published CSX QC mileposts and start their own routes',()=>{
 const data=require('../frontend/data/detector-timer.json');
 const expected={amsterdam:[-74.21717,42.952118],'fort-plain':[-74.614639,42.931244],herkimer:[-74.91796,43.022373],whitesboro:[-75.29155,43.126778],rome:[-75.49523,43.193119],verona:[-75.62532,43.115566]};
 assert.deepEqual(data.detectors.map(d=>d.id),Object.keys(expected));
 for(const d of data.detectors){assert.deepEqual(d.position,expected[d.id]);assert.deepEqual(d.route[0],d.position);assert.deepEqual(d.route.at(-1),data.station.position);assert(d.sourceId>0);}
});
test('Fort Plain QC 200.7 follows the mapped railway toward Utica',()=>{
 const data=require('../frontend/data/detector-timer.json');
 const detector=data.detectors.find(d=>d.id==='fort-plain');
 assert.equal(detector.mp,200.7);assert.equal(detector.sourceId,24);
 assert(detector.offsetMiles<0.05);
 for(let i=1;i<detector.route.length;i++){
  const [a,b]=[detector.route[i-1],detector.route[i]];
  assert(Math.hypot((b[0]-a[0])*Math.cos(a[1]*Math.PI/180),b[1]-a[1])*69.0934<2,'No jumps between route segments');
 }
 const estimate=core.estimate({...detector,speed:45});
 assert(Math.abs(estimate.miles-36.8)<1e-8);
 assert(Math.abs(estimate.duration-3064000)<1e-6);
});

