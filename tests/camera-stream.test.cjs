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
test('buffer readiness, recovery and teardown preserve playback intent',()=>{
 const original={setInterval:global.setInterval,clearInterval:global.clearInterval,setTimeout:global.setTimeout,clearTimeout:global.clearTimeout,document:global.document};
 let interval,retryFn,cleared=false;
 global.document={hidden:false};
 global.setInterval=fn=>{interval=fn;return 1;};
 global.clearInterval=()=>{cleared=true;};
 global.setTimeout=fn=>{retryFn=fn;return 2;};
 global.clearTimeout=()=>{retryFn=undefined;};
 class Hls{
  static Events={ERROR:'error',FRAG_BUFFERED:'buffered'};
  static ErrorTypes={MEDIA_ERROR:'media',NETWORK_ERROR:'network'};
  static isSupported(){return true;}
  constructor(config){this.config=config;this.events={};Hls.last=this;}
  on(name,fn){this.events[name]=fn;}
  loadSource(url){this.url=url;}
  attachMedia(video){this.video=video;}
  startLoad(){this.restarted=true;}
  recoverMediaError(){this.recovered=true;}
  destroy(){this.destroyed=true;}
 }
 const video=new Element();
 Object.assign(video,{currentTime:100,buffered:ranges([[100,106]]),seekable:ranges([[100,115]]),playCount:0,paused:true,
  pause(){this.paused=true;this.dispatchEvent(new Event('pause'));},
  play(){this.playCount++;this.paused=false;this.dispatchEvent(new Event('playing'));return Promise.resolve();}});
 const controls=Object.fromEntries(['rewind','live','slider','info','retry'].map(key=>[key,new Element()]));
 const statuses=[];
 let player;
 try{
  player=api.create({video,url:'https://camera.test/feed',Hls,controls,setStatus:(...args)=>statuses.push(args)});
  const hls=Hls.last;
  video.dispatchEvent(new Event('progress'));assert.equal(video.playCount,0);
  video.buffered=ranges([[100,115]]);video.dispatchEvent(new Event('progress'));assert.equal(video.playCount,0);
  video.buffered=ranges([[100,135]]);video.dispatchEvent(new Event('progress'));assert.equal(video.playCount,1);
  video.currentTime=110;video.buffered=ranges([[100,115]]);video.dispatchEvent(new Event('waiting'));assert.equal(video.paused,true);
  video.dispatchEvent(new Event('progress'));assert.equal(video.playCount,1);
  video.buffered=ranges([[100,121.9]]);video.dispatchEvent(new Event('progress'));
  assert.equal(video.paused,true);
  video.buffered=ranges([[100,122]]);video.dispatchEvent(new Event('progress'));
  assert.equal(video.playCount,2);assert.equal(statuses.at(-1)[0],'Delayed');
  video.currentTime=119;interval();assert.equal(video.paused,true);
  assert.equal(statuses.at(-1)[0],'Preparing delay');
  video.currentTime=145;video.buffered=ranges([[100,157]]);video.dispatchEvent(new Event('progress'));
  assert.equal(video.paused,false);
  controls.live.dispatchEvent(new Event('click'));assert.equal(video.currentTime,127);
  video.currentTime=112;controls.rewind.dispatchEvent(new Event('click'));assert.equal(video.currentTime,102);
  hls.events.error(null,{fatal:false,type:'network'});assert.equal(retryFn,undefined);
  hls.events.error(null,{fatal:true,type:'network'});assert.equal(statuses.at(-1)[0],'Reconnecting');
  retryFn();assert(hls.restarted);
  video.dispatchEvent(new Event('playing'));assert.equal(statuses.at(-1)[0],'Delayed');
  video.paused=true;video.dispatchEvent(new Event('pause'));assert.equal(statuses.at(-1)[0],'Paused');
  video.buffered=ranges([[100,200]]);video.dispatchEvent(new Event('progress'));
  interval();assert.equal(video.paused,true);
  player.destroy();assert(hls.destroyed);assert(cleared);
  const count=video.playCount;controls.rewind.dispatchEvent(new Event('click'));assert.equal(video.playCount,count);
 }finally{player?.destroy();Object.assign(global,original);}
});
