// Provider-neutral O0 transport settings. Public serving is explicit and
// expected to sit behind a trusted HTTPS ingress, never Internet-facing HTTP.
import { timingSafeEqual } from 'node:crypto';

export const O0_PROTOCOL='ag07-o0.2';
const loopback='127.0.0.1';
const accessShape=/^[A-Za-z0-9_-]{24,128}$/;
function secureOrigin(value,name){
  if(typeof value!=='string')throw Error(name+' must be a single HTTPS origin');
  let url;
  try{url=new URL(value);}catch{throw Error(name+' must be a single HTTPS origin');}
  if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash||
     ![url.origin,url.origin+'/'].includes(value))
    throw Error(name+' must be a canonical HTTPS origin with no path, credentials, or query');
  return url;
}
function portOf(input){
  if(typeof input==='string'&&!/^\d{1,5}$/.test(input))throw Error('Invalid PORT');
  const port=Number(input);
  if(!Number.isInteger(port)||port<0||port>65535)throw Error('Invalid PORT');
  return port;
}
export function createO0TransportConfig({port=0,bindHost=loopback,publicOrigin='',allowedOrigins=[],accessToken=''}={}){
  const normalizedPort=portOf(port);
  if(![loopback,'0.0.0.0'].includes(bindHost))throw Error('O0_BIND_HOST must be 127.0.0.1 or 0.0.0.0');
  if(!Array.isArray(allowedOrigins)||allowedOrigins.length>8)throw Error('O0_ALLOWED_ORIGINS accepts up to 8 origins');
  const external=publicOrigin!=='';
  if(!external&&(bindHost!==loopback||allowedOrigins.length||accessToken))
    throw Error('External O0 settings require O0_PUBLIC_ORIGIN');
  const base=external?secureOrigin(publicOrigin,'O0_PUBLIC_ORIGIN'):null;
  if(external&&(typeof accessToken!=='string'||!accessShape.test(accessToken)))
    throw Error('External O0 requires O0_ACCESS_TOKEN (24–128 letters, digits, underscores, or hyphens)');
  const known=new Set(base?[base.origin]:[]);
  for(const value of allowedOrigins)known.add(secureOrigin(value,'O0_ALLOWED_ORIGINS').origin);
  const secret=base?Buffer.from(accessToken):null;
  return Object.freeze({
    port:normalizedPort,bindHost,mode:base?'external':'local',publicOrigin:base?.origin??null,
    acceptsHost:(host,boundPort)=>base?host===base.host:host===('localhost:'+boundPort)||host===(loopback+':'+boundPort),
    acceptsOrigin:(origin,boundPort)=>origin===undefined||(base?known.has(origin):
      origin==='http://localhost:'+boundPort||origin==='http://'+loopback+':'+boundPort),
    acceptsTlsIngress:(isTls,forwardedProto)=>!base||isTls===true||forwardedProto==='https',
    verifyAccess:value=>{
      if(!secret)return true;
      if(typeof value!=='string'||!accessShape.test(value))return false;
      const provided=Buffer.from(value);
      return provided.length===secret.length&&timingSafeEqual(provided,secret);
    },
  });
}
export function readO0Env(env=process.env){
  // Only the optional address discovery uses Render metadata. The trusted
  // origin and admission policy still go through the same portable validator.
  const bindHost=env.O0_BIND_HOST??loopback;
  const discoveredOrigin=bindHost==='0.0.0.0'&&env.RENDER_SERVICE_TYPE==='web'
    ? env.RENDER_EXTERNAL_URL??'' : '';
  if(env.O1_ENABLED!==undefined&&!['0','1'].includes(env.O1_ENABLED))throw Error('O1_ENABLED must be 0 or 1');
  const settings={
    ...(env.O1_ENABLED!==undefined?{driveEnabled:env.O1_ENABLED==='1'}:{}),
    port:env.PORT??env.O0_PORT??'8787',
    bindHost,
    publicOrigin:env.O0_PUBLIC_ORIGIN??discoveredOrigin,
    allowedOrigins:env.O0_ALLOWED_ORIGINS?.split(',').map(s=>s.trim()).filter(Boolean)??[],
    accessToken:env.O0_ACCESS_TOKEN??'',
  };
  createO0TransportConfig(settings); // fail before acquiring any listener
  return settings;
}
