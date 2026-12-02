import json, re, subprocess
s=open('index.src.html').read(); c=open('core.js').read(); a=open('ai.js').read()
SAMPLE=json.dumps(open('sample.txt').read(),ensure_ascii=False)

# 1) versão do claude.ai (artefato)
out=s.replace('/*CORE*/',c).replace('/*AI*/',a).replace('/*SAMPLE*/',SAMPLE)
open('index.html','w').write(out)
import os
LIB=os.environ.get('NODE_MODULES', os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','node_modules'))+'/'
open('local.html','w').write(out.replace('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/','file://'+LIB+'pdfjs-dist/build/').replace('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/','file://'+LIB+'jszip/dist/'))

# 2) versão independente (site próprio): bibliotecas embutidas, JS rebaixado para Safari 11, chave da API
def lower(js):
    r=subprocess.run([LIB+'.bin/esbuild','--loader=js','--target=es2017'],input=js,capture_output=True,text=True)
    if r.returncode: raise SystemExit(r.stderr)
    return r.stdout
def inline(path, low=False):
    js=open(path).read()
    if low: js=lower(js)
    return '<script>'+js.replace('</script','<\\/script')+'</script>'
st=s
st=st.replace('<script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js"></script>', inline(LIB+'pdfjs-dist/legacy/build/pdf.worker.min.js',True))
st=st.replace('<script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js"></script>', inline(LIB+'pdfjs-dist/legacy/build/pdf.min.js',True))
st=st.replace('<script src="https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js"></script>', inline(LIB+'jszip/dist/jszip.min.js'))
assert 'cdnjs' not in st
# app: core + principal + ai (todas no mesmo escopo global, cada uma rebaixada)
main_start=st.index('<script>\nconst $=id=>')
main_end=st.index('</script>',main_start)
main=st[main_start+len('<script>'):main_end].replace('/*SAMPLE*/',SAMPLE)
LM=lower(main)
st=st[:main_start]+'<script>'+LM+st[main_end:]
import base64
F=LIB+'@fontsource/'
faces=''
for fam,dirn,ws,ital in [('Barlow Condensed','barlow-condensed',[500,600,700,800],[800]),('Barlow','barlow',[400,500,600],[]),('JetBrains Mono','jetbrains-mono',[400,600,700],[])]:
    for w in ws:
        b64=base64.b64encode(open(f'{F}{dirn}/files/{dirn}-latin-{w}-normal.woff2','rb').read()).decode()
        faces+=f"@font-face{{font-family:'{fam}';font-style:normal;font-weight:{w};font-display:swap;src:url(data:font/woff2;base64,{b64}) format('woff2')}}\n"
st=st.replace('/*FONTS*/',faces)
import re as _re
st=_re.sub(r'<link rel="preconnect"[^>]*>\n<link href="https://fonts.googleapis.com[^>]*>\n','',st)
assert 'fonts.googleapis' not in st
LC=lower(c); LA=lower(a)
st=st.replace('/*CORE*/',LC).replace('/*AI*/',LA)
st=st.replace('<head>','<head>\n<script>'+lower(open('shim.js').read())+'</script>',1)
st=st.replace('<meta name="viewport" content="width=device-width, initial-scale=1">','<meta name="viewport" content="width=device-width, initial-scale=1">\n<meta name="apple-mobile-web-app-capable" content="yes">\n<meta name="apple-mobile-web-app-title" content="Cifra no Padrão">\n<meta name="theme-color" content="#161616">')
keybox='''    <details id="keyBox"><summary>Claude (opcional): chave da API</summary>
    <p class="hint">Sem chave, o app monta sozinho com o leitor automático. Com uma chave da API da Anthropic (console.anthropic.com), o Claude monta com mais critério; cada cifra custa alguns centavos de dólar nessa conta. A chave fica salva só neste aparelho.</p>
    <div class="row"><input type="password" id="apiKey" placeholder="sk-ant-..." autocomplete="off"><button id="bKey" style="flex:0 0 auto">Salvar</button></div>
    <div id="keyMsg" class="hint"></div></details>
'''
st=st.replace('    <div class="aibox">',keybox+'    <div class="aibox">',1)
assert 'id="apiKey"' in st
open('cifra-no-padrao.html','w').write(st)
print('ok', len(out)//1024, 'KB artefato;', len(st)//1024, 'KB independente')

# 3) versão web (Cloudflare Pages): igual à independente, sem IA nenhuma
web=st.replace(re.search(r'    <details id="keyBox">.*?</details>\n',st,re.S).group(0),'')
web=web.replace('</head>','<script>window.CIFRA_WEB=true;window.claude={use:function(n){return Promise.resolve(n==="downloads"?{save:function(o){var u=URL.createObjectURL(new Blob([o.data],{type:"application/vnd.openxmlformats-officedocument.wordprocessingml.document"}));var a=document.createElement("a");a.href=u;a.download=o.filename;document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(u)},60000);return Promise.resolve({status:"saved"})}}:null)}};</script>\n</head>',1)
web=re.sub(r'<div style="margin-top:10px"><label class="f" for="obs">.*?</div>','<input type="hidden" id="obs">',web,count=1,flags=re.S)
web=web.replace('O Claude monta no padrão (refrão, voltas, avisos) e ajusta para 1 página.','Monta no padrão (refrão, voltas, avisos) e ajusta para 1 página.')
web=web.replace('<button class="primary" id="bAI">Montar com o Claude</button>','<button class="primary" id="bAI">Montar</button>')
web=web.replace('Ao colar, o leitor automático monta na hora; “Montar com o Claude” refaz com mais critério.','Ao colar, a cifra é montada na hora.')
HEAD_WEB="""<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<meta name="description" content="Envie o PDF ou DOCX de qualquer cifra e baixe pronta no padrão: 1 página, 2 colunas, refrão em destaque e avisos em vermelho.">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Cifra no Padrão">
<meta property="og:url" content="https://cifranopadrao.pages.dev/">
<meta property="og:title" content="Cifra no Padrão por Yuri Machado">
<meta property="og:description" content="Envie o PDF ou DOCX de qualquer cifra e baixe pronta no padrão, em 1 página.">
<meta property="og:image" content="https://cifranopadrao.pages.dev/og.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:locale" content="pt_BR">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="https://cifranopadrao.pages.dev/og.jpg">
"""
web=web.replace('<title>',HEAD_WEB+'<title>',1)
web=web.replace('<div class="sig">Feito por <span>Yuri Machado</span><i></i>© 2026</div>','<div class="sig">Feito por <span>Yuri Machado</span><i></i>© 2026<i></i><a href="https://instagram.com/yurimachado0" target="_blank" rel="noopener" style="color:inherit">@yurimachado0</a><i></i><a href="/termos.html" style="color:inherit">Termos e privacidade</a></div>')
assert 'termos.html' in web and 'og:image' in web
import os
web=web.replace('<meta name="description"','<meta name="theme-color" content="#0c0d0e">\n<meta name="apple-mobile-web-app-capable" content="yes">\n<meta name="mobile-web-app-capable" content="yes">\n<meta name="apple-mobile-web-app-title" content="Cifra no Padrão">\n<meta name="apple-mobile-web-app-status-bar-style" content="black">\n<meta name="description"',1)
_ib=open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'install_banner.html')).read()
i=web.rfind('</body>'); web=web[:i]+_ib+web[i:]
assert 'id="inst"' in web

# proteção da versão web: core+principal+ia num só bloco ofuscado e travado no domínio
def protect(js):
    import tempfile
    d=tempfile.mkdtemp(); i=os.path.join(d,'in.js'); o=os.path.join(d,'out.js')
    open(i,'w').write(js)
    r=subprocess.run([LIB+'.bin/javascript-obfuscator',i,'--output',o,'--compact','true','--target','browser',
      '--rename-globals','true','--identifier-names-generator','hexadecimal','--string-array','true','--string-array-encoding','base64',
      '--string-array-threshold','0.75','--split-strings','false','--self-defending','true','--simplify','true',
      '--control-flow-flattening','false','--dead-code-injection','false','--unicode-escape-sequence','false',
      '--domain-lock','.cifranopadrao.pages.dev,.machadofilms.com.br,localhost','--domain-lock-redirect-url','https://cifranopadrao.pages.dev'],capture_output=True,text=True)
    if r.returncode: raise SystemExit(r.stderr or r.stdout)
    return '/*! Cifra no Padrão (c) 2026 Yuri Machado. Todos os direitos reservados. Proibida a cópia, modificação ou redistribuição. */\n'+open(o).read()
import re as _r2
def _blk(js):
    m=_r2.search(r'<script>\s*'+_r2.escape(js)+r'\s*</script>',web)
    assert m, 'bloco nao encontrado'; return m
mC=_blk(LC); web=web[:mC.start()]+web[mC.end():]
mA=_blk(LA); web=web[:mA.start()]+web[mA.end():]
mM=_blk(LM); web=web[:mM.start()]+'<script>'+protect(LC+'\n;'+LM+'\n;'+LA).replace('</script','<\\/script')+'</script>'+web[mM.end():]
import os; os.makedirs('web',exist_ok=True)
open('web/index.html','w').write(web)
print('web', len(web)//1024,'KB')
