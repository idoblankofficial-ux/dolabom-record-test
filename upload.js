// 답변 영상을 돌아봄 비공개 저장소로 보내는 부분.
// 전용 링크의 # 뒤에 '올리기만 되는 허가'가 들어 있다. 보기·지우기는 할 수 없고 기간이 지나면 못 쓴다.
// 보내는 곳(ORIGIN, BUCKET)은 여기 고정한다. 링크를 바꿔도 다른 곳으로 영상을 보낼 수 없다.
(function(root){
'use strict';
var ORIGIN='https://kr.object.ncloudstorage.com', BUCKET='dolabom-speech-test', REGION='kr-standard';
var CLIPS=23, SLOTS=CLIPS+1, REPORT=CLIPS, SIG=32; // 질문 20 + 몸풀기 3, 마지막 칸은 촬영 기록
var RETRY_MS=[2000,6000,15000], STALL_MS=60000;

function bytes(b64){
  var s=atob(b64.replace(/-/g,'+').replace(/_/g,'/')),a=new Uint8Array(s.length);
  for(var i=0;i<s.length;i++)a[i]=s.charCodeAt(i);
  return a;
}
function hex(a){return Array.prototype.map.call(a,function(x){return x.toString(16).padStart(2,'0')}).join('')}
function stamp(d){return Date.UTC(+d.slice(0,4),+d.slice(4,6)-1,+d.slice(6,8),+d.slice(9,11),+d.slice(11,13),+d.slice(13,15))}

// 링크 형식: #u=1.<폴더>.<키 이름>.<발급 시각>.<유효 초>.<서명 24개>
function parse(hash){
  var m=/^#u=1\.([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{8,128})\.(\d{8}T\d{6}Z)\.(\d{1,6})\.([A-Za-z0-9_-]+)$/.exec(hash||'');
  if(!m)return null;
  var a;try{a=bytes(m[5])}catch(e){return null}
  if(a.length!==SLOTS*SIG)return null;
  var sigs=[];for(var i=0;i<SLOTS;i++)sigs.push(hex(a.subarray(i*SIG,(i+1)*SIG)));
  return {folder:m[1],key:m[2],date:m[3],expires:+m[4],sigs:sigs,until:stamp(m[3])+m[4]*1000};
}
function expired(t,now){return now>=t.until}
function name(slot){return slot===REPORT?'report.json':'q'+String(slot).padStart(2,'0')}
function url(t,slot){
  var cred=[t.key,t.date.slice(0,8),REGION,'s3','aws4_request'].join('/');
  return ORIGIN+'/'+BUCKET+'/shoots/'+t.folder+'/'+name(slot)+'?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential='+encodeURIComponent(cred)+
    '&X-Amz-Date='+t.date+'&X-Amz-Expires='+t.expires+'&X-Amz-SignedHeaders=host%3Bx-amz-acl&X-Amz-Signature='+t.sigs[slot];
}
// 한 번 보내기. 1분 동안 진행이 없으면 끊고 실패로 본다.
function putOnce(u,blob,onProgress){return new Promise(function(ok,no){
  var x=new XMLHttpRequest(),timer=0;
  function alive(){clearTimeout(timer);timer=setTimeout(function(){x.abort()},STALL_MS)}
  function fail(code){clearTimeout(timer);var e=new Error('전송 실패');e.status=code;no(e)}
  x.upload.onprogress=function(e){alive();onProgress(e.loaded)};
  x.upload.onload=alive;
  x.onload=function(){if(x.status>=200&&x.status<300){clearTimeout(timer);ok()}else fail(x.status)};
  x.onerror=x.onabort=function(){fail(0)};
  x.open('PUT',u);x.setRequestHeader('x-amz-acl','private');alive(); // 서명에 포함된 값. 공개로 바꾸면 저장소가 거절한다
  x.send(blob);
})}
function wait(ms){return new Promise(function(ok){setTimeout(ok,ms)})}
async function put(t,slot,blob,onProgress){
  for(var n=0;;n++){
    if(expired(t,Date.now())){var e=new Error('기간 지남');e.expired=true;throw e}
    try{return await putOnce(url(t,slot),blob,onProgress||function(){})}
    catch(x){if(n>=RETRY_MS.length||(x.status>=400&&x.status<500&&x.status!==408&&x.status!==429))throw x;await wait(RETRY_MS[n])}
  }
}
root.DolabomUpload={parse:parse,expired:expired,url:url,name:name,put:put,CLIPS:CLIPS,REPORT:REPORT};
})(typeof window==='undefined'?globalThis:window);
