// 온라인 화면에 필요한 공개 파일만 dist로 복사한다. 허용 목록은 Node 서버(o1-static.mjs)와 같다.
import { cp, mkdir, readdir, rm, writeFile, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDriveAsset } from '../../online-o0/o1-static.mjs';
const root=fileURLToPath(new URL('../../../',import.meta.url));
export async function buildAssets(out=fileURLToPath(new URL('../dist/',import.meta.url))){
  await rm(out,{recursive:true,force:true});
  const files=[];
  async function walk(dir){
    for(const e of await readdir(join(root,dir),{withFileTypes:true})){
      const p=dir?dir+'/'+e.name:e.name;
      if(e.isDirectory()){if(dir||['art','css','data','js','trial-ui','vendor'].includes(e.name))await walk(p);}
      else if(e.isFile()&&isDriveAsset('/'+p))files.push(p);
    }
  }
  await walk('');
  let bytes=0,largest=0;
  for(const p of files){
    const to=join(out,p),size=(await stat(join(root,p))).size;bytes+=size;largest=Math.max(largest,size);
    await mkdir(dirname(to),{recursive:true});await cp(join(root,p),to);
  }
  await writeFile(join(out,'_headers'),'/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  X-Robots-Tag: noindex\n');
  if(largest>25*1024*1024||files.length>20000)throw Error('Workers Free 정적 파일 한도를 넘었습니다');
  return {files:files.length,bytes,largest};
}
if(process.argv[1]===fileURLToPath(import.meta.url))console.log('정적 파일',await buildAssets());
