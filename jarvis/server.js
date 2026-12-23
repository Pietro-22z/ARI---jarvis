import http from 'node:http';
import { readFile } from 'node:fs/promises';

const { GEMINI_API_KEY, APP_SENHA, GEMINI_MODEL = 'gemini-3.8-flash', PORT = 3000 } = process.env;
const PERSONA = 'Você é o Jarvis, assistente pessoal. Responda em português do Brasil, de forma curta, educada e com um leve humor. Se não souber algo, diga.';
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
    if (req.method !== 'POST' || req.url !== '/chat') return send(res, 404, { erro: 'Não encontrado.' });
    if (!GEMINI_API_KEY || !APP_SENHA) return send(res, 500, { erro: 'Falta configurar GEMINI_API_KEY ou APP_SENHA no servidor.' });

    let body = '';
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 100000) return send(res, 413, { erro: 'Conversa muito longa. Recarregue a página.' });
    }
    const { senha, historico } = JSON.parse(body);
    if (senha !== APP_SENHA) return send(res, 401, { erro: 'Senha incorreta.' });

    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_API_KEY },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: PERSONA }] },
        contents: historico.slice(-20).map(m => ({ role: m.role, parts: [{ text: m.text }] }))
      })
    });
    const data = await r.json();
    if (!r.ok) {
      console.error(data.error?.message);
      return send(res, 502, { erro: r.status === 429 ? 'Limite grátis atingido. Tente mais tarde.' : `O Gemini recusou o pedido (erro ${r.status}). Veja o log do servidor.` });
    }
    const resposta = data.candidates?.[0]?.content?.parts?.filter(p => !p.thought).map(p => p.text || '').join('');
    send(res, 200, { resposta: resposta || 'Não consegui responder a isso.' });
  } catch (e) {
    console.error(e);
    send(res, 500, { erro: 'Erro no servidor.' });
  }
}).listen(PORT, () => console.log('Jarvis em http://localhost:' + PORT));
