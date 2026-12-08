const assert=require('node:assert/strict'), test=require('node:test'),core=require('../frontend/detector-timer-core');
test('Utica estimates use rail mileposts and a supplied speed',()=>{
 const estimate=core.estimate({mp:220,speed:35,detector:'herkimer',track:'1'});
 assert.equal(estimate.miles,17.5);assert.equal(estimate.duration,30*60000);
 assert(estimate.earliest<estimate.duration && estimate.latest>estimate.duration);
 assert.equal(core.estimate({mp:241.4,speed:39}).duration.toFixed(0),String(6*60000));
});
test('confirmed pass statistics stay detector and track specific',()=>{
 const history=[{detector:'rome',track:'1',mph:30},{detector:'rome',track:'1',mph:40},{detector:'rome',track:'1',mph:35},{detector:'rome',track:'2',mph:70}];
 const result=core.estimate({detector:'rome',track:'1',mp:254},history);
 assert.equal(result.speed,35);assert.equal(result.samples,3);
 assert.equal(core.estimate({detector:'verona',track:'1',mp:262.7},history).basis,'35 mph assumption');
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
