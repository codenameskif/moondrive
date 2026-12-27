globalThis.fetch = async () => { throw new Error('Network disabled for local test'); };
const http=require('node:http'),https=require('node:https'),net=require('node:net'),tls=require('node:tls');
const deny=()=>{throw new Error('External network disabled for local test')};
// Test suite uses in-process stubs; block outbound HTTP(S)/raw TLS sockets.
http.request=deny; http.get=deny; https.request=deny; https.get=deny; tls.connect=deny;
const connect=net.Socket.prototype.connect;
net.Socket.prototype.connect=function(...args){const a=args[0]; if(typeof a==='object' && a && a.path && !a.port) return connect.apply(this,args); if(typeof a==='string' && a.startsWith('/'))return connect.apply(this,args); return deny();};
