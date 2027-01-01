// NİTRO ROTASI — tek tıkla yerel oynatma sunucusu (Node.js gerekir)
// index.html'e çift tıklamak (file://) tarayıcı güvenliği yüzünden GLB/HDRI yükleyemez;
// bu sunucu oyunu http://localhost üzerinden açar.
const http = require('http'), fs = require('fs'), path = require('path'), cp = require('child_process');
const root = __dirname;
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8',
  '.glb': 'model/gltf-binary', '.hdr': 'application/octet-stream', '.ktx2': 'application/octet-stream', '.wasm': 'application/wasm'
};
let port = 8123;

function open(url) {
  try {
    if (process.platform === 'win32') cp.exec('start "" "' + url + '"');
    else if (process.platform === 'darwin') cp.exec('open "' + url + '"');
    else cp.exec('xdg-open "' + url + '"');
  } catch (e) {}
}

function start() {
  const server = http.createServer(function (req, res) {
    let urlPath;
    try { urlPath = decodeURIComponent(req.url.split('?')[0]); } catch (e) { urlPath = '/'; }
    if (urlPath === '/') urlPath = '/index.html';
    const file = path.normalize(path.join(root, urlPath));
    if (file.indexOf(root + path.sep) !== 0) { res.writeHead(403); res.end(); return; }
    fs.stat(file, function (err, st) {
      if (err || !st.isFile()) { res.writeHead(404); res.end('bulunamadi'); return; }
      res.writeHead(200, {
        'Content-Type': types[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'Content-Length': st.size,
        'Cache-Control': 'no-store'
      });
      if (req.method === 'HEAD') { res.end(); return; }
      fs.createReadStream(file).pipe(res);
    });
  });
  server.on('error', function (e) {
    if (e.code === 'EADDRINUSE' && port < 8135) { port++; start(); return; }
    console.error('Sunucu baslatilamadi: ' + e.message);
    process.exit(1);
  });
  server.listen(port, '127.0.0.1', function () {
    const url = 'http://localhost:' + port + '/';
    console.log('NITRO ROTASI hazir: ' + url);
    console.log('Oyun tarayicida aciliyor... Bu pencereyi kapatma.');
    if (!process.env.NITRO_NO_OPEN) open(url);
  });
}
start();
