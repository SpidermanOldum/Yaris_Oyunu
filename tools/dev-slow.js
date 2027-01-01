const http=require('http');
http.createServer(function(req,res){
  if(req.url.indexOf('/slow.js')===0){
    setTimeout(function(){ res.writeHead(200,{'Content-Type':'text/javascript'}); res.end('window.__slow=1;'); }, 9000);
    return;
  }
  res.writeHead(404); res.end('x');
}).listen(8125,'127.0.0.1',function(){ console.log('slow server 8125 up'); });
