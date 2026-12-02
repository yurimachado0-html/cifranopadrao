// ===== Versão independente (fora do claude.ai): download normal e Claude pela chave da API =====
(function(){
  var DOCX='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  function getKey(){ try{ return localStorage.getItem('anthropic_key')||''; }catch(e){ return ''; } }
  function save(o){
    var blob=new Blob([o.data],{type:DOCX}); var url=URL.createObjectURL(blob); var a=document.createElement('a');
    if('download' in a){ a.href=url; a.download=o.filename; document.body.appendChild(a); a.click(); a.parentNode.removeChild(a); }
    else window.open(url,'_blank');
    setTimeout(function(){ URL.revokeObjectURL(url); },60000);
    return Promise.resolve({status:'saved'});
  }
  function parseJSON(t){
    try{ return JSON.parse(t); }catch(e){}
    var m=t.match(/```(?:json)?\s*([\s\S]*?)```/); if(m){ try{ return JSON.parse(m[1]); }catch(e){} }
    var a=t.indexOf('{'), b=t.lastIndexOf('}'); if(a>=0&&b>a){ try{ return JSON.parse(t.slice(a,b+1)); }catch(e){} }
    throw {code:'invalid_json'};
  }
  function sample(){ return Promise.reject({code:'unavailable'}); }
  sample.json=function(prompt,opts){
    opts=opts||{}; var key=getKey(); if(!key) return Promise.reject({code:'no_key'});
    var imgs=opts.images?Array.prototype.slice.call(opts.images):[];
    function b64(blob){ return new Promise(function(ok,no){ var r=new FileReader(); r.onload=function(){ ok(String(r.result).split(',')[1]); }; r.onerror=no; r.readAsDataURL(blob); }); }
    return Promise.all(imgs.map(b64)).then(function(list){
    var content=list.map(function(d){ return {type:'image',source:{type:'base64',media_type:'image/jpeg',data:d}}; });
    content.push({type:'text',text:prompt+'\n\nResponda apenas com o JSON, sem texto antes ou depois.'});
    return fetch('https://api.anthropic.com/v1/messages',{method:'POST', signal:opts.signal,
      headers:{'content-type':'application/json','x-api-key':key,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'},
      body:JSON.stringify({model:'claude-sonnet-5-5',max_tokens:16000,messages:[{role:'user',content:content}]})
    }); }).then(function(r){
      if(!r.ok) return r.text().then(function(t){ throw {code:r.status===401||r.status===403?'bad_key':r.status===429||r.status===529?'rate_limited':'upstream_error', message:t}; });
      return r.json();
    }).then(function(j){
      var text=(j.content||[]).filter(function(c){return c.type==='text';}).map(function(c){return c.text;}).join('');
      return parseJSON(text);
    }).catch(function(e){ if(e&&e.name==='AbortError') throw {code:'cancelled'}; throw e; });
  };
  window.claude={use:function(n){ return Promise.resolve(n==='downloads'?{save:save}:n==='sample'?sample:null); }};
  window.addEventListener('DOMContentLoaded',function(){
    var k=document.getElementById('apiKey'), b=document.getElementById('bKey'), s=document.getElementById('keyMsg');
    if(!k) return; k.value=getKey(); s.textContent=getKey()?'Chave salva neste aparelho.':'';
    b.onclick=function(){ try{ if(k.value.trim()) localStorage.setItem('anthropic_key',k.value.trim()); else localStorage.removeItem('anthropic_key'); s.textContent=k.value.trim()?'Chave salva neste aparelho.':'Chave removida.'; }catch(e){ s.textContent='Este navegador não deixou salvar.'; } };
  });
})();
