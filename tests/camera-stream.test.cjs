const assert=require('node:assert/strict'),test=require('node:test'),api=require('../frontend/camera-stream');
const ranges=values=>({length:values.length,start:i=>values[i][0],end:i=>values[i][1]});
test('rewind retains buffered media outside the short origin playlist',()=>{
 const video={buffered:ranges([[50,120]]),seekable:ranges([[105,120]]),currentTime:110};
 assert.equal(api.playbackRange(video).start,50);
 assert.equal(api.seekTarget(video,100),100);
 assert.equal(api.bufferedAhead(video),10);
});
test('seeking clamps to retained footage and skips missing intervals',()=>{
 const video={buffered:ranges([[10,30],[35,50]]),seekable:ranges([]),currentTime:25};
 assert.equal(api.seekTarget(video,-100),10.05);
 assert.equal(api.seekTarget(video,32),35.05);
 assert.equal(api.seekTarget(video,100),49.9);
 assert.equal(api.bufferedAhead(video),5);
 assert.equal(api.playbackRange({buffered:ranges([]),seekable:ranges([])}),null);
});
test('native HLS uses its actual seekable window when no local media is buffered',()=>{
 const video={buffered:ranges([]),seekable:ranges([[105,120]])};
 assert.equal(api.playbackRange(video).start,105);
 assert.equal(api.seekTarget(video,20),105.05);
});
class Element extends EventTarget{
 constructor(){super();this.disabled=false;this.value='0';this.attributes={};}
 setAttribute(key,value){this.attributes[key]=value;}
}

function fixture({ frameTracking=false }={}) {
 const original={setInterval:global.setInterval,clearInterval:global.clearInterval,setTimeout:global.setTimeout,clearTimeout:global.clearTimeout,document:global.document,now:Date.now};
 let now=100000,monitor,timeoutId=0;
 const timers=new Map(),instances=[],statuses=[];
 global.document={hidden:false};Date.now=()=>now;
 global.setInterval=fn=>{monitor=fn;return 1;};global.clearInterval=()=>{monitor=undefined;};
 global.setTimeout=fn=>{timers.set(++timeoutId,fn);return timeoutId;};global.clearTimeout=id=>timers.delete(id);
 class Hls{
  static Events={ERROR:'error',FRAG_BUFFERED:'buffered'};
  static ErrorTypes={MEDIA_ERROR:'media',NETWORK_ERROR:'network'};
  static isSupported(){return true;}
  constructor(){this.events={};this.loads=0;instances.push(this);}
  on(key,fn){this.events[key]=fn;}loadSource(){}attachMedia(){}
  startLoad(){this.loads++;}recoverMediaError(){this.recovered=true;}destroy(){this.destroyed=true;}
 }
 const video=new Element();
 Object.assign(video,{currentTime:100,buffered:ranges([[100,106]]),seekable:ranges([[100,115]]),paused:true,playCount:0,pauseCount:0,frameCount:10,
  pause(){this.paused=true;this.pauseCount++;this.dispatchEvent(new Event('pause'));},
  play(){this.playCount++;this.paused=false;this.dispatchEvent(new Event('playing'));return Promise.resolve();}});
 if(frameTracking)video.getVideoPlaybackQuality=()=>({totalVideoFrames:video.frameCount});
 const controls=Object.fromEntries(['play','live','slider','info','retry'].map(key=>[key,new Element()]));
 const player=api.create({video,url:'https://camera.test/feed',Hls,controls,setStatus:(...args)=>statuses.push(args)});
 return {video,controls,instances,statuses,timers,player,
  advance(ms){now+=ms;monitor?.();},
  ready(){video.buffered=ranges([[100,125]]);video.dispatchEvent(new Event('progress'));},
  runRetry(){const [id,fn]=timers.entries().next().value;timers.delete(id);fn();},
  close(){player.destroy();Date.now=original.now;delete original.now;Object.assign(global,original);}
 };
}
test('source pauses auto-resume without introducing application buffer pauses',async()=>{
 const f=fixture();try{
  f.video.dispatchEvent(new Event('progress'));assert.equal(f.video.playCount,0);
  f.ready();await Promise.resolve();assert.equal(f.video.playCount,1);
  const before=f.video.pauseCount;
  f.video.currentTime=124.8;f.video.dispatchEvent(new Event('waiting'));f.advance(1000);
  assert.equal(f.video.pauseCount,before);
  // The media element can become paused during a source/decoder interruption.
  f.video.pause();f.video.buffered=ranges([[100,137]]);f.video.dispatchEvent(new Event('canplay'));
  await Promise.resolve();assert.equal(f.video.paused,false);assert.equal(f.video.playCount,2);
  assert.equal(f.statuses.at(-1)[0],'Playing');
 }finally{f.close();}
});
test('explicit pause remains paused through new footage and watchdog checks',async()=>{
 const f=fixture();try{
  f.ready();await Promise.resolve();f.controls.play.dispatchEvent(new Event('click'));
  const count=f.video.playCount;assert.equal(f.controls.play.textContent,'Play');
  f.video.buffered=ranges([[100,180]]);f.video.dispatchEvent(new Event('progress'));f.advance(60000);
  assert.equal(f.video.playCount,count);assert.equal(f.instances.length,1);assert.equal(f.timers.size,0);
  f.controls.play.dispatchEvent(new Event('click'));await Promise.resolve();assert.equal(f.video.paused,false);
  assert.equal(f.controls.play.textContent,'Pause');
 }finally{f.close();}
});
test('fresh download progress cannot conceal a frozen decoder',async()=>{
 const f=fixture({frameTracking:true});try{
  f.ready();await Promise.resolve();f.advance(0);
  f.advance(12000);assert.equal(f.instances[0].loads,1);
  f.instances[0].events.buffered();
  f.advance(15000);assert.equal(f.timers.size,1);
  f.runRetry();assert.equal(f.instances.length,2);assert(f.instances[0].destroyed);
 }finally{f.close();}
});
test('fatal error recovery is cancelled by explicit pause and teardown',async()=>{
 const f=fixture();try{
  f.ready();await Promise.resolve();f.instances[0].events.error(null,{fatal:false,type:'network'});
  assert.equal(f.timers.size,0);
  f.instances[0].events.error(null,{fatal:true,type:'network'});
  assert.equal(f.timers.size,1);assert.equal(f.statuses.at(-1)[0],'Reconnecting');
  f.controls.play.dispatchEvent(new Event('click'));assert.equal(f.timers.size,0);
  f.player.destroy();assert(f.instances[0].destroyed);
  const count=f.video.playCount;f.controls.play.dispatchEvent(new Event('click'));assert.equal(f.video.playCount,count);
 }finally{f.close();}
});
