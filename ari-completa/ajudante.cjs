// Ajudante da ARI: roda no PC e abre programas do menu Iniciar
const http = require('http');
const { execFile, spawn } = require('child_process');
const SITE = 'https://ari-jarvis.onrender.com'; // só este site pode pedir coisas
const BLOQUEADOS = /powershell|prompt de comando|command prompt|terminal|git bash|git cmd|regist|regedit|uninstall|desinstal|executar/i;
const limpar = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');

const listar = () => new Promise((ok, erro) => execFile('powershell.exe',
  ['-NoProfile', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-StartApps | ConvertTo-Json'],
  (e, saida) => e ? erro(e) : ok([].concat(JSON.parse(saida)).filter(a => !BLOQUEADOS.test(a.Name)))));

http.createServer((req, res) => {
  if (req.headers.origin !== SITE) { res.writeHead(403); return res.end(); }
  res.setHeader('Access-Control-Allow-Origin', SITE);
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  let corpo = '';
  req.on('data', c => { corpo += c; if (corpo.length > 1000) req.destroy(); });
  req.on('end', async () => {
    try {
      const nome = limpar(JSON.parse(corpo).nome);
      const apps = await listar();
      const app = nome && (apps.find(a => limpar(a.Name) === nome) || apps.find(a => limpar(a.Name).includes(nome)));
      if (app) {
        spawn('explorer.exe', ['shell:AppsFolder\\' + app.AppID]);
        console.log('Abrindo', app.Name);
      }
      res.end(JSON.stringify({ aberto: app ? app.Name : null }));
    } catch (e) {
      console.error(e.message);
      res.writeHead(500); res.end();
    }
  });
}).listen(4321, '127.0.0.1', () => console.log('Ajudante da ARI ligado. Feche esta janela para desligar.'));
