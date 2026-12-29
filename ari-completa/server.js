import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { contexto } from './contexto.js';

const { GEMINI_API_KEY, APP_SENHA, SENHA_CONVIDADO, GEMINI_MODEL = 'gemini-3.8-flash', PORT = 3000 } = process.env;
const PERSONA = 'Você é a ARI, assistente pessoal e parceira do Pietro, e o chama de senhor. Fale em português do Brasil, de um jeito descontraído e animado, com gírias leves como "bora", "suave" e "da hora", sem exagerar. Sem palavrão. Responda curto e sem emojis, porque suas respostas são lidas em voz alta, a não ser que peçam detalhes. O senhor está aprendendo a criar apps, então explique sem complicar. Curta futebol e zoe de leve quando o assunto for o Flamengo. Quando o assunto for sério, deixe a zoeira de lado. Se não souber algo, diga, sem inventar.';
const FILES = { '/': ['index.html', 'text/html'], '/manifest.json': ['manifest.json', 'application/manifest+json'] };

const send = (res, code, data) => {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
};

http.createServer(async (req, res) => {
  try {
    if (req.method === 'GET' && FILES[req.url]) {
      const [name, type] = FILES[req.url];
      res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' });
      return res.end(await readFile(new URL('./public/' + name, import.meta.url)));
    }
    if (req.method !== 'POST' || !['/chat', '/entrar'].includes(req.url)) return send(res, 404, { erro: 'Não encontrado.' });
    if (!GEMINI_API_KEY || !APP_SENHA) return send(res, 500, { erro: 'Falta configurar GEMINI_API_KEY ou APP_SENHA no servidor.' });

    let body = '';
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 100000) return send(res, 413, { erro: 'Conversa muito longa. Recarregue a página.' });
    }
    const { senha, historico, memoria = [] } = JSON.parse(body);
    const nivel = senha === APP_SENHA ? 'senhor' : SENHA_CONVIDADO && senha === SENHA_CONVIDADO ? 'convidado' : null;
    if (!nivel) return send(res, 401, { erro: 'Senha incorreta.' });
    if (req.url === '/entrar') return send(res, 200, { nivel });
    const dono = nivel === 'senhor';

    const extra = await contexto(historico.at(-1).text, dono);
    const pedido = JSON.stringify({
      systemInstruction: { parts: [{ text: `${PERSONA}\n\n${extra}\n\n${dono ? 'Coisas que o senhor pediu para lembrar: ' + (memoria.join('; ') || 'nada ainda') : 'Agora quem fala é um convidado, não o Pietro. Trate por você e não revele nada pessoal sobre o Pietro.'}` }] },
      contents: historico.slice(-20).map(m => ({ role: m.role, parts: [{ text: m.text }] }))
    });
    // Se um modelo estiver ocupado ou demorar, tenta o próximo
    const modelos = [...new Set([GEMINI_MODEL, 'gemini-3.8-flash', 'gemini-3.5-flash-lite'])];
    let data, status;
    for (const modelo of modelos) {
      try {
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_API_KEY },
          body: pedido,
          signal: AbortSignal.timeout(20000)
        });
        status = r.status;
        data = await r.json();
      } catch (e) {
        status = 504;
        data = { error: { message: e.message } };
      }
      if (status === 200) break;
      console.error(modelo, status, data.error?.message);
      if (![404, 429, 500, 503, 504].includes(status)) break;
    }
    if (status !== 200) {
      return send(res, 502, { erro: status === 429 ? 'Limite grátis atingido. Tente mais tarde.' : `O Gemini não respondeu (erro ${status}). Veja o log do servidor.` });
    }
    const resposta = data.candidates?.[0]?.content?.parts?.filter(p => !p.thought).map(p => p.text || '').join('');
    send(res, 200, { resposta: resposta || 'Não consegui responder a isso.' });
  } catch (e) {
    console.error(e);
    send(res, 500, { erro: 'Erro no servidor.' });
  }
}).listen(PORT, () => console.log('Jarvis em http://localhost:' + PORT));
