// ===== Envio de arquivo (PDF/DOCX/TXT) + montagem pelo Claude + ajuste automático para 1 página =====
const W_NS='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
function isTok(t){ return isChord(t)||EXTRA_RE.test(t); }
function lineIsChords(ws){ const t=ws.map(w=>w.s).filter(s=>s!=='('&&s!==')'); return t.some(isChord) && t.every(isTok); }
function lyricOf(ws){ let txt=''; const spans=[]; for(const w of ws){ if(txt) txt+=' '; spans.push({st:txt.length,w}); txt+=w.s; } return {txt,spans}; }
function idxAt(x,spans,txt){
  for(const {st,w} of spans){ if(x>=w.x-1 && x<w.x2){ const f=(x-w.x)/Math.max(0.01,w.x2-w.x); return st+Math.max(0,Math.min(w.s.length-1,Math.round(f*w.s.length))); } }
  const last=spans[spans.length-1];
  if(x>=last.w.x2){ const cw=(last.w.x2-last.w.x)/Math.max(1,last.w.s.length); return txt.length+1+Math.round((x-last.w.x2)/Math.max(0.5,cw)); }
  for(const {st,w} of spans) if(x<w.x) return st;
  return txt.length;
}
function layoutToText(lines){
  const out=[];
  for(let i=0;i<lines.length;i++){
    const L=lines[i];
    if(L.gap||!L.words||!L.words.length){ out.push(''); continue; }
    const ws=L.words;
    if(ws[0].s.startsWith('[')){ out.push(ws.map(w=>w.s).join(' ')); continue; }
    if(lineIsChords(ws)){
      const N=lines[i+1];
      const cw=ws.filter(w=>w.s!=='('&&w.s!==')');
      if(N && N.words && N.words.length && !lineIsChords(N.words) && !N.words[0].s.startsWith('[')){
        const {txt,spans}=lyricOf(N.words); let line='';
        const idx=cw.map(w=>[idxAt(w.x,spans,txt),w.s]).sort((a,b)=>a[0]-b[0]);
        for(const [ix,n] of idx){ const p=line?Math.max(ix,line.length+1):ix; line=line.padEnd(p)+n; }
        out.push(line, txt); i++; continue;
      }
      out.push(cw.map(w=>w.s).join('  ')); continue;
    }
    out.push(lyricOf(ws).txt);
  }
  return out.join('\n').replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim();
}
function groupByY(words, tol){
  tol=tol||2.5; const lines=[]; words.sort((a,b)=>a.y-b.y||a.x-b.x);
  for(const w of words){ const L=lines.find(l=>Math.abs(l.y-w.y)<=tol); if(L) L.words.push(w); else lines.push({y:w.y, words:[w]}); }
  lines.sort((a,b)=>a.y-b.y); for(const l of lines) l.words.sort((a,b)=>a.x-b.x);
  return lines;
}
function withGaps(lines){
  if(!lines.length) return [];
  const d=[]; for(let i=1;i<lines.length;i++) d.push(lines[i].y-lines[i-1].y);
  const med=d.length?[...d].sort((a,b)=>a-b)[Math.floor(d.length/2)]:12;
  const out=[lines[0]]; for(let i=1;i<lines.length;i++){ if(lines[i].y-lines[i-1].y>med*1.6) out.push({gap:true}); out.push(lines[i]); }
  return out;
}
async function pdfToText(buf){
  const lib=window.pdfjsLib; if(!lib) throw new Error('Leitor de PDF não carregou.');
  const doc=await lib.getDocument({data:new Uint8Array(buf.slice(0))}).promise; const all=[];
  for(let p=1;p<=doc.numPages;p++){
    const page=await doc.getPage(p); const vp=page.getViewport({scale:1}); const tc=await page.getTextContent();
    const words=[];
    for(const it of tc.items){ if(!it.str||!it.str.trim()) continue; const x0=it.transform[4], y=vp.height-it.transform[5]; const cw=(it.width||0)/Math.max(1,it.str.length);
      const re=/\S+/g; let m; while((m=re.exec(it.str))) words.push({s:m[0], x:x0+m.index*cw, x2:x0+(m.index+m[0].length)*cw, y}); }
    all.push(...pageLines(words, vp.width, 1, p===1?vp.height:1));
  }
  return layoutToText(all);
}
// palavras de uma página -> linhas em ordem de leitura (1 ou 2 colunas); k = escala (pt por unidade)
function pageLines(words, width, k, height){
  const lines=groupByY(words, k===1?2.5:5*k); const mid=width/2;
  // 2 colunas: há frases (3+ palavras) começando depois do meio da página
  const phraseRight=lines.filter(l=>{ const r=l.words.filter(w=>w.x>=mid-2*k); return r.length>=3 && r.some(w=>!isChord(w.s)); }).length;
  const twoCol=phraseRight>=2 || words.filter(w=>w.x>=mid-2*k).length > words.length*0.2;
  if(!twoCol) return [...withGaps(lines), {gap:true}];
  const L=[],R=[];
  for(const line of lines){
    const lw=line.words.filter(w=>w.x<mid-2*k), rw=line.words.filter(w=>w.x>=mid-2*k);
    if(lw.length && rw.length && (!height || line.y<height*0.22)){ const a=lw[lw.length-1], b=rw[0]; if(b.x-a.x2<12*k && a.x2>mid-60*k){ L.push({y:line.y, words:line.words}); continue; } }
    if(lw.length) L.push({y:line.y, words:lw}); if(rw.length) R.push({y:line.y, words:rw});
  }
  return [...withGaps(L), ...withGaps(R)];
}
// ---- OCR (PDF salvo como imagem), sem IA: Tesseract rodando no navegador
function loadScript(src){ return new Promise((ok,no)=>{ const s=document.createElement('script'); s.src=src; s.onload=ok; s.onerror=()=>no(new Error('não carregou '+src)); document.head.appendChild(s); }); }
const OCR_FIX=[[/^([A-G])[ée&£€8$tfil#]{1,3}(?=m|M|7|9|2|4|6|\/|\(|sus|add|dim|$)/,'$1#'],[/^([A-G]#?m)\?$/,'$17'],[/^([A-G]#?m?)[Oo]$/,'$19'],[/^([A-G]#?)(m)?[Il|]$/,'$1$27']];
function fixChordTok(t){
  let s=t.replace(/[‘’'`´,.:;]+$/,'').replace(/^[‘’'`´]+/,'');
  const par=/^\(.*\)$/.test(s); if(par) s=s.slice(1,-1);
  s=s.replace(/^\(/,'').replace(/\)$/,'');
  s=s.replace(/^[0-9](?=[A-G])/,'');                       // 6G9 -> G9
  s=s.replace(/^([a-g])(?=$|m|7|9|\/|#)/,c=>c.toUpperCase()); // c -> C
  s=s.replace(/^([A-G])\1$/,'$1');                          // GG -> G
  s=s.replace(/^([A-G][#b]?)n(?=\d|$|\/)/,'$1m');           // Bn7 -> Bm7
  s=s.replace(/^([A-G][#b]?m)M7$/,'$17');                   // BmM7 -> Bm7
  // números lidos como letras: AN, A1I1 -> A11 ; AT -> A7
  s=s.replace(/^([A-G][#b]?m?)([1IlN|T]{1,4})$/,(m0,r,d)=>{ let x=d.replace(/N/g,'11').replace(/[Il|]/g,'1').replace(/T/g,'7'); x=x.replace(/1{3,}/g,'11'); return r+x; });
  for(const [re,rep] of OCR_FIX) s=s.replace(re,rep);
  s=s.replace(/\/([A-G])[ée&£€]/,'/$1#');
  return par?'('+s+')':s;
}
function ocrFixLine(ws){
  // linha de acordes lida por OCR: corrige # e números trocados se a maioria parecer acorde
  const split=[]; for(const w of ws){ const m=w.s.match(/^\(?([A-G][#b]?)([A-G][#b]?)\)?$/); if(m){ const mid=(w.x+w.x2)/2; split.push({...w,s:m[1],x2:mid},{...w,s:m[2],x:mid}); } else split.push(w); }
  const fixed=split.map(w=>({...w, s:fixChordTok(w.s)}));
  const ok=fixed.filter(w=>isChord(w.s)||EXTRA_RE.test(w.s)).length;
  return ok>=Math.max(1,Math.ceil(fixed.length*0.6)) ? fixed.filter(w=>isChord(w.s)||EXTRA_RE.test(w.s)) : ws;
}
async function ocrPdfToText(buf, onProg){
  const base=window.OCR_BASE||'ocr/';
  if(!window.Tesseract) await loadScript(base+'tesseract.min.js');
  const doc=await window.pdfjsLib.getDocument({data:new Uint8Array(buf.slice(0))}).promise;
  const worker=await Tesseract.createWorker('por',1,{workerPath:base+'worker.min.js', corePath:base, langPath:base, gzip:true, workerBlobURL:false,
    logger:m=>{ if(m.status==='recognizing text' && onProg) onProg(m.progress); }});
  await worker.setParameters({tessedit_pageseg_mode:'4', preserve_interword_spaces:'1'});
  const all=[]; const S=3;
  try{
    for(let p=1;p<=Math.min(doc.numPages,6);p++){
      if(onProg) onProg(0, p, doc.numPages);
      const page=await doc.getPage(p); const vp=page.getViewport({scale:S});
      const cv=document.createElement('canvas'); cv.width=vp.width; cv.height=vp.height;
      const ctx=cv.getContext('2d'); ctx.fillStyle='#fff'; ctx.fillRect(0,0,cv.width,cv.height);
      await page.render({canvasContext:ctx, viewport:vp}).promise;
      const {data}=await worker.recognize(cv,{}, {blocks:true, text:false});
      const words=[];
      for(const b of (data.blocks||[])) for(const pa of b.paragraphs) for(const ln of pa.lines) for(const w of ln.words){
        const t=(w.text||'').trim(); if(!t || w.confidence<20) continue;
        words.push({s:t, x:w.bbox.x0, x2:w.bbox.x1, y:(w.bbox.y0+w.bbox.y1)/2});
      }
      const lines=pageLines(words, vp.width, S, p===1?vp.height:1);
      for(const L of lines) if(L.words) L.words=ocrFixLine(L.words);
      all.push(...lines);
    }
  } finally { await worker.terminate(); }
  return layoutToText(all);
}
async function pdfToImages(buf, maxPages){
  const lib=window.pdfjsLib; const doc=await lib.getDocument({data:new Uint8Array(buf.slice(0))}).promise; const out=[];
  for(let p=1;p<=Math.min(doc.numPages,maxPages||5);p++){
    const page=await doc.getPage(p); const vp=page.getViewport({scale:2});
    const cv=document.createElement('canvas'); cv.width=vp.width; cv.height=vp.height;
    const ctx=cv.getContext('2d'); ctx.fillStyle='#fff'; ctx.fillRect(0,0,cv.width,cv.height);
    await page.render({canvasContext:ctx, viewport:vp}).promise;
    out.push(await new Promise(ok=>cv.toBlob(ok,'image/jpeg',0.9)));
  }
  return out;
}
async function docxToText(buf){
  if(!window.JSZip) throw new Error('Leitor de DOCX não carregou.');
  const zip=await JSZip.loadAsync(buf); const f=zip.file('word/document.xml'); if(!f) throw new Error('DOCX sem conteúdo.');
  const dom=new DOMParser().parseFromString(await f.async('string'),'application/xml');
  const lines=[];
  for(const p of dom.getElementsByTagNameNS(W_NS,'p')){
    const segs=[[]];
    for(const r of p.getElementsByTagNameNS(W_NS,'r')){
      const rp=r.getElementsByTagNameNS(W_NS,'rPr')[0];
      const bEl=rp&&rp.getElementsByTagNameNS(W_NS,'b')[0]; const bv=bEl&&(bEl.getAttributeNS(W_NS,'val')||bEl.getAttribute('w:val')||'');
      const b=!!bEl && !/^(0|false)$/i.test(bv);
      const szEl=rp&&rp.getElementsByTagNameNS(W_NS,'sz')[0]; const sz=szEl?(+(szEl.getAttributeNS(W_NS,'val')||szEl.getAttribute('w:val'))||24)/2:12;
      for(const ch of r.childNodes){ const n=ch.localName;
        if(n==='t') segs[segs.length-1].push({t:ch.textContent,b,sz});
        else if(n==='tab') segs[segs.length-1].push({t:'    ',b,sz});
        else if(n==='br'||n==='cr') segs.push([]); }
    }
    for(const seg of segs){
      let x=0; const words=[];
      for(const run of seg){ const re=/\S+|\s+/g; let m; while((m=re.exec(run.t))){ const w=measure(m[0],run.b,run.sz); if(m[0].trim()) words.push({s:m[0],x,x2:x+w}); x+=w; } }
      const merged=[]; for(const w of words){ const pv=merged[merged.length-1]; if(pv && Math.abs(w.x-pv.x2)<0.01){ pv.s+=w.s; pv.x2=w.x2; } else merged.push({...w}); }
      lines.push(merged.length?{words:merged}:{gap:true});
    }
  }
  return layoutToText(lines);
}

const AI_RULES=`Você vai montar uma cifra de louvor no padrão de um ministro de louvor e devolver SOMENTE um JSON.

O padrão (o app cuida da formatação visual; você decide a estrutura):
- Tudo em 1 página, 2 colunas. Cada parte diferente da música é escrita UMA vez só.
- O refrão (kind "refrao") sai em negrito e recuado.
- Quando uma parte já escrita volta igual, NÃO escreva de novo: use um item "volta" apontando para ela, com a contagem.
- Partes iguais em sequência viram uma só com "count" (ex.: refrão 2x, ponte 4x). Estrofes iguais dentro da mesma seção também.
- Letra igual com acordes um pouco diferentes (uma inversão, um acorde trocado): escreva uma vez e explique em "note" (ex.: "Na 4ª vez: A/C# e B4"). Se a harmonia muda bastante, escreva por extenso de novo.
- Instruções de arranjo do original (volta ao início, riff, só vozes, banda entra, 1ª/2ª vez, repete) viram itens "aviso" na posição certa, texto em MAIÚSCULAS, com números de vez/repetição em vermelho (red:true). Um aviso que complementa a volta logo acima pode ter "attach":true.
- Verso repetido logo em seguida com o MESMO acorde: escreva só uma vez a linha e repita-a (o app pinta a repetição de vermelho). Se o acorde muda, mantenha as duas linhas com seus acordes.
- Partes só de acordes (intro no meio, solo, interlúdio, final) são blocks com kind "inst" ou "final" e linhas só de acordes (text vazio). A intro do começo vai no campo "intro".
- Remova tudo que não é cifra: site, "Composição de", afinação, tablaturas, rodapés, números de página, texto cortado de cabeçalho. Se houver capotraste, ponha em "capo" (ex.: "Capo na 3ª casa").
- Linhas de letra com no máximo 32 caracteres (no refrão, 28, porque é negrito recuado). Se passar, quebre num ponto natural e coloque cada acorde na linha certa. Pode juntar dois versos bem curtos numa linha se couber.
- "name" em MAIÚSCULAS: "REFRÃO", "PRÉ-REFRÃO"; pontes e partes especiais pelas primeiras palavras marcantes (ex.: "ABALE", "A TERRA CLAMA"); estrofe pelas 2 primeiras palavras (ex.: "SOBRE O").
- Não transponha: acordes exatamente como no original. Na string "chords" cada acorde começa na MESMA coluna do caractere da letra em que ele entra, como na cifra extraída (só espaços).
- "end": o acorde final da música. Notas curtas (até 32 caracteres).

Formato (exemplo):
{"title":"Toma o Teu Lugar","artist":"Paulo César Baruk","capo":"","intro":"C G Dm F","end":"C",
 "items":[
  {"type":"block","kind":"estrofe","name":"VENHO HOJE","count":1,"note":"","lines":[{"chords":"C                   G","text":"Venho hoje derramar"},{"chords":"","text":"Eis a minha entrega"}]},
  {"type":"block","kind":"refrao","name":"REFRÃO","count":1,"note":"","lines":[{"chords":"C        G","text":"Toma o Teu lugar"}]},
  {"type":"aviso","lines":[[{"t":"(1ª) ","red":true},{"t":"VOLTA AO INÍCIO"}],[{"t":"(2ª) ","red":true},{"t":"RIFF GUITARRA"}]]},
  {"type":"block","kind":"inst","name":"","count":1,"note":"","lines":[{"chords":"C G Dm F","text":""}]},
  {"type":"volta","ref":1,"count":2,"note":""}
 ]}
"ref" é o índice (a partir de 0) em "items" do block que volta. "intro" vazio se não houver.`;

function applyAI(j){
  const items=[]; const ids=[];
  (j.items||[]).forEach((x,i)=>{ const id=++_id; ids[i]=id;
    if(x.type==='block'){
      const lines=[];
      for(const l of (x.lines||[])){ const ch=String(l.chords||'').replace(/\t/g,'    '); const tx=String(l.text||'').replace(/\s+$/,'');
        const toks=tokens(ch).filter(t=>isChord(t.t)).map(t=>({pos:t.pos,name:/^\(.*\)$/.test(t.t)?t.t:stripParens(t.t)}));
        if(!tx.trim()){ if(toks.length) lines.push({type:'chords',items:toks,extra:''}); else lines.push({type:'gap'}); }
        else lines.push({type:'lyric',text:tx,chords:toks}); }
      const kind=['estrofe','refrao','pre','ponte','inst','final'].includes(x.kind)?x.kind:'estrofe';
      items.push({id,mode:'full',sec:{lines,label:'',kind},sig:'ai'+id,kind,name:String(x.name||'').toUpperCase(),count:Math.max(1,parseInt(x.count)||1),note:String(x.note||'')});
    } else if(x.type==='volta'){ items.push({id,mode:'marker',refIdx:x.ref,count:Math.max(1,parseInt(x.count)||1),note:String(x.note||'')}); }
    else if(x.type==='aviso'){ items.push({id,mode:'aviso',attach:!!x.attach,lines:(x.lines||[]).map(l=>(Array.isArray(l)?l:[{t:String(l)}]).map(s=>({t:String(s.t??s),red:!!s.red})))}); }
  });
  for(const it of items) if(it.mode==='marker'){ it.ref=ids[it.refIdx]; delete it.refIdx; }
  st.items=items.filter(it=>it.mode!=='marker'||items.some(r=>r.id===it.ref&&r.mode==='full'));
  st.autoTitle=j.title||''; st.autoArtist=[j.artist,j.capo].filter(Boolean).join(' · ');
  $('title').value=st.autoTitle; $('artist').value=st.autoArtist;
  st.intro=j.intro||''; $('introI').value=st.intro; $('endc').value=j.end||'';
  const fc=(st.items.find(i=>i.mode==='full')||{sec:{lines:[]}}).sec.lines.find(l=>(l.chords&&l.chords.length)||(l.items&&l.items.length));
  st.baseKey=rootKey((st.intro||'').split(/\s+/).find(t=>isChord(t)) || (fc?(fc.chords||fc.items)[0].name:''));
  st.semis=0; renderItems();
}
const FITS=[[14,1440,276],[14,1134,276],[14,720,276],[14,720,240],[13,720,240],[13,720,240,1],[12,720,240],[12,720,240,1],[11,720,240,1]];
function autoFit(){
  // escolhe a combinação que cabe com menos linhas quebradas, sem diminuir muito a fonte
  let pick=null, best=1e9;
  for(const f of FITS){ [st.fontPt,st.mg,st.line]=f; st.joinShort=!!f[3]; const r=render(); if(r.over) continue;
    const score=r.splits+(14-f[0])*2.5+(f[3]?0.5:0)+r.wide*3; if(score<best-1e-9){ best=score; pick=f; } if(r.splits===0 && !r.wide) break; }
  if(!pick) pick=FITS[FITS.length-1];
  [st.fontPt,st.mg,st.line]=pick; st.joinShort=!!pick[3]; $('fs').value=pick[0]; $('mg').value=pick[1]; $('ls').value=pick[2];
  const r=render();
  const mgTxt={1440:'margens normais',1134:'margens de 2 cm',720:'margens de 1,27 cm'}[pick[1]];
  return `fonte ${pick[0]}, ${mgTxt}${pick[2]===240?', espaçamento simples':''}`+(r.over?' (ainda passou de 1 página)':'');
}

let sampleFn=null, aiCtl=null;
function aiStatus(html, busy){ $('aiStatus').innerHTML=html; $('aiStatus').className='ai'+(busy?' busy':''); $('bStop').hidden=!busy; }
async function montar(text){
  st.raw=text; $('raw').value=text; reparse();
  if(!sampleFn){ const r=autoFit(); aiStatus(window.CIFRA_WEB?`Pronto: montado e ajustado para 1 página (${r}). Confira a prévia e baixe.`:`Montado pelo leitor automático (${r}). Para o Claude montar, abra o app no claude.ai.`); return; }
  aiCtl=window.AbortController?new AbortController():null;
  aiStatus('O Claude está montando a cifra no padrão… costuma levar de 20 s a 1 min.', true);
  const obs=$('obs').value.trim();
  const prompt=AI_RULES+'\n\nObservações do usuário: '+(obs||'nenhuma')+'\n\nCIFRA EXTRAÍDA (a posição de cada acorde é a coluna do caractere da letra logo abaixo):\n<<<\n'+text.slice(0,60000)+'\n>>>';
  try{
    const j=await sampleFn.json(prompt,{modelTier:'default', signal:aiCtl?aiCtl.signal:undefined, onText:()=>aiStatus('O Claude está escrevendo a cifra…', true)});
    if(!j||!Array.isArray(j.items)) throw {code:'invalid_json'};
    applyAI(j); const r=autoFit();
    aiStatus(`Pronto: montado pelo Claude e ajustado para 1 página (${r}). Confira a prévia e baixe.`);
  }catch(e){
    const c=e&&e.code; const r=autoFit();
    const msg={cancelled:'Montagem cancelada.', not_granted:'O app não tem permissão para usar o Claude.', rate_limited:'Limite de uso atingido, tente mais tarde.', invalid_json:'O Claude não devolveu a cifra no formato certo. Tente de novo.', no_key:'Sem chave da API do Claude:', bad_key:'A chave da API foi recusada:'}[c]||'Não deu para falar com o Claude agora.';
    aiStatus(`${msg} Mostrando a montagem automática (${r}).`);
    if(c==='not_granted'||c==='sampling_disabled') sampleFn=null;
    if(c==='no_key') aiStatus(`Montado pelo leitor automático (${r}). Para o Claude montar, coloque a chave da API em “Claude (opcional)”.`);
  }
}
function readBuf(f){ return f.arrayBuffer?f.arrayBuffer():new Promise((ok,no)=>{ const r=new FileReader(); r.onload=()=>ok(r.result); r.onerror=()=>no(r.error); r.readAsArrayBuffer(f); }); }
async function montarImagens(imgs){
  aiCtl=window.AbortController?new AbortController():null;
  aiStatus('O Claude está lendo as páginas e montando a cifra… pode levar 1 a 2 min.', true);
  const obs=$('obs').value.trim();
  const prompt=AI_RULES+'\n\nObservações do usuário: '+(obs||'nenhuma')+'\n\nA CIFRA ESTÁ NAS IMAGENS ANEXADAS (páginas do PDF, em ordem; podem ter 2 colunas por página: leia a coluna da esquerda inteira e depois a da direita). Os acordes ficam na linha de cima, sobre a sílaba em que entram: na string "chords", coloque cada acorde na coluna do caractere da letra em que ele cai. Leia com cuidado sustenidos (#), bemóis (b) e baixos (/).';
  try{
    const j=await sampleFn.json(prompt,{modelTier:'default', images:imgs, signal:aiCtl?aiCtl.signal:undefined, onText:()=>aiStatus('O Claude está escrevendo a cifra…', true)});
    if(!j||!Array.isArray(j.items)) throw {code:'invalid_json'};
    applyAI(j); const r=autoFit();
    aiStatus(`Pronto: o Claude leu as páginas e montou a cifra (${r}). Confira os acordes na prévia.`);
  }catch(e){
    const c=e&&e.code;
    const msg={cancelled:'Montagem cancelada.', not_granted:'O app não tem permissão para usar o Claude.', rate_limited:'Limite de uso atingido, tente mais tarde.', images_unavailable:'Esta versão não consegue mandar imagens ao Claude.', image_rejected:'As páginas não foram aceitas como imagem.', no_key:'Sem chave da API do Claude.', bad_key:'A chave da API foi recusada.'}[c]||'Não deu para o Claude ler as páginas agora.';
    aiStatus(msg+' Esse PDF é uma imagem: mande no chat do Claude que eu monto.');
  }
}
async function handleFile(f){
  aiStatus('Lendo '+esc(f.name)+'…', true);
  try{
    const buf=await readBuf(f); const n=f.name.toLowerCase(); let text;
    if(n.endsWith('.pdf')) text=await pdfToText(buf);
    else if(n.endsWith('.docx')) text=await docxToText(buf);
    else text=new TextDecoder().decode(buf);
    if(!text.trim() && n.endsWith('.pdf') && !sampleFn){
      // PDF que é só imagem: leitura por OCR no próprio navegador (sem IA)
      $('title').value=''; $('artist').value=''; $('endc').value='';
      aiStatus('Este PDF foi salvo como imagem. Lendo as páginas por reconhecimento de texto (OCR)… pode levar até 1 minuto.', true);
      let pg=1, tot=1;
      const t2=await ocrPdfToText(buf,(prog,p,t)=>{ if(p){ pg=p; tot=t; } aiStatus(`Lendo a página ${pg} de ${tot} por OCR… ${Math.round((prog||0)*100)}%`, true); });
      if(!t2.trim()) throw new Error('não consegui reconhecer texto nas páginas desse PDF.');
      st.raw=t2; $('raw').value=t2; reparse(); const r=autoFit();
      $('manual').open=true;
      aiStatus(`<b style="color:var(--warn)">PDF em imagem:</b> li as páginas por OCR e montei (${r}). Pode haver pequenos erros pontuais, como um acorde ou uma palavra trocada. Confira a prévia e, se precisar, corrija no texto lido abaixo: a cifra se refaz na hora.`);
      return;
    }
    if(!text.trim() && n.endsWith('.pdf')){
      // PDF que é só imagem (ex.: impresso como imagem): o Claude lê as páginas
      if(!sampleFn) throw new Error(window.CIFRA_WEB?'esse PDF foi salvo como imagem (não tem texto dentro). Use um PDF com texto, um .docx ou cole a cifra no campo de texto.':'esse PDF é só uma imagem, sem texto. O leitor offline não lê imagens; abra o app pelo Claude (ou coloque a chave da API) ou mande o PDF no chat.');
      $('title').value=''; $('artist').value=''; $('endc').value='';
      aiStatus('Esse PDF é uma imagem: preparando as páginas para o Claude ler…', true);
      const imgs=await pdfToImages(buf, 5);
      await montarImagens(imgs); return;
    }
    if(!text.trim()) throw new Error('não encontrei texto no arquivo.');
    $('title').value=''; $('artist').value=''; $('endc').value='';
    await montar(text);
  }catch(e){ aiStatus('Não consegui ler o arquivo: '+esc(e.message||String(e))); }
}
$('file').onchange=e=>{ const f=e.target.files[0]; if(f) handleFile(f); e.target.value=''; };
$('bFile').onclick=()=>$('file').click();
$('bAI').onclick=()=>{ const t=$('raw').value; if(t.trim()) montar(t); };
$('bStop').onclick=()=>aiCtl&&aiCtl.abort();
const drop=$('drop');
['dragover','dragenter'].forEach(ev=>drop.addEventListener(ev,e=>{e.preventDefault(); drop.classList.add('over');}));
['dragleave','drop'].forEach(ev=>drop.addEventListener(ev,e=>{e.preventDefault(); drop.classList.remove('over');}));
drop.addEventListener('drop',e=>{ const f=e.dataTransfer.files[0]; if(f) handleFile(f); });
(async()=>{ try{ if(window.claude&&claude.use) sampleFn=await claude.use('sample'); }catch(e){} })();
