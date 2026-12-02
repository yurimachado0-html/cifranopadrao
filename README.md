# Cifra no Padrão — Yuri Machado (Beta)

Versão web do app que monta cifras de louvor no padrão Yuri Machado: 1 página, 2 colunas, refrão em destaque e avisos em vermelho. Lê PDF (com texto), DOCX e TXT e gera um .docx.

- Funciona 100% no navegador, sem IA e sem servidor.
- PDF salvo como imagem é lido por OCR (Tesseract, pasta `ocr/`), com aviso de que pode haver pequenos erros pontuais.
- Hospedagem: Cloudflare Pages, sem build (a pasta raiz já é o site).

Feito por Yuri Machado.

## Código-fonte

- `src/core.js`: leitura da cifra, repetições, montagem no padrão e geração do .docx.
- `src/ai.js`: leitura de PDF/DOCX/TXT, OCR, ajuste automático para 1 página.
- `src/index.src.html`: interface. `src/shim.js`: download e chave da API na versão independente.
- `src/build.py`: gera a página final (bibliotecas e fontes embutidas).

Para gerar de novo: `npm install` e depois `npm run build` (precisa de Python 3). O `index.html` da raiz é o arquivo publicado pelo Cloudflare Pages.


## Licença

© 2026 Yuri Machado. Todos os direitos reservados. Veja o arquivo LICENSE.

O `index.html` publicado é gerado com o código ofuscado e travado no domínio do site (`npm run build`).
