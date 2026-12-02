// Bloqueia o acesso público aos arquivos de código-fonte e de projeto.
export async function onRequest(ctx) {
  return new Response('Não encontrado', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex' } });
}
