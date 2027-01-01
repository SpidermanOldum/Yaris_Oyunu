// GeÃ§ici geliÅŸtirme sunucusu: statik dosyalar + /slow.js gecikmesi (ekran gÃ¶rÃ¼ntÃ¼sÃ¼ testleri iÃ§in)
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json',
  '.glb': 'model/gltf-binary', '.hdr': 'application/octet-stream', '.txt': 'text/plain; charset=utf-8'
};
http.createServer(function (req, res) {
  let u = decodeURIComponent(req.url.split('?')[0]);
  if (u === '/slow.js') {
    setTimeout(function () { res.writeHead(200, { 'Content-Type': 'text/javascript' }); res.end('window.__slow=1;'); }, 7000);
    return;
  }
  if (u === '/') u = '/index.html';
  const file = path.normalize(path.join(root, u));
  if (file.indexOf(root) !== 0) { res.writeHead(403); res.end(); return; }
  fs.stat(file, function (e, st) {
    if (e || !st.isFile()) { res.writeHead(404); res.end('yok'); return; }
    res.writeHead(200, {
      'Content-Type': types[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Content-Length': st.size, 'Cache-Control': 'no-store'
    });
    fs.createReadStream(file).pipe(res);
  });
}).listen(8123, '127.0.0.1', function () { console.log('dev server 8123'); });


