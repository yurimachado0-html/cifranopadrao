// ===== Núcleo: leitura da cifra, estrutura, transposição, montagem e .docx =====
const SHARPS = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
const FLATS  = ['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];
const NOTE_IDX = {C:0,'B#':0,'C#':1,Db:1,D:2,'D#':3,Eb:3,E:4,Fb:4,F:5,'E#':5,'F#':6,Gb:6,G:7,'G#':8,Ab:8,A:9,'A#':10,Bb:10,B:11,Cb:11};
const CHORD_RE = /^[A-G][#b]?(?:maj|min|m|M|dim|aug|sus|add|[0-9]|[b#+\-º°ø])*(?:\([^)\s]*\))?(?:\/[A-G][#b]?)?$/;
const EXTRA_RE = /^(\(?\d+\s*x\)?|\(?x\s*\d+\)?|\|+|-+|\.+|\(|\)|N\.?C\.?|%|\/|:|→|>)$/i;
const SECTION_WORDS = /^(intro(?:du[cç][aã]o)?|refr[aã]o|coro|chorus|pr[eé][- ]?(?:refr[aã]o|coro)|ponte|bridge|final|outro|solo|interl[uú]dio|instrumental|verso|estrofe|verse|parte|(?:primeira|segunda|terceira|quarta|quinta|1ª|2ª|3ª|4ª|5ª|1a|2a|3a|4a)\s+parte|tag|vamp|riff|passagem)\b/i;

function stripParens(t){
  const bal=s=>(s.match(/\(/g)||[]).length-(s.match(/\)/g)||[]).length;
  if(t.startsWith('(') && t.endsWith(')') && bal(t.slice(1,-1))===0) t=t.slice(1,-1);
  while(t.startsWith('(') && bal(t)>0) t=t.slice(1);
  while(t.endsWith(')') && bal(t)<0) t=t.slice(0,-1);
  return t; }
function isChord(t){ return CHORD_RE.test(stripParens(t)) && /[A-G]/.test(t[0] === '(' ? t[1] : t[0]); }
function tokens(line){ const out=[]; const re=/\S+/g; let m; while((m=re.exec(line))) out.push({t:m[0], pos:m.index}); return out; }
function isChordLine(line){
  const tk = tokens(line); if(!tk.length) return false;
  let n=0; for(const x of tk){ if(isChord(x.t)) n++; else if(!EXTRA_RE.test(x.t)) return false; }
  return n>0;
}
function chordItems(line){ // [{pos,name}] + extra text
  const items=[]; const extra=[];
  for(const x of tokens(line)){
    if(isChord(x.t)) items.push({pos:x.pos, name:stripParens(x.t)});
    else if(/\d\s*x|x\s*\d/i.test(x.t)) extra.push(x.t.replace(/[()]/g,'').replace(/^x\s*(\d+)$/i,'$1x'));
  }
  return {items, extra: extra.join(' ')};
}
function isTabLine(line){ const t=line.trim(); return /^[eBGDAEbgda]\s*[|:]/.test(t) && /-{3,}/.test(t) || /^\|?[-0-9hpbr\/\\~|]{8,}$/.test(t); }
function norm(s){ return (s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim(); }
function countFrom(s){ const m=(s||'').match(/\(?\s*(\d+)\s*x\s*\)?|\(?\s*x\s*(\d+)\s*\)?/i); return m ? parseInt(m[1]||m[2],10) : 0; }
function cleanLabel(s){ return s.replace(/\(?\s*\d+\s*x\s*\)?|\(?\s*x\s*\d+\s*\)?/ig,'').replace(/[:\-–]+\s*$/,'').trim(); }

function kindFromLabel(l){
  const n=norm(l);
  if(/^pre/.test(n)) return 'pre';
  if(/refrao|coro|chorus/.test(n)) return 'refrao';
  if(/ponte|bridge/.test(n)) return 'ponte';
  if(/^intro/.test(n)) return 'intro';
  if(/final|outro/.test(n)) return 'final';
  if(/solo|interl|instrumental|riff|passagem|vamp/.test(n)) return 'inst';
  return 'estrofe';
}

function parseHeader(line){
  const t=line.trim();
  let m=t.match(/^\[([^\]]+)\]\s*(.*)$/);
  if(m && !isChord(m[1].trim()) && !/\[[A-G][^\]]*\]/.test(m[2])){
    const rest=m[2].trim(); const c=countFrom(rest);
    const restNoCount=rest.replace(/\(?\s*\d+\s*x\s*\)?|\(?\s*x\s*\d+\s*\)?/ig,'').trim();
    return {label:m[1].trim()+(c?` (${c}x)`:''), rest:restNoCount};
  }
  m=t.match(SECTION_WORDS);
  if(m){
    let label=m[0]; let after=t.slice(m[0].length);
    const num=after.match(/^\s*(\d+|[IVX]+)\b/); if(num){ label+=num[0]; after=after.slice(num[0].length); }
    const rest=after.replace(/^\s*[:\-–)]?\s*/,'').trim();
    const restNoCount=rest.replace(/\(?\s*\d+\s*x\s*\)?|\(?\s*x\s*\d+\s*\)?/ig,'').trim();
    if(!restNoCount || isChordLine(restNoCount)) return {label:(label+' '+(rest.match(/\(?\s*\d+\s*x\s*\)?/i)||[''])[0]).trim(), rest:restNoCount};
  }
  return null;
}

function parseChordPro(line){ // "[C]Venho [G]hoje" -> {chordLine items, lyric}
  if(!/\[[A-G][^\]]*\]/.test(line)) return null;
  let lyric=''; const items=[]; const re=/\[([^\]]+)\]|([^\[]+)/g; let m;
  while((m=re.exec(line))){
    if(m[1]!==undefined){ if(!isChord(m[1].trim())) return null; items.push({pos:lyric.length, name:m[1].trim()}); }
    else lyric+=m[2];
  }
  return {items, lyric: lyric.replace(/\s+$/,'')};
}

const JUNK_RE=/^(composi[cç][aã]o|letra e m[uú]sica|afina[cç][aã]o|capotraste|cifra ?club|www\.|https?:|exibir|imprimir|p[aá]gina\s*\d|\d+\s*(\/|de)\s*\d+$|revis(ã|a)o|colabora)/i;
const INSTR_KEY=/^(\(?\s*\d+\s*[ªa°º]\s*(vez)?\s*\)?\s+\S|volta\b|riff\b|repete|repetir|bis\b|s[oó]\s+(vozes|voz|banda|teclado|viol[aã]o|guitarra)|vozes\b|banda\b|instrumental\b|ministra[cç][aã]o|break\b|pausa\b|corte\b|ad ?lib|todos juntos|crescendo|diminui|sobe\b)/i;
function isInstrText(t){
  if(t.length>44 || t.split(/\s+/).length>7 || isChordLine(t)) return false;
  if(INSTR_KEY.test(t)) return true;
  if(/^\([^)]+\)$/.test(t)) return true;                      // linha inteira entre parênteses
  if(/^\S+(\s+\S+)?\s*\([^)]+\)$/.test(t)) return true;       // "Cante (vozes)"
  return false;
}
function parseCifra(raw){
  const out={title:'', artist:'', key:'', capo:'', end:'', sections:[]};
  const lines=raw.replace(/\r/g,'').split('\n').map(l=>l.replace(/\t/g,'    ').replace(/\s+$/,''));
  const hasHeaders = lines.some(l=>{ const h=parseHeader(l); return (h && !['intro','final'].includes(kindFromLabel(h.label)) && !/^tab\b/i.test(h.label)) || /^\{(soc|start_of_chorus|c|comment)\b/i.test(l.trim()); });
  let cur=null, pending=null, started=false, skipTab=false, skipNextChord=false, composer='', feat=''; const pre=[];
  const newSec=(label)=>{ cur={label:label?cleanLabel(label):'', count:countFrom(label), lines:[]}; out.sections.push(cur); };
  const ensure=()=>{ if(!cur) newSec(''); };
  const flushPending=()=>{ if(pending){ ensure(); cur.lines.push({type:'chords', items:pending.items, extra:pending.extra}); pending=null; } };
  const isBlankOrBreak=(t)=>!t || isInstrText(t);
  for(let i=0;i<lines.length;i++){
    const line=lines[i]; const t=line.trim();
    const dir=t.match(/^\{\s*([a-z_]+)\s*(?::\s*([^}]*))?\}$/i);
    if(dir){
      const k=dir[1].toLowerCase(), v=(dir[2]||'').trim();
      if(k==='title'||k==='t'){ out.title=v; continue; }
      if(k==='artist'||k==='subtitle'||k==='st'){ out.artist=v; continue; }
      if(k==='key'){ out.key=v; continue; }
      flushPending();
      if(k==='soc'||k==='start_of_chorus'){ newSec(v||'Refrão'); started=true; continue; }
      if(k==='sob'||k==='start_of_bridge'){ newSec(v||'Ponte'); started=true; continue; }
      if(k==='sov'||k==='start_of_verse'){ newSec(v||''); started=true; continue; }
      if(/^(eoc|end_of_chorus|eob|end_of_bridge|eov|end_of_verse)$/.test(k)){ cur=null; continue; }
      if(k==='c'||k==='comment'||k==='ci'){ if(SECTION_WORDS.test(v)){ newSec(v); started=true; } continue; }
      continue;
    }
    if(/^tom\s*:/i.test(t)){ out.key=t.replace(/^tom\s*:\s*/i,'').split(/\s/)[0]; continue; }
    if(JUNK_RE.test(t)){
      let m=t.match(/^composi[cç][aã]o\s*(?:de)?\s*:?\s*(.*)$/i); if(m && !composer) composer=m[1].trim();
      m=t.match(/^capotraste\s*:?\s*(.*)$/i); if(m && m[1]) out.capo='Capo na '+m[1].trim();
      continue;
    }
    const term=t.match(/^termina\s+(?:em|no|na|com)\s+(\S+)/i); if(term){ out.end=term[1]; continue; }
    if(/^parte\s+\d+\s+de\s+\d+$/i.test(t)){ skipNextChord=true; continue; }
    if(t && t.length<=2 && !/[aeiouáéíóúãõâêô]/i.test(t) && !isChordLine(t)) continue;   // sujeira (ex.: 'x' solto)   // pedaços de tablatura do Cifra Club
    if(skipNextChord){ skipNextChord=false; if(isChordLine(line)) continue; }
    if(isTabLine(line) || /^[\s|:\-0-9hpbrx\/\\~()]+$/.test(t) && /[-|]{2,}/.test(t)) continue;
    if(!t){
      flushPending();
      if(cur){ if(hasHeaders) cur.lines.push({type:'gap'}); else cur=null; }
      continue;
    }
    let h=parseHeader(line);
    if(!h){ const pm=t.match(/^\(([^)]+)\)\s*(.*)$/); if(pm && SECTION_WORDS.test(pm[1].trim()) && (!pm[2] || isChordLine(pm[2]))) h={label:pm[1].trim(), rest:pm[2].trim()}; }
    if(!h){ const im=t.match(/^(intro(?:du[cç][aã]o)?)\s*[:\-–]\s*(.+)$/i); if(im && !isChordLine(im[2])) h={label:im[1], rest:'', introText:im[2].trim()}; }
    if(h){
      flushPending();
      if(/^tab\b/i.test(h.label)){ skipTab=true; cur=null; continue; }
      skipTab=false; started=true; newSec(h.label);
      if(h.introText){ cur.introText=h.introText; cur=null; continue; }
      if(h.rest && isChordLine(h.rest)){ const ci=chordItems(h.rest); cur.lines.push({type:'chords', items:ci.items, extra:ci.extra}); }
      continue;
    }
    if(skipTab) continue;
    const cp=parseChordPro(line);
    if(cp){ flushPending(); ensure(); started=true; cur.lines.push({type:'lyric', text:cp.lyric, chords:cp.items}); continue; }
    if(isChordLine(line)){ flushPending(); started=true; pending=chordItems(line); continue; }
    if(!started && !pending){ pre.push(t); continue; }
    // instrução de arranjo isolada (não tem acorde em cima e está sozinha no bloco)
    if(!pending && isInstrText(t)){
      const prevT=(lines[i-1]||'').trim(), nextT=(lines[i+1]||'').trim();
      if(isBlankOrBreak(prevT) || isBlankOrBreak(nextT) || /^\(/.test(t)){
        flushPending(); out.sections.push({label:'', count:0, lines:[], aviso:t}); cur=null; continue;
      }
    }
    ensure();
    const prevL=cur.lines[cur.lines.length-1];
    if(prevL && prevL.type==='lyric' && /^[a-zà-ú]/.test(t) && t.length<=12 && !/\s/.test(t) && prevL.text.trim().length>=24){
      const off=prevL.text.replace(/\s+$/,'').length+1; const lead=line.length-line.replace(/^\s+/,'').length;
      prevL.chords=prevL.chords.concat((pending?pending.items:[]).map(x=>({...x,pos:Math.max(off,x.pos-lead+off)})));
      prevL.text=prevL.text.replace(/\s+$/,'')+' '+t; pending=null; continue;
    }
    cur.lines.push({type:'lyric', text:line, chords: pending?pending.items:[]});
    pending=null;
  }
  flushPending();
  // cabeçalho: título, participação, artista
  for(const p of pre){
    if(!out.title){ out.title=p; continue; }
    const f=p.match(/^\(?\s*(part\s*\.?|feat\.?|participa[cç][aã]o)\s*(.*?)\)?$/i); if(f){ feat=f[2].trim(); continue; }
    if(!out.artist) out.artist=p;
  }
  if(!out.artist) out.artist=composer;
  if(feat) out.artist=(out.artist?out.artist+' ':'')+'(part. '+feat+')';
  // limpar gaps nas pontas e duplicados
  for(const s of out.sections){
    if(s.aviso){ s.kind='aviso'; continue; }
    const L=[]; for(const l of s.lines){ if(l.type==='gap' && (!L.length || L[L.length-1].type==='gap')) continue; L.push(l); }
    while(L.length && L[L.length-1].type==='gap') L.pop();
    s.lines=L;
    s.kind = s.label ? kindFromLabel(s.label) : 'estrofe';
    if(!s.lines.some(l=>l.type==='lyric') && s.lines.length && s.kind==='estrofe') s.kind='inst';
  }
  out.sections=out.sections.filter(s=>s.aviso || s.lines.length || s.label || s.introText);
  // estrofes separadas por linha em branco dentro da mesma parte viram blocos próprios (para detectar repetição)
  const split=[];
  for(const s of out.sections){
    if(s.aviso || !s.lines.some(l=>l.type==='gap') || !s.lines.some(l=>l.type==='lyric')){ split.push(s); continue; }
    let cur2=null;
    for(const l of s.lines){ if(l.type==='gap'){ cur2=null; continue; } if(!cur2){ cur2={label:s.label, count:s.count, kind:s.kind, lines:[]}; split.push(cur2); } cur2.lines.push(l); }
  }
  out.sections=split;
  if(!hasHeaders){
    // bloco que começa sem acorde continua a harmonia do anterior: é a mesma parte
    const merged=[];
    for(const s of out.sections){
      const p=merged[merged.length-1];
      const first=s.lines[0];
      if(p && !p.aviso && !s.aviso && p.lines.some(l=>l.type==='lyric') && first && first.type==='lyric' && !first.chords.length && !s.label){ p.lines.push(...s.lines); continue; }
      merged.push(s);
    }
    out.sections=merged;
    // o bloco com letra que mais se repete (contando "Cante (vozes)") vira refrão
    const freq={}; const firstOf=s=>{ const l=s.lines.find(x=>x.type==='lyric'); return l?norm(l.text):''; };
    for(const s of out.sections){ if(s.lines.some(l=>l.type==='lyric')){ const g=sig(s); freq[g]=(freq[g]||0)+1; } }
    for(const s of out.sections){ if(!s.aviso) continue; const m=s.aviso.match(/^(.+?)\s*\(([^)]+)\)$/); if(!m) continue;
      const r=out.sections.find(x=>!x.aviso && firstOf(x) && firstOf(x).startsWith(norm(m[1]))); if(r){ const g=sig(r); freq[g]=(freq[g]||0)+1; } }
    let best=null, bc=1; for(const g in freq) if(freq[g]>bc){ best=g; bc=freq[g]; }
    for(const s of out.sections) if(best && !s.aviso && sig(s)===best) s.kind='refrao';
    if(out.sections.length && out.sections[0].kind==='inst') out.sections[0].kind='intro';
  }
  return out;
}

function sig(s){
  const ly=s.lines.filter(l=>l.type==='lyric').map(l=>norm(l.text)).filter(Boolean);
  if(ly.length) return 'L:'+ly.join('|');
  return 'C:'+s.lines.filter(l=>l.type==='chords').map(l=>l.items.map(i=>i.name).join(' ')).join('|');
}
function firstWords(s, minLen){
  const l=s.lines.find(x=>x.type==='lyric'); if(!l) return '';
  const w=l.text.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ0-9' ]/g,' ').split(/\s+/).filter(Boolean);
  let out=[]; for(const x of w){ out.push(x); if(out.join(' ').length>=minLen || out.length>=2) break; }
  return out.join(' ').toUpperCase();
}
function defaultName(s){
  switch(s.kind){
    case 'refrao': return 'REFRÃO';
    case 'pre': return 'PRÉ-REFRÃO';
    case 'ponte': return firstWords(s,4) || 'PONTE';
    case 'final': return 'FINAL';
    case 'inst': return s.label ? s.label.toUpperCase() : '';
    default: return firstWords(s,10);
  }
}

let _id=0;
function chordNames(s){ const n=[]; for(const l of s.lines){ for(const x of (l.chords||l.items||[])) n.push(x.name); } return n; }
function chordDiff(a,b){ const A=new Set(chordNames(a)); const d=[]; for(const n of chordNames(b)) if(!A.has(n) && !d.includes(n)) d.push(n); return d; }
function lyricList(s){ return s.lines.filter(l=>l.type==='lyric').map(l=>norm(l.text)).filter(Boolean); }
function avisoLine(t){
  const m=t.match(/^(\(\s*\d+\s*[ªa°º]\s*(?:vez)?\s*\))\s*(.*)$/i);
  if(m) return [{t:m[1].replace(/\s+/g,'')+' ',red:true},{t:m[2].toUpperCase()}];
  return [{t:t.replace(/^\(|\)$/g,'').toUpperCase()}];
}
function buildItems(parsed){
  const items=[]; const seen=new Map(); const byLabel=new Map(); let intro='';
  const firstLy=s=>{ const l=s.lines.find(x=>x.type==='lyric'); return l?norm(l.text):''; };
  for(const s of parsed.sections){
    const last=items[items.length-1];
    if(s.aviso){
      // "Cante (vozes)": volta de uma parte já escrita, com observação
      const m=s.aviso.match(/^(.+?)\s*\(([^)]+)\)$/);
      const ref=m && items.find(i=>i.mode==='full' && firstLy(i.sec) && firstLy(i.sec).startsWith(norm(m[1])));
      if(ref){ items.push({id:++_id, mode:'marker', ref:ref.id, count:1, note:m[2].trim()}); continue; }
      if(last && last.mode==='aviso' && !last.closed) last.lines.push(avisoLine(s.aviso));
      else items.push({id:++_id, mode:'aviso', lines:[avisoLine(s.aviso)]});
      continue;
    }
    if(last && last.mode==='aviso') last.closed=true;
    const hasLyrics=s.lines.some(l=>l.type==='lyric');
    if(s.kind==='intro' && !hasLyrics && !items.length){
      intro=[s.introText||'', s.lines.filter(l=>l.type==='chords').map(l=>l.items.map(i=>i.name).join(' ')+(l.extra?' ('+l.extra+')':'')).join(' ')].filter(Boolean).join(' ');
      { const T=intro.split(/\s+/).filter(Boolean); let k0=1; // "Am F Dm G Am Am F Dm G Am" -> "Am F Dm G Am (2x)"
        if(!/[()]/.test(intro)) for(const k of [4,3,2]){ if(T.length%k) continue; const n=T.length/k; if(n<2) continue; let ok=true; for(let j=n;j<T.length&&ok;j++) if(T[j]!==T[j%n]) ok=false; if(ok){ intro=T.slice(0,n).join(' '); k0=k; break; } }
        const tot=k0*(s.count||1); if(tot>1) intro+=` (${tot}x)`; }
      continue;
    }
    let cnt=s.count||1;
    if(!hasLyrics && s.lines.length>1 && s.lines.every(l=>l.type==='chords' && l.items.map(i=>i.name).join(' ')===s.lines[0].items.map(i=>i.name).join(' '))){
      cnt*=s.lines.length; s.lines=[s.lines[0]]; s.count=cnt; }
    if(!s.lines.length){ // só o nome da parte: é uma volta
      let ref=byLabel.get(norm(s.label)); if(!ref && s.kind==='refrao') ref=items.find(i=>i.mode==='full' && i.kind==='refrao');
      if(ref){ if(last && last.mode==='marker' && last.ref===ref.id && !last.note) last.count+=cnt; else items.push({id:++_id, mode:'marker', ref:ref.id, count:cnt}); }
      continue;
    }
    const LL=s.lines.filter(l=>l.type==='lyric');
    for(const k of [4,3,2]){
      if(LL.length<k*2 || LL.length%k) continue; const n=LL.length/k; const N=LL.map(l=>norm(l.text));
      let ok=true; for(let r=1;r<k&&ok;r++) for(let j=0;j<n;j++) if(N[r*n+j]!==N[j]){ ok=false; break; }
      if(ok){ const lastOfFirst=LL[n-1]; const idx=s.lines.indexOf(lastOfFirst); s.lines=s.lines.slice(0,idx+1); cnt*=k; break; }
    }
    const g=sig(s);
    if(last && last.mode==='full' && last.sig===g){
      // mesma parte em sequência: soma a contagem; acordes diferentes viram observação
      if(chordNames(s).length > chordNames(last.sec).length*1.5 && !last.notes){ last.sec=s; }
      else { const d=chordDiff(last.sec,s).slice(0,3); if(d.length){ (last.notes=last.notes||[]).push(`Na ${last.count+1}ª vez: ${d.join(', ')}`); last.note=last.notes.join(' · '); } }
      last.count+=cnt; continue;
    }
    if(seen.has(g)){
      const ref=seen.get(g); const d=chordDiff(ref.sec,s);
      if(d.length>=2){ // harmonia bem diferente: escreve de novo
        const it={id:++_id, mode:'full', sec:s, sig:g+'#'+_id, kind:ref.kind, name:ref.name, count:cnt}; items.push(it); continue; }
      const note=d.length?`com ${d[0]}`:'';
      if(last && last.mode==='marker' && last.ref===ref.id && !note && !last.note) last.count+=cnt; else items.push({id:++_id, mode:'marker', ref:ref.id, count:cnt, note});
      continue;
    }
    // parte que começa com outra inteira já escrita e acrescenta algo (ex.: final = refrão + última frase repetida)
    const L=lyricList(s);
    { const ref=L.length>=3 && items.find(i=>i.mode==='full' && (()=>{ const R=lyricList(i.sec); return new Set(R).size>=2 && L.length>R.length && R.every((x,k)=>x===L[k]); })());
      let R=null, cut=-1, okCh=false;
      if(ref){ R=lyricList(ref.sec); let n=0;
        s.lines.forEach((l,k)=>{ if(cut<0 && l.type==='lyric' && norm(l.text)){ n++; if(n===R.length) cut=k; } });
        okCh=!chordDiff(ref.sec,{lines:s.lines.slice(0,cut+1)}).length; }
      if(ref && okCh){
        if(last && last.mode==='marker' && last.ref===ref.id && !last.note) last.count+=cnt; else items.push({id:++_id, mode:'marker', ref:ref.id, count:cnt});
        const rest=s.lines.slice(cut+1).filter(l=>l.type!=='gap'); const RS=new Set(R);
        const RC=new Set(chordNames(ref.sec));
        if(rest.length && rest.every(l=>l.type==='lyric' && RS.has(norm(l.text)) && l.chords.every(x=>RC.has(x.name)))){
          const lines=[]; for(let k=0;k<rest.length;){ let j=k; while(j<rest.length && norm(rest[j].text)===norm(rest[k].text)) j++;
            const ln=[{t:rest[k].text.trim(), red:true, b:ref.kind==='refrao'}]; if(j-k>1) ln.push({t:` (${j-k}x)`, red:true, b:true}); lines.push(ln); k=j; }
          items.push({id:++_id, mode:'aviso', lines, closed:true, rep:true});
        } else if(rest.some(l=>l.type==='lyric')){
          const s2={label:'', count:1, kind:['refrao','final'].includes(s.kind)?'final':s.kind, lines:rest};
          const it={id:++_id, mode:'full', sec:s2, sig:sig(s2), kind:s2.kind, name:'', count:1}; it.name=defaultName(s2); items.push(it); seen.set(it.sig,it);
        }
        continue; } }
    // parte que é o começo de outra já escrita (repetição parcial)
    if(L.length>=2){
      const ref=items.find(i=>i.mode==='full' && (()=>{ const R=lyricList(i.sec); return R.length>L.length && L.every((x,k)=>x===R[k]); })());
      if(ref){ const lastLy=s.lines.filter(l=>l.type==='lyric').pop().text.trim().split(/\s+/).pop().replace(/[.,!?;:]+$/,'');
        items.push({id:++_id, mode:'marker', ref:ref.id, count:cnt, note:`até “${lastLy}”`}); continue; }
    }
    const it={id:++_id, mode:'full', sec:s, sig:g, kind:s.kind==='intro'?'inst':s.kind, name:'', count:cnt};
    it.name=defaultName({...s, kind:it.kind});
    items.push(it); seen.set(g,it); if(s.label) byLabel.set(norm(s.label),it);
  }
  for(const it of items) delete it.closed;
  return {items, intro, end:parsed.end||''};
}

// ---- transposição
function transposeNote(n, semis, flat){ const i=NOTE_IDX[n]; if(i===undefined) return n; return (flat?FLATS:SHARPS)[((i+semis)%12+12)%12]; }
function transposeChord(c, semis, flat){
  if(!semis) return c;
  const pm=c.match(/^\((.*)\)$/); if(pm) return '('+transposeChord(pm[1],semis,flat)+')';
  return c.replace(/^([A-G][#b]?)/, m=>transposeNote(m,semis,flat)).replace(/\/([A-G][#b]?)/, (m,n)=>'/'+transposeNote(n,semis,flat));
}
function transposeText(txt, semis, flat){ return txt.split(/(\s+)/).map(t=>isChord(t)?transposeChord(stripParens(t),semis,flat):t).join(''); }
function useFlats(key){ return /^(F|Bb|Eb|Ab|Db|Gb|Cb)$|^(Dm|Gm|Cm|Fm|Bbm|Ebm|Abm)$/.test(key); }
function rootKey(chord){ const m=(chord||'').match(/^([A-G][#b]?)(m(?!aj))?/); return m ? m[1]+(m[2]?'m':'') : ''; }
function keyAfter(base, semis){ if(!base) return ''; const m=base.match(/^([A-G][#b]?)(m?)$/); if(!m) return base;
  const sharpRes=SHARPS[((NOTE_IDX[m[1]]+semis)%12+12)%12]+m[2], flatRes=FLATS[((NOTE_IDX[m[1]]+semis)%12+12)%12]+m[2];
  return useFlats(flatRes)?flatRes:sharpRes; }

// ---- montagem no padrão (modelo de parágrafos, usado na prévia e no .docx)
// P = {runs:[{t,b,red,font,sz}], left, first, jc, group, keep}
function buildDoc(st, measure){
  const SZ=st.fontPt*2; const P=[]; let group=0;
  const flat=useFlats(keyAfter(st.baseKey, st.semis));
  const tr=c=>transposeChord(c, st.semis, flat);
  const run=(t,o={})=>({t, sz:SZ, ...o});
  const blank=(g)=>P.push({runs:[], blank:true, group:g, sz:SZ});
  // cabeçalho
  P.push({runs:[{t:st.title||'Sem título', b:true, sz:36}], jc:'center', head:true});
  if(st.artist) P.push({runs:[{t:st.artist, font:'EB Garamond', sz:24}], jc:'center', head:true});
  P.push({runs:[], blank:true, head:true, sz:24});
  if(st.intro){ P.push({runs:[run('(INTRO)',{b:true,red:true}), run(' '+transposeText(st.intro,st.semis,flat).replace(/\((\d+x)\)/g,'($1)'),{b:true})], head:true}); }
  P.push({runs:[], blank:true, head:true, sz:SZ});
  const byId=new Map(st.items.map(i=>[i.id,i]));
  let firstBody=true; let lastChord='';
  const countRun=(n,force)=> (n>1||force) ? [run(` (${n}x)`,{b:true,red:true})] : [];
  const chordLine=(items, lyric, bold)=>{
    const runs=[]; let w=0; const sp=measure(' ', bold, st.fontPt);
    for(const c of items){
      const name=tr(c.name); lastChord=name;
      const target=measure(lyric.padEnd(c.pos,' ').slice(0,c.pos), bold, st.fontPt);
      let n=Math.round((target-w)/sp); if(runs.length) n=Math.max(1,n); n=Math.max(0,n);
      if(n){ runs.push(run(' '.repeat(n),{b:bold})); w+=n*sp; }
      runs.push(run(name,{b:true})); w+=measure(name,true,st.fontPt);
    }
    return runs;
  };
  const chordsOnly=(l)=>{ const names=l.items.map(i=>tr(i.name)); if(names.length) lastChord=names[names.length-1]; return names.join(' '); };
  const colW=(11906 - 2*(st.mg||1440) - ((st.cols||2)>1?720:0))/(st.cols||2)/20;
  const lyrW=(t,b)=>measure(t,b,st.fontPt);
  const chW=(l,b)=>{ let w=0, first=true; const sp=lyrW(' ',b);
    for(const c of l.chords){ const target=lyrW(l.text.padEnd(c.pos,' ').slice(0,c.pos),b); let n=Math.round((target-w)/sp); if(!first) n=Math.max(1,n); n=Math.max(0,n); w+=n*sp+lyrW(tr(c.name),true); first=false; }
    return w; };
  let splits=0;
  function splitWide(l, b, maxW){
    if(lyrW(l.text,b)<=maxW && chW(l,b)<=maxW+4) return [l];
    splits++;
    const t=l.text; const words=[]; const re=/ +/g; let m; while((m=re.exec(t))) words.push(m.index);
    if(!words.length) return [l];
    const mid=t.length/2; let best=null, bs=1e9;
    for(const p of words){ if(p<3 || p>t.length-3) continue; const okLen=lyrW(t.slice(0,p),b)<=maxW; let sc=Math.abs(p-mid)+(okLen?0:1000)-(/[,;:!?]$/.test(t.slice(0,p))?6:0); if(sc<bs){ bs=sc; best=p; } }
    if(best==null) return [l];
    const a=t.slice(0,best).replace(/\s+$/,''), rest=t.slice(best).replace(/^\s+/,''); const cut=t.length-rest.length;
    const A={type:'lyric', text:a, chords:l.chords.filter(c=>c.pos<cut)};
    const B={type:'lyric', text:rest, chords:l.chords.filter(c=>c.pos>=cut).map(c=>({...c, pos:c.pos-cut}))};
    return [A, ...splitWide(B,b,maxW)];
  }
  const KEEPCAP=/^(Tu|Teu|Tua|Teus|Tuas|Te|Ti|Deus|Senhor|Jesus|Cristo|Rei|Espírito|Pai|Ele|Seu|Sua|Eu|Santo|Cordeiro|Emanuel|Aleluia)\b/;
  function joinShort(L, b, maxW){
    const out=[];
    for(let i=0;i<L.length;i++){
      const x=L[i], y=L[i+1];
      if(x.type==='lyric' && y && y.type==='lyric' && norm(x.text)!==norm(y.text) && x.text.trim().length<=22 && y.text.trim().length<=22){
        const a=x.text.replace(/\s+$/,''); const sep=/[,;:.!?]$/.test(a)?' ':', ';
        const bt=y.text.trim(); const b2=KEEPCAP.test(bt)?bt:bt.charAt(0).toLowerCase()+bt.slice(1);
        const txt=a+sep+b2; const off=a.length+sep.length - (y.text.length-y.text.replace(/^\s+/,'').length);
        const J={type:'lyric', text:txt, chords:[...x.chords, ...y.chords.map(c=>({...c,pos:Math.max(a.length+sep.length,c.pos+off)}))]};
        if(lyrW(txt,b)<=maxW && chW(J,b)<=maxW+4){ out.push(J); i++; continue; }
      }
      out.push(x);
    }
    return out;
  }
  for(const it of st.items){
    if(it.mode==='aviso'){ // linha de aviso livre: [{t,red}] por linha
      if(!it.attach){ group++; if(!firstBody) blank(group); }
      firstBody=false;
      for(const ln of it.lines) P.push({runs:ln.map(x=>run(x.t,{b:x.b!==false,red:!!x.red})), ...(it.rep?{left:720}:{first:720}), group});
      continue;
    }
    group++;
    if(!firstBody) blank(group); firstBody=false;
    if(it.mode==='marker'){
      const ref=byId.get(it.ref); if(!ref) continue;
      const lastLine=[...ref.sec.lines].reverse().find(l=>l.items||l.chords&&l.chords.length);
      if(ref.kind==='inst' || !ref.sec.lines.some(l=>l.type==='lyric')){
        const txt=ref.sec.lines.filter(l=>l.type==='chords').map(chordsOnly).join(' ');
        P.push({runs:[...(ref.name?[run(ref.name+': ',{b:true})]:[]), run(txt,{b:true}), ...countRun(it.count,true)], first:720, group});
      } else {
        const label=(['refrao','pre','ponte','final'].includes(ref.kind)?'':'VOLTA: ')+ref.name;
        P.push({runs:[run(label,{b:true}), ...countRun(it.count,true), ...(it.note?[run(' '+it.note,{b:true})]:[])], first:720, group});
      }
      if(lastLine){ const arr=lastLine.items||lastLine.chords; lastChord=tr(arr[arr.length-1].name); }
      continue;
    }
    const s=it.sec; const ref=it.kind==='refrao'; const bold=ref; const left=ref?720:0;
    const hasLyrics=s.lines.some(l=>l.type==='lyric');
    if(!hasLyrics){
      const cl=s.lines.filter(l=>l.type==='chords');
      cl.forEach((l,k)=>{ const txt=chordsOnly(l)+(l.extra?` (${l.extra})`:'');
        P.push({runs:[...(k===0&&it.name?[run(it.name+': ',{b:true})]:[]), run(txt,{b:true}), ...(k===cl.length-1?countRun(it.count,true):[])], first:720, group}); });
      if(it.note) P.push({runs:[run(it.note,{red:true})], first:720, group});
      continue;
    }
    if(it.count>1 || ['ponte','pre','final'].includes(it.kind) || (it.kind==='refrao' && it.name && it.name!=='REFRÃO')) P.push({runs:[run(it.name,{b:true}), ...countRun(it.count)], first: ref?0:720, left, group, stick:true});
    if(it.note) P.push({runs:[run(it.note,{red:true})], first: ref?0:720, left, group, stick:true});
    let prev=null;
    const maxW=colW - left/20 - 2;
    const sameCh=(a,b)=>a.map(x=>x.name).join(' ')===b.map(x=>x.name).join(' ');
    let pv=null; const marked=s.lines.map(l0=>{ if(l0.type!=='lyric'){ if(l0.type==='gap') pv=null; return l0; }
      const rep = pv && norm(pv.text)===norm(l0.text) && norm(l0.text) && (!l0.chords.length || sameCh(l0.chords, pv.chords)); pv=l0;
      return rep ? {type:'lyric', text:l0.text.trim(), chords:[], rep:true} : l0; });
    let fitLines=[]; for(const l0 of marked){ if(l0.type==='lyric'){ const parts=splitWide(l0, bold, maxW); parts.forEach((q,k)=>{ if(l0.rep){ q.rep=true; q.repFirst=k===0; } }); fitLines.push(...parts); } else fitLines.push(l0); }
    if(st.joinShort) fitLines=joinShort(fitLines, bold, maxW);
    for(const l of fitLines){
      if(l.type==='gap'){ P.push({runs:[], blank:true, group, sz:SZ}); prev=null; continue; }
      if(l.type==='chords'){ P.push({runs:[run(chordsOnly(l),{b:true}), ...(l.extra?[run(` (${l.extra})`,{b:true,red:true})]:[])], left, group}); continue; }
      if(l.rep){ if(l.repFirst) P.push({runs:[run(' ')], group, left, sz:SZ}); P.push({runs:[run(l.text.trim(),{red:true,b:bold})], left, group, lyric:true}); prev=l; continue; }
      if(l.chords.length) P.push({runs:chordLine(l.chords, l.text, bold), left, group, chordRow:true});
      P.push({runs:[run(l.text,{b:bold})], left, group, lyric:true});
      prev=l;
    }
  }
  const end = st.endOverride!=null && st.endOverride!=='' ? st.endOverride : lastChord;
  const lastIt=st.items[st.items.length-1];
  if(end && end!=='-'){ group++; if(!(lastIt && lastIt.mode==='full' && ['inst','final'].includes(lastIt.kind))) blank(group); P.push({runs:[run('Termina em ',{b:true}), run(end,{b:true,red:true})], group}); }
  // manter cada bloco junto na mesma coluna
  // blocos curtos ficam inteiros na mesma coluna; blocos longos podem quebrar, mas nunca entre acorde e letra
  const size={}; for(const p of P) if(p.group) size[p.group]=(size[p.group]||0)+1;
  for(const p of P) if(p.group) p.big=size[p.group]>14;
  for(let i=0;i<P.length-1;i++){ const a=P[i], b=P[i+1]; if(!a.group || a.group!==b.group) continue;
    if(!a.big || a.chordRow || a.blank || a.stick || P[i].first===720) a.keep=true; }
  return {P, lastChord, key:keyAfter(st.baseKey, st.semis), splits};
}

// ---- .docx (zip sem compressão, gerado no navegador)
function xmlEsc(s){ return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function rPr(r){
  const f=r.font||'Arial';
  return `<w:rPr><w:rFonts w:ascii="${f}" w:hAnsi="${f}" w:cs="${f}" w:eastAsia="${f}"/>${r.b?'<w:b/><w:bCs/>':''}${r.red?'<w:color w:val="FF0000"/>':''}<w:sz w:val="${r.sz}"/><w:szCs w:val="${r.sz}"/></w:rPr>`;
}
let LINE=276;
function pXml(p, extra=''){
  const ind = (p.left||p.first) ? `<w:ind w:left="${p.left||0}" w:firstLine="${p.first||0}"/>` : '';
  const ppr = `<w:pPr>${p.keep?'<w:keepNext/>':''}<w:spacing w:before="0" w:after="0" w:line="${LINE}" w:lineRule="auto"/>${ind}${p.jc?`<w:jc w:val="${p.jc}"/>`:''}${extra}<w:rPr><w:sz w:val="${p.sz||28}"/><w:szCs w:val="${p.sz||28}"/></w:rPr></w:pPr>`;
  return `<w:p>${ppr}${p.runs.map(r=>`<w:r>${rPr(r)}<w:t xml:space="preserve">${xmlEsc(r.t)}</w:t></w:r>`).join('')}</w:p>`;
}
function docxXml(P, cols, mg){
  mg=mg||1440; const pg=`<w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="${mg}" w:right="${mg}" w:bottom="${mg}" w:left="${mg}" w:header="720" w:footer="${Math.max(284,Math.round(mg/2))}" w:gutter="0"/>`;
  const fr='<w:footerReference w:type="default" r:id="rId2"/>';
  const head=P.filter(p=>p.head), body=P.filter(p=>!p.head);
  let x=head.slice(0,-1).map(p=>pXml(p)).join('');
  x+=pXml(head[head.length-1], `<w:sectPr>${fr}${pg}<w:cols w:space="720"/></w:sectPr>`);
  x+=body.map(p=>pXml(p)).join('');
  x+=`<w:sectPr>${fr}<w:type w:val="continuous"/>${pg}<w:cols w:num="${cols}" w:space="720"/></w:sectPr>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${x}</w:body></w:document>`;
}
const CRC=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0;}return t;})();
function crc32(u){let c=0xFFFFFFFF;for(let i=0;i<u.length;i++)c=CRC[(c^u[i])&255]^(c>>>8);return (c^0xFFFFFFFF)>>>0;}
function zipStore(files){
  const enc=new TextEncoder(); const parts=[]; const central=[]; let off=0;
  for(const f of files){
    const name=enc.encode(f.name), data=typeof f.data==='string'?enc.encode(f.data):f.data, crc=crc32(data);
    const h=new DataView(new ArrayBuffer(30));
    h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x0800,true);h.setUint16(8,0,true);h.setUint16(10,0,true);h.setUint16(12,33,true);
    h.setUint32(14,crc,true);h.setUint32(18,data.length,true);h.setUint32(22,data.length,true);h.setUint16(26,name.length,true);h.setUint16(28,0,true);
    parts.push(new Uint8Array(h.buffer),name,data);
    const c=new DataView(new ArrayBuffer(46));
    c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x0800,true);c.setUint16(10,0,true);c.setUint16(12,0,true);c.setUint16(14,33,true);
    c.setUint32(16,crc,true);c.setUint32(20,data.length,true);c.setUint32(24,data.length,true);c.setUint16(28,name.length,true);
    c.setUint32(42,off,true);
    central.push(new Uint8Array(c.buffer),name);
    off+=30+name.length+data.length;
  }
  const cdSize=central.reduce((a,b)=>a+b.length,0);
  const e=new DataView(new ArrayBuffer(22));
  e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,cdSize,true);e.setUint32(16,off,true);
  const all=[...parts,...central,new Uint8Array(e.buffer)]; const total=all.reduce((a,b)=>a+b.length,0);
  const out=new Uint8Array(total); let p=0; for(const a of all){out.set(a,p);p+=a.length;} return out;
}
const FOOTER_TEXT='Cifras Yuri Machado';
function makeDocx(P, cols, mg, line){
  LINE=line||276;
  return zipStore([
    {name:'[Content_Types].xml', data:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>'},
    {name:'_rels/.rels', data:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'},
    {name:'word/_rels/document.xml.rels', data:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/></Relationships>'},
    {name:'word/footer1.xml', data:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:p><w:pPr><w:spacing w:before="0" w:after="0"/><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:color w:val="8C8C8C"/><w:sz w:val="16"/><w:szCs w:val="16"/></w:rPr><w:t xml:space="preserve">'+xmlEsc(FOOTER_TEXT)+'</w:t></w:r></w:p></w:ftr>'},
    {name:'word/styles.xml', data:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial" w:eastAsia="Arial"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="pt-BR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>'},
    {name:'word/document.xml', data:docxXml(P, cols, mg)},
  ]);
}
if(typeof module!=='undefined') module.exports={parseCifra, buildItems, buildDoc, makeDocx, rootKey, isChordLine};
