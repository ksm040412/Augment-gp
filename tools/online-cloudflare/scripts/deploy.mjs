// 사용자가 고른 배포 전용 브랜치에서만 배포한다. main에 병합해도 여기서 멈춘다.
import { spawnSync } from 'node:child_process';
export const RELEASE_BRANCH='cloudflare-release';
export const mayDeploy=env=>env.WORKERS_CI==='1'&&env.WORKERS_CI_BRANCH===RELEASE_BRANCH;
if(import.meta.main??process.argv[1]?.endsWith('deploy.mjs')){
  if(!mayDeploy(process.env)){
    console.error('배포하지 않았습니다. 배포는 Cloudflare에서 '+RELEASE_BRANCH+' 브랜치로만 합니다. 지금 브랜치: '+(process.env.WORKERS_CI_BRANCH??'알 수 없음'));
    process.exit(1);
  }
  const r=spawnSync('npx',['wrangler','deploy'],{stdio:'inherit'});process.exit(r.status??1);
}
