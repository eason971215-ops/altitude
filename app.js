(() => {
'use strict';
const $ = id => document.getElementById(id);
const STORE='altitude_sessions_v2', BACKUP_VERSION=1;
let map=null, marker=null, accuracyCircle=null, topo=false, current=null, terrainValue=null, weatherAt=0;
let gpsWatch=null, gpsTimer=null, gpsStarted=false;
let compassActive=false;
let rec={state:'idle',type:'登山',name:'',points:[],distance:0,ascent:0,descent:0,maxAlt:null,minAlt:null,maxSpeed:0,movingMs:0,lastMoveAt:null,startedAt:null,elapsedBeforePause:0,pausedAt:null,lastAlt:null,lastPoint:null};
let selectedPeak=null;
const num=(v,d=1)=>Number.isFinite(Number(v))?Number(v).toFixed(d):'—';
const safe=(v)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmtDuration=ms=>{let s=Math.max(0,Math.floor(ms/1000)),h=Math.floor(s/3600),m=Math.floor(s%3600/60),ss=s%60;return h?`${h}:${String(m).padStart(2,'0')}:${String(ss).padStart(2,'0')}`:`${String(m).padStart(2,'0')}:${String(ss).padStart(2,'0')}`};
function setStatus(t,live=false){$('statusText').textContent=t;$('statusDot').classList.toggle('live',live);$('gpsPill').textContent=live?'LIVE GPS':'STANDBY';}
function readSessions(){try{const x=JSON.parse(localStorage.getItem(STORE)||'[]');return Array.isArray(x)?x:[]}catch(_){return[]}}
function writeSessions(a){localStorage.setItem(STORE,JSON.stringify(a.slice(-100)));renderSessions();renderAnalysis()}
function haversine(a,b){const r=x=>x*Math.PI/180,dLat=r(b.lat-a.lat),dLon=r(b.lon-a.lon),x=Math.sin(dLat/2)**2+Math.cos(r(a.lat))*Math.cos(r(b.lat))*Math.sin(dLon/2)**2;return 6371000*2*Math.atan2(Math.sqrt(x),Math.sqrt(1-x))}
function currentElapsed(){if(rec.state==='idle')return 0;return rec.elapsedBeforePause+(rec.state==='recording'?Date.now()-rec.startedAt:0)}
function movingTime(){return rec.movingMs+(rec.lastMoveAt&&rec.state==='recording'?Date.now()-rec.lastMoveAt:0)}
function initMap(){
 if(!window.L)return;
 map=L.map('map',{zoomControl:true}).setView([23.7,120.9],7);
 const street=L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'});
 const terrain=L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',{maxZoom:17,attribution:'© OpenTopoMap'});
 street.addTo(map);map._layersChoice={street,terrain};
 map.on('click',async e=>{ $('mapElevation').textContent='查詢中…';try{const d=await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${e.latlng.lat}&longitude=${e.latlng.lng}`).then(r=>{if(!r.ok)throw Error();return r.json()});$('mapElevation').textContent=Number.isFinite(+d.elevation?.[0])?`約 ${(+d.elevation[0]).toFixed(1)} m（估值）`:'無資料'}catch(_){$('mapElevation').textContent='暫時無法查詢'}});
}
function setLocation(p){
 current=p;const {lat,lon,alt,accuracy,speed,altitudeAccuracy}=p;
 $('lat').textContent=lat.toFixed(6);$('lon').textContent=lon.toFixed(6);$('coords').textContent=`${lat.toFixed(5)}, ${lon.toFixed(5)}`;
 $('locationLabel').textContent=`${lat.toFixed(4)}°, ${lon.toFixed(4)}°`; $('accuracy').textContent=num(accuracy,0);
 $('gpsAlt').textContent=Number.isFinite(alt)?`${num(alt,1)} m`:'裝置未提供';
 $('verticalAccuracy').textContent=Number.isFinite(altitudeAccuracy)?`±${num(altitudeAccuracy,0)} m`:'未提供';
 $('updatedAt').textContent='更新於 '+new Date(p.time).toLocaleTimeString('zh-TW',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
 $('openGoogleMaps').href=`https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`;
 if(map){const ll=[lat,lon];if(!marker){marker=L.marker(ll).addTo(map).bindPopup('目前位置');map.setView(ll,15)}else marker.setLatLng(ll);if(accuracyCircle)accuracyCircle.setLatLng(ll).setRadius(accuracy||10);else accuracyCircle=L.circle(ll,{radius:accuracy||10,color:'#ff9b45',weight:1,fillOpacity:.05}).addTo(map)}
 if(Number.isFinite(alt)){ $('altitudeValue').textContent=num(alt,1);$('altitudeSource').textContent=Number.isFinite(altitudeAccuracy)?`GPS 高度 · 垂直精度約 ±${num(altitudeAccuracy,0)} m`:'GPS 高度 · 垂直精度未提供';}
 else if(Number.isFinite(terrainValue)){ $('altitudeValue').textContent=num(terrainValue,1);$('altitudeSource').textContent='地形高程估值（非即時 GPS 高度）';}
 fetchWeather(lat,lon);
}
async function fetchTerrain(lat,lon){try{const d=await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${lat}&longitude=${lon}`).then(r=>{if(!r.ok)throw Error();return r.json()});const v=Number(d.elevation?.[0]);if(Number.isFinite(v)){terrainValue=v;$('terrainAlt').textContent=num(v,1)+' m';if(current&&!Number.isFinite(current.alt)){$('altitudeValue').textContent=num(v,1);$('altitudeSource').textContent='地形高程估值（非即時 GPS 高度）'}}}catch(_){$('terrainAlt').textContent='暫無資料'}}
function startGps(){
 if(!navigator.geolocation){alert('此瀏覽器不支援 GPS 定位。');return}
 if(!isSecureContext){alert('定位需要 HTTPS 網址。');return}
 if(gpsWatch!==null)return;
 setStatus('等待定位權限');
 gpsWatch=navigator.geolocation.watchPosition(pos=>{
  const c=pos.coords,p={lat:c.latitude,lon:c.longitude,alt:Number.isFinite(c.altitude)?c.altitude:null,accuracy:c.accuracy,altitudeAccuracy:c.altitudeAccuracy,speed:c.speed,time:pos.timestamp};
  setLocation(p);setStatus('GPS 定位中',true);fetchTerrain(p.lat,p.lon);
  if(rec.state==='recording')addRecordPoint(p);
 },err=>{const msg={1:'定位權限被拒絕',2:'無法取得位置，請確認 GPS 已開啟',3:'定位逾時，請移至空曠處'}[err.code]||'定位發生錯誤';setStatus('定位失敗');$('permissionInfo').textContent=msg;if(err.code===1)stopGps()}, {enableHighAccuracy:true,maximumAge:2000,timeout:20000});
 $('startGps').textContent='定位持續更新';$('startGps').disabled=true;
}
function stopGps(){if(gpsWatch!==null){navigator.geolocation.clearWatch(gpsWatch);gpsWatch=null}setStatus('已停止定位');$('startGps').disabled=false;$('startGps').textContent='◎ 開始定位'}
function weatherText(code){if(code===0)return['晴朗','☀'];if([1,2].includes(code))return['晴時多雲','🌤'];if(code===3)return['多雲','☁'];if([45,48].includes(code))return['有霧','🌫'];if(code>=51&&code<=67)return['降雨','🌧'];if(code>=71&&code<=86)return['降雪','🌨'];if(code>=95)return['雷雨','⛈'];return['天氣資訊','☁']}
async function fetchWeather(lat,lon,force=false){
 if(!force&&Date.now()-weatherAt<300000)return;weatherAt=Date.now();
 try{
  const u=`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m&hourly=precipitation_probability&daily=sunrise,sunset&forecast_days=1&timezone=auto`;
  const d=await fetch(u).then(r=>{if(!r.ok)throw Error();return r.json()}),c=d.current||{},w=weatherText(+c.weather_code),idx=(d.hourly?.time||[]).findIndex(t=>new Date(t)>=new Date(c.time||Date.now())),rain=d.hourly?.precipitation_probability?.[Math.max(0,idx)]??'—',time=x=>x?new Date(x).toLocaleTimeString('zh-TW',{hour:'2-digit',minute:'2-digit'}):'—';
  const vals={weatherTemp:Number.isFinite(c.temperature_2m)?Math.round(c.temperature_2m)+'°':'—°',weatherSummary:w[0],weatherIcon:w[1],feelsLike:Number.isFinite(c.apparent_temperature)?Math.round(c.apparent_temperature):'—',rainChance:rain,windSpeed:Number.isFinite(c.wind_speed_10m)?Math.round(c.wind_speed_10m):'—',wHumidity:c.relative_humidity_2m??'—',wSunrise:time(d.daily?.sunrise?.[0]),wSunset:time(d.daily?.sunset?.[0])};
  Object.entries(vals).forEach(([k,v])=>{if($(k))$(k).textContent=v});
  const pairs=[['weatherPageTemp',vals.weatherTemp],['weatherPageSummary',w[0]],['weatherPageIcon',w[1]],['wFeels',vals.feelsLike],['wRain',rain],['wWind',vals.windSpeed],['wHumidity',vals.wHumidity],['wSunrise',vals.wSunrise],['wSunset',vals.wSunset]];
  pairs.forEach(([id,v])=>{if($(id))$(id).textContent=v});
  $('weatherUpdated').textContent='更新 '+time(c.time);$('weatherPageUpdated').textContent='更新 '+time(c.time);
 }catch(_){$('weatherSummary').textContent='天氣資料暫時無法取得';$('weatherPageSummary').textContent='天氣資料暫時無法取得'}
}
async function searchMountains(){
 const q=$('mountainQuery').value.trim();if(!q)return alert('請先輸入山名');
 $('mountainResults').innerHTML='<div class="notice">正在搜尋山岳資料…</div>';
 try{
  const u=`https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&extratags=1&namedetails=1&limit=8&q=${encodeURIComponent(q+' mountain peak')}`;
  const data=await fetch(u,{headers:{'Accept-Language':'zh-TW,zh;q=0.9,en;q=0.8'}}).then(r=>{if(!r.ok)throw Error();return r.json()});
  const filtered=data.filter(x=>/peak|mountain|volcano|natural/i.test((x.type||'')+' '+(x.class||'')+' '+(x.display_name||'')));
  const list=filtered.length?filtered:data;
  if(!list.length){$('mountainResults').innerHTML='<div class="notice">找不到結果。試試山岳正式名稱或英文名稱。</div>';return}
  $('mountainResults').innerHTML='';
  list.forEach(item=>{const b=document.createElement('button');b.className='result';const name=item.namedetails?.name||item.name||item.display_name.split(',')[0],ele=item.extratags?.ele||item.address?.ele||'未標示海拔';b.innerHTML=`<strong>${safe(name)}</strong><small>${safe(item.display_name)} · 海拔 ${safe(ele)} m</small>`;b.addEventListener('click',()=>showPeak(item));$('mountainResults').append(b)});
 }catch(_){$('mountainResults').innerHTML='<div class="notice">山岳搜尋暫時無法連線。請稍後再試；這需要網路與 OpenStreetMap 服務可用。</div>'}
}
function showPeak(x){
 selectedPeak=x;const tags=x.extratags||{},addr=x.address||{},lat=+x.lat,lon=+x.lon,ele=tags.ele||addr.ele;
 $('peakEmpty').classList.add('hidden');$('peakInfo').classList.remove('hidden');
 $('peakName').textContent=x.namedetails?.name||x.name||x.display_name.split(',')[0];
 $('peakElevation').textContent=ele?num(parseFloat(ele),0):'—';$('peakLat').textContent=lat.toFixed(4);$('peakLon').textContent=lon.toFixed(4);
 $('peakRegion').textContent=[addr.state,addr.county,addr.country].filter(Boolean).join(' · ')||'未提供';
 $('peakType').textContent=tags.natural||x.type||'未提供';
 $('peakSource').textContent=`資料來源：OpenStreetMap / Nominatim · ${x.type||'地名'}。海拔只有在來源明確提供時才顯示。`;
 $('peakOsm').href=`https://www.openstreetmap.org/${x.osm_type}/${x.osm_id}`;
 $('peakMap').onclick=()=>{switchPage('map');if(map)map.setView([lat,lon],13)};
 $('peakWeather').onclick=()=>{switchPage('weather');fetchWeather(lat,lon,true)};
}
function startCompass(){
 if(!window.ALTITUDE_SENSOR_ENGINE){$('compassState').textContent='感測引擎未載入';return}
 window.ALTITUDE_SENSOR_ENGINE.start(data=>{
  if(!Number.isFinite(data.heading))return;
  const h=data.heading;$('heading').textContent=Math.round(h)+'°';$('direction').textContent=['北','東北','東','東南','南','西南','西','西北'][Math.round(h/45)%8]+'方向';$('needle').style.transform=`rotate(${-h}deg)`;$('compassState').textContent='絕對方位已取得';$('compassSource').textContent=data.source;
 }).then(r=>{compassActive=r.ok;if(!r.ok){$('compassState').textContent='無法取得絕對方位';$('compassSource').textContent=r.reason+'；不會使用相對方向假裝真北。'}});
}
function addRecordPoint(p){
 if(p.accuracy>45)return;
 const alt=Number.isFinite(p.alt)?p.alt:null,pt={lat:p.lat,lon:p.lon,alt,time:p.time,speed:Number.isFinite(p.speed)?p.speed:null,accuracy:p.accuracy};
 const prev=rec.lastPoint;
 if(prev){const d=haversine(prev,pt);if(d<2||d>120)return;rec.distance+=d/1000}
 if(alt!==null){
  if(rec.maxAlt===null||alt>rec.maxAlt)rec.maxAlt=alt;if(rec.minAlt===null||alt<rec.minAlt)rec.minAlt=alt;
  if(rec.lastAlt!==null){const delta=alt-rec.lastAlt;if(delta>2&&p.altitudeAccuracy!==null&&p.altitudeAccuracy<=25)rec.ascent+=delta;else if(delta< -2&&p.altitudeAccuracy!==null&&p.altitudeAccuracy<=25)rec.descent+=Math.abs(delta)}
  rec.lastAlt=alt;
 }
 const speed=Number.isFinite(p.speed)?Math.max(0,p.speed*3.6):null;
 if(speed!==null){rec.maxSpeed=Math.max(rec.maxSpeed,speed);if(speed>1.2){if(rec.lastMoveAt)rec.movingMs+=Math.max(0,p.time-rec.lastMoveAt);rec.lastMoveAt=p.time}else rec.lastMoveAt=null}
 rec.points.push(pt);rec.lastPoint=pt;updateRecordUI();
}
function updateRecordUI(){
 const elapsed=currentElapsed(),moving=movingTime(),hours=moving/3600000,avg=hours>0?rec.distance/hours:null,last=rec.points.at(-1),speed=last&&Number.isFinite(last.speed)?last.speed*3.6:null;
 $('recDistance').textContent=rec.distance.toFixed(2);$('recDuration').textContent=fmtDuration(elapsed);$('movingTime').textContent=fmtDuration(moving);
 $('recSpeed').textContent=speed===null?'—':speed.toFixed(1);$('avgSpeed').textContent=avg===null?'—':avg.toFixed(1);$('maxSpeed').textContent=rec.maxSpeed.toFixed(1);
 $('recAscent').textContent=Math.round(rec.ascent);$('recDescent').textContent=Math.round(rec.descent);
 const prev=rec.points.at(-2),slope=prev&&last&&Number.isFinite(prev.alt)&&Number.isFinite(last.alt)?((last.alt-prev.alt)/Math.max(1,haversine(prev,last))*100):null;$('slope').textContent=slope===null?'—':slope.toFixed(1);
 $('recordPointCount').textContent=rec.points.length+' 個 GPS 點';$('exportCurrentGpx').disabled=rec.points.length<2;drawChart('elevationChart',rec.points,'chartEmpty');drawSpeedChart();
}
function resetRecorder(){rec={state:'idle',type:$('activityType').value,name:'',points:[],distance:0,ascent:0,descent:0,maxAlt:null,minAlt:null,maxSpeed:0,movingMs:0,lastMoveAt:null,startedAt:null,elapsedBeforePause:0,pausedAt:null,lastAlt:null,lastPoint:null};updateRecordUI()}
function beginRecord(){if(!current){alert('請先在「探索」頁開始定位，允許 GPS 權限。');switchPage('explore');return}if(rec.state!=='idle')return;rec.type=$('activityType').value;rec.name=$('activityName').value.trim()||`${rec.type}活動`;rec.startedAt=Date.now();rec.state='recording';$('recordStart').disabled=true;$('recordPause').disabled=false;$('recordFinish').disabled=false;setStatus('活動記錄中',true);if(gpsWatch===null)startGps();gpsTimer=setInterval(updateRecordUI,1000)}
function pauseRecord(){if(rec.state!=='recording')return;rec.elapsedBeforePause+=Date.now()-rec.startedAt;rec.startedAt=null;rec.state='paused';rec.pausedAt=Date.now();rec.lastMoveAt=null;$('recordPause').disabled=true;$('recordResume').disabled=false;updateRecordUI()}
function resumeRecord(){if(rec.state!=='paused')return;rec.startedAt=Date.now();rec.state='recording';rec.pausedAt=null;$('recordPause').disabled=false;$('recordResume').disabled=true;if(gpsWatch===null)startGps();updateRecordUI()}
function finishRecord(){if(rec.state==='idle'||rec.points.length<2){alert('至少需要兩個有效 GPS 點才能儲存活動。');return}if(rec.state==='recording')rec.elapsedBeforePause+=Date.now()-rec.startedAt;rec.state='finished';rec.startedAt=null;if(gpsTimer){clearInterval(gpsTimer);gpsTimer=null}saveCurrentRecord();$('recordStart').disabled=false;$('recordPause').disabled=true;$('recordResume').disabled=true;$('recordFinish').disabled=true;setStatus('活動已結束');}
function currentRecordObject(){return {id:(crypto.randomUUID?crypto.randomUUID():String(Date.now())),name:rec.name||rec.type+'活動',activityType:rec.type,date:new Date(rec.points[0]?.time||Date.now()).toLocaleString('zh-TW'),startedAt:rec.points[0]?.time||Date.now(),endedAt:rec.points.at(-1)?.time||Date.now(),durationMs:currentElapsed(),movingMs:rec.movingMs,distanceKm:rec.distance,ascent:Math.round(rec.ascent),descent:Math.round(rec.descent),maxSpeed:rec.maxSpeed,points:rec.points.slice(0,1200)}}
function saveCurrentRecord(){const obj=currentRecordObject();const arr=readSessions();arr.push(obj);writeSessions(arr);alert('活動已儲存在這台裝置。可在紀錄頁分享或匯出。')}
function exportGpx(points,name='ALTITUDE Track'){
 if(!points||points.length<2)return alert('目前沒有足夠的軌跡點可匯出');
 const trk=points.map(p=>`<trkpt lat="${p.lat}" lon="${p.lon}">${Number.isFinite(p.alt)?`<ele>${p.alt}</ele>`:''}<time>${new Date(p.time).toISOString()}</time></trkpt>`).join('');
 const xml=`<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="ALTITUDE" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${safe(name)}</name><trkseg>${trk}</trkseg></trk></gpx>`;
 downloadBlob(xml,'application/gpx+xml','altitude-track.gpx');
}
function downloadBlob(data,type,name){const a=document.createElement('a'),url=URL.createObjectURL(new Blob([data],{type}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function shareActivity(x){const payload={v:1,name:x.name,date:x.date,activityType:x.activityType,distanceKm:x.distanceKm,durationMs:x.durationMs,ascent:x.ascent,descent:x.descent,points:(x.points||[]).filter((_,i)=>i%Math.max(1,Math.ceil((x.points||[]).length/180))===0).slice(0,180).map(p=>({lat:+p.lat.toFixed(5),lon:+p.lon.toFixed(5),alt:p.alt,time:p.time}))};const bytes=new TextEncoder().encode(JSON.stringify(payload));let bin='';bytes.forEach(b=>bin+=String.fromCharCode(b));const encoded=btoa(bin).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');const u=new URL(location.href);u.search='';u.searchParams.set('activity',encoded);const text=`我完成了 ALTITUDE 戶外活動：${x.name}\n距離 ${Number(x.distanceKm||0).toFixed(2)} km · 爬升 ${x.ascent||0} m\n${u}`;if(navigator.share)navigator.share({title:'ALTITUDE 活動紀錄',text,url:String(u)}).catch(()=>{});else if(navigator.clipboard)navigator.clipboard.writeText(text).then(()=>alert('分享連結已複製'));else prompt('複製分享連結',String(u))}

function drawSpeedChart(){
 const c=$('speedChart');if(!c)return;const ctx=c.getContext('2d'),w=c.clientWidth||300,h=c.clientHeight||180,dpr=devicePixelRatio||1;
 c.width=w*dpr;c.height=h*dpr;ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
 const vals=rec.points.map(p=>Number.isFinite(p.speed)?Math.max(0,p.speed*3.6):null).filter(v=>v!==null);
 if(vals.length<2){$('speedChartEmpty').style.display='grid';return}
 $('speedChartEmpty').style.display='none';const hi=Math.max(5,...vals),xy=vals.map((v,i)=>({x:i/(vals.length-1)*w,y:h-12-v/hi*(h-24)}));
 ctx.strokeStyle='#ffffff16';for(let i=1;i<4;i++){ctx.beginPath();ctx.moveTo(0,h*i/4);ctx.lineTo(w,h*i/4);ctx.stroke()}
 ctx.beginPath();xy.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.lineTo(w,h);ctx.lineTo(0,h);ctx.closePath();const g=ctx.createLinearGradient(0,0,0,h);g.addColorStop(0,'#76d6a244');g.addColorStop(1,'#76d6a200');ctx.fillStyle=g;ctx.fill();
 ctx.beginPath();xy.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.strokeStyle='#76d6a2';ctx.lineWidth=2;ctx.stroke();
}
function downloadPoster(x){
 const c=document.createElement('canvas');c.width=1080;c.height=1350;const ctx=c.getContext('2d'),g=ctx.createLinearGradient(0,0,1080,1350);
 g.addColorStop(0,'#25313d');g.addColorStop(.55,'#101820');g.addColorStop(1,'#080a0d');ctx.fillStyle=g;ctx.fillRect(0,0,1080,1350);
 ctx.strokeStyle='#ff9b4533';ctx.lineWidth=2;for(let r=120;r<700;r+=95){ctx.beginPath();ctx.arc(920,250,r,0,Math.PI*2);ctx.stroke()}
 ctx.fillStyle='#ff9b45';ctx.font='bold 34px Arial';ctx.fillText('ALTITUDE / OUTDOOR EXPLORER',70,100);
 ctx.fillStyle='#f3f6f8';ctx.font='bold 72px Arial';ctx.fillText(String(x.name||'戶外活動').slice(0,22),70,245);
 ctx.fillStyle='#9aa6b4';ctx.font='28px Arial';ctx.fillText(String(x.date||''),70,310);
 const stats=[['DISTANCE',(Number(x.distanceKm)||0).toFixed(2)+' km'],['DURATION',fmtDuration(Number(x.durationMs)||0)],['ASCENT',Math.round(x.ascent||0)+' m'],['DESCENT',Math.round(x.descent||0)+' m'],['ACTIVITY',String(x.activityType||'Outdoor')],['GPS POINTS',String((x.points||[]).length)]];
 stats.forEach((s,i)=>{const col=i%2,row=Math.floor(i/2),xx=70+col*480,yy=410+row*205;ctx.fillStyle='#ffffff0c';ctx.fillRect(xx,yy,430,150);ctx.fillStyle='#9aa6b4';ctx.font='23px Arial';ctx.fillText(s[0],xx+25,yy+48);ctx.fillStyle='#f3f6f8';ctx.font='bold 42px Arial';ctx.fillText(s[1],xx+25,yy+108)});
 ctx.fillStyle='#ff9b45';ctx.font='bold 30px Arial';ctx.fillText('EXPLORE BEYOND ELEVATION.',70,1165);
 ctx.fillStyle='#8793a0';ctx.font='22px Arial';ctx.fillText('Shared with ALTITUDE',70,1220);
 const a=document.createElement('a');a.download='altitude-activity.png';a.href=c.toDataURL('image/png');a.click();
}

function renderSessions(){const a=readSessions();$('sessionCount').textContent=a.length+' 筆紀錄';const box=$('savedSessions');box.innerHTML='';if(!a.length){box.innerHTML='<div class="subtle">尚無活動紀錄</div>';return}a.slice().reverse().forEach((x,ri)=>{const idx=a.length-1-ri,card=document.createElement('div');card.className='activity-card';const dist=Number(x.distanceKm)||0,dur=Number(x.durationMs)||0;card.innerHTML=`<div class="activity-card-head"><div><strong>${safe(x.name||'戶外活動')}</strong><small>${safe(x.date||'日期未記錄')} · ${safe(x.activityType||'戶外探索')}</small></div><span class="tag">已儲存</span></div><div class="mini-stats"><div><b>${dist.toFixed(2)} km</b><span>距離</span></div><div><b>${fmtDuration(dur)}</b><span>時間</span></div><div><b>${Math.round(x.ascent||0)} m</b><span>爬升</span></div></div><div class="btn-row"><button class="btn" data-action="share">分享</button><button class="btn" data-action="gpx">GPX</button><button class="btn" data-action="delete">刪除</button></div>`;card.querySelector('[data-action=share]').onclick=()=>shareActivity(x);card.querySelector('[data-action=gpx]').onclick=()=>exportGpx(x.points,x.name);const posterBtn=card.querySelector('[data-action=poster]');if(posterBtn)posterBtn.onclick=()=>downloadPoster(x);card.querySelector('[data-action=delete]').onclick=()=>{if(confirm('確定刪除這筆活動？')){a.splice(idx,1);writeSessions(a)}};box.append(card)})}
function drawChart(id,points,emptyId){const c=$(id);if(!c)return;const ctx=c.getContext('2d'),w=c.clientWidth||300,h=c.clientHeight||180,dpr=devicePixelRatio||1;c.width=w*dpr;c.height=h*dpr;ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);const arr=(points||[]).filter(p=>Number.isFinite(p.alt));if(arr.length<2){if($(emptyId))$(emptyId).style.display='grid';return}if($(emptyId))$(emptyId).style.display='none';const vals=arr.map(p=>p.alt),lo=Math.min(...vals),hi=Math.max(...vals),span=Math.max(3,hi-lo),xy=vals.map((v,i)=>({x:i/(vals.length-1)*w,y:h-12-(v-lo)/span*(h-24)}));ctx.strokeStyle='#ffffff16';for(let i=1;i<4;i++){ctx.beginPath();ctx.moveTo(0,h*i/4);ctx.lineTo(w,h*i/4);ctx.stroke()}ctx.beginPath();xy.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.lineTo(w,h);ctx.lineTo(0,h);ctx.closePath();const g=ctx.createLinearGradient(0,0,0,h);g.addColorStop(0,'#ff9b4545');g.addColorStop(1,'#ff9b4500');ctx.fillStyle=g;ctx.fill();ctx.beginPath();xy.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.strokeStyle='#ff9b45';ctx.lineWidth=2;ctx.stroke()}
function renderAnalysis(){const a=readSessions(),sum=(k)=>a.reduce((s,x)=>s+(Number(x[k])||0),0),dist=sum('distanceKm'),asc=sum('ascent'),dur=sum('durationMs'),long=Math.max(0,...a.map(x=>Number(x.distanceKm)||0)),best=Math.max(0,...a.map(x=>{const h=(Number(x.durationMs)||0)/3600000;return h>0?(Number(x.distanceKm)||0)/h:0}));$('totalActivities').textContent=a.length;$('totalDistance').textContent=dist.toFixed(1);$('totalAscent').textContent=Math.round(asc);$('totalDuration').textContent=(dur/3600000).toFixed(1);$('longestDistance').textContent=long.toFixed(1);$('bestSpeed').textContent=best?best.toFixed(1):'—';const last=a.at(-1);drawChart('analysisChart',last?.points||[],'analysisEmpty')}
function exportBackup(){const payload={app:'ALTITUDE',version:BACKUP_VERSION,exportedAt:new Date().toISOString(),sessions:readSessions()};downloadBlob(JSON.stringify(payload,null,2),'application/json','altitude-backup.json')}
function importBackup(file){const reader=new FileReader();reader.onload=()=>{try{const data=JSON.parse(reader.result),arr=Array.isArray(data)?data:data.sessions;if(!Array.isArray(arr))throw Error('格式錯誤');const merged=readSessions();const ids=new Set(merged.map(x=>x.id));arr.forEach(x=>{if(x&&Array.isArray(x.points)&&!ids.has(x.id)){merged.push(x);ids.add(x.id)}});writeSessions(merged);alert(`還原完成，匯入 ${arr.length} 筆資料（重複紀錄已略過）。`)}catch(_){alert('無法讀取備份，請確認是 ALTITUDE JSON 備份。')}};reader.readAsText(file)}
function switchPage(name){
 const target=$('page-'+name);if(!target)return;
 document.querySelectorAll('.page').forEach(p=>p.classList.toggle('active',p===target));
 document.querySelectorAll('.nav button[data-page]').forEach(b=>{const active=b.dataset.page===name;b.classList.toggle('active',active);b.setAttribute('aria-current',active?'page':'false')});
 if(name==='map'&&map)setTimeout(()=>map.invalidateSize(),180);
 if(name==='analysis')renderAnalysis();if(name==='records')renderSessions();
 window.scrollTo({top:0,behavior:'smooth'});
}
// Delegated navigation: remains reliable even if page content is re-rendered.
document.addEventListener('click',e=>{const button=e.target.closest('.nav button[data-page]');if(!button)return;e.preventDefault();switchPage(button.dataset.page)});

$('startGps').onclick=startGps;$('enableCompass').onclick=startCompass;$('searchMountain').onclick=searchMountains;$('mountainQuery').addEventListener('keydown',e=>{if(e.key==='Enter')searchMountains()});
$('recenter').onclick=()=>{if(current&&map)map.setView([current.lat,current.lon],16);else alert('請先開始定位')};
$('toggleLayer').onclick=()=>{if(!map)return;const l=map._layersChoice;if(topo){map.removeLayer(l.terrain);l.street.addTo(map)}else{map.removeLayer(l.street);l.terrain.addTo(map)}topo=!topo};
$('refreshWeather').onclick=()=>current?fetchWeather(current.lat,current.lon,true):alert('請先取得定位');$('shareLocation').onclick=()=>{if(!current)return alert('請先定位');const t=`ALTITUDE 位置：${current.lat.toFixed(6)}, ${current.lon.toFixed(6)}\nhttps://www.google.com/maps?q=${current.lat},${current.lon}`;if(navigator.share)navigator.share({text:t}).catch(()=>{});else navigator.clipboard?.writeText(t).then(()=>alert('位置資訊已複製'))};
$('recordStart').onclick=beginRecord;$('recordPause').onclick=pauseRecord;$('recordResume').onclick=resumeRecord;$('recordFinish').onclick=finishRecord;$('clearCurrent').onclick=()=>{if(rec.state==='recording'||rec.state==='paused')return alert('請先結束活動');if(confirm('清除本次尚未儲存的活動數據？'))resetRecorder()};
$('exportCurrentGpx').onclick=()=>exportGpx(rec.points,rec.name);$('exportBackup').onclick=exportBackup;$('importBackup').onchange=e=>{if(e.target.files[0])importBackup(e.target.files[0]);e.target.value=''};$('exportAllGpx').onclick=()=>{const x=readSessions().at(-1);if(x)exportGpx(x.points,x.name);else alert('尚無活動紀錄')};
$('requestGps').onclick=()=>{if(!navigator.geolocation){$('permissionInfo').textContent='此瀏覽器不支援定位';return}navigator.geolocation.getCurrentPosition(()=>{$('permissionInfo').textContent='定位權限已允許，GPS 可使用。'},e=>{$('permissionInfo').textContent='定位狀態：'+({1:'權限被拒絕',2:'無法取得位置',3:'逾時'}[e.code]||e.message)},{enableHighAccuracy:true,timeout:10000})};
$('clearCacheInfo').onclick=()=>alert('離線快取僅包含網站外殼。地圖圖磚、山岳搜尋與天氣資料需要網路；GPS 背景記錄亦受 Android 與瀏覽器限制。');
$('profileDevice').textContent=/Android/i.test(navigator.userAgent)?'Android 裝置':/iPhone|iPad/i.test(navigator.userAgent)?'Apple 裝置':'其他裝置';
function showShared(){
 const encoded=new URLSearchParams(location.search).get('activity');if(!encoded)return;
 try{
  const b=encoded.replace(/-/g,'+').replace(/_/g,'/'),pad=b+'='.repeat((4-b.length%4)%4),raw=atob(pad),bytes=Uint8Array.from(raw,c=>c.charCodeAt(0)),x=JSON.parse(new TextDecoder().decode(bytes));
  if(!Array.isArray(x.points)||!x.points.length)throw Error();
  $('sharedActivityBanner').classList.remove('hidden');$('sharedName').textContent=x.name||'戶外活動';
  $('sharedMeta').textContent=`${x.date||''} · ${x.activityType||'戶外探索'}`;
  $('sharedDistance').textContent=Number(x.distanceKm||0).toFixed(2);$('sharedDuration').textContent=fmtDuration(Number(x.durationMs)||0);$('sharedAscent').textContent=Math.round(x.ascent||0);
  if(window.L){const m=L.map('sharedMap',{zoomControl:false,scrollWheelZoom:false,attributionControl:false});const pts=x.points.filter(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lon)).map(p=>[p.lat,p.lon]);if(pts.length){const line=L.polyline(pts,{color:'#ff9b45',weight:4}).addTo(m);m.fitBounds(line.getBounds(),{padding:[15,15]});if(pts.length===1)m.setView(pts[0],14)}}
  setTimeout(()=>$('sharedActivityBanner').scrollIntoView({behavior:'smooth',block:'start'}),200);
 }catch(_){alert('分享活動連結無法讀取或資料格式不完整。')}
}
initMap();renderSessions();renderAnalysis();resetRecorder();showShared();
if(window.ALTITUDE_SENSOR_ENGINE){const s=window.ALTITUDE_SENSOR_ENGINE.getSupport();$('deviceSupport').textContent=`${s.platform} · GPS ${s.geolocation?'可用':'不可用'} · 方向 API ${s.deviceOrientation?'可用':'不可用'}`;$('profileDevice').textContent=s.platform}
if('serviceWorker'in navigator&&location.protocol.startsWith('http'))navigator.serviceWorker.register('./sw.js').catch(()=>{});
window.addEventListener('resize',()=>{drawChart('elevationChart',rec.points,'chartEmpty');drawSpeedChart();const last=readSessions().at(-1);drawChart('analysisChart',last?.points||[],'analysisEmpty')});
})();