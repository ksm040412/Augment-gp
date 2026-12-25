// Only public game assets needed by the opt-in drive screen. No directory listings,
// other HTML apps, operator files, credentials, docs, maps or arbitrary root paths.
import {open,realpath} from 'node:fs/promises';
import {pipeline} from 'node:stream/promises';
import {fileURLToPath} from 'node:url';
import {extname,resolve,sep} from 'node:path';
const root=fileURLToPath(new URL('../../',import.meta.url));
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'application/javascript; charset=utf-8',
  '.json':'application/json','.bin':'application/octet-stream','.glb':'model/gltf-binary','.svg':'image/svg+xml',
  '.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.woff2':'font/woff2','.ttf':'font/ttf'};
// 서버와 Cloudflare 정적 파일 복사가 함께 쓰는 허용 목록
export function isDriveAsset(path){
  if(!/^\/[A-Za-z0-9_./-]+$/.test(path)||path.slice(1).split('/').some(part=>!part||part[0]==='.'))return false;
  const ext=extname(path);
  return ['/online-o1.html','/online-test.html'].includes(path)||['/css/main.css','/css/online-o1.css','/css/online-test.css','/css/ag06-hud.css','/css/ag07-race.css','/css/ag06-augments.css','/trial-ui/style.css','/trial-ui/art.js','/trial-ui/assets/barlow-subset.ttf'].includes(path)||
       (path.startsWith('/js/')&&ext==='.js')||(path.startsWith('/vendor/three/')&&ext==='.js')||
       (path==='/data/tracks.json'||path==='/data/ag07-courses.json')||(path.startsWith('/art/')&&['.bin','.json','.glb','.svg','.png','.jpg','.webp','.woff2'].includes(ext));
}
export async function serveDriveAsset(raw,res){
  const path=raw.split('?')[0],ext=extname(path);
  if(!isDriveAsset(path))return false;
  let f;
  try{
    const actual=await realpath(resolve(root,'.'+path));
    if(actual!==resolve(root,'.'+path)||!actual.startsWith(resolve(root)+sep))return false;
    f=await open(actual);const stat=await f.stat();
    if(!stat.isFile())return false;
    res.writeHead(200,{'content-type':types[ext],'content-length':stat.size,
      'cache-control':'public, max-age=0, must-revalidate'});
    // FileHandle stays streaming/backpressured; do not retain meshes per user.
    await pipeline(f.createReadStream({autoClose:false}),res);
    return true;
  }catch{return res.headersSent;}
  finally{await f?.close().catch(()=>{});}
}
