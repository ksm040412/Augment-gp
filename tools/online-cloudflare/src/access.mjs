// 접속 키와 허용 출처. 판정은 Node 서버와 같은 config.mjs가 한다. 키 값은 Cloudflare 비밀 값에만 있다.
import { createO0TransportConfig } from '../../online-o0/config.mjs';
export function accessConfig(env,origin){
  return createO0TransportConfig({bindHost:'0.0.0.0',publicOrigin:origin,accessToken:env.ONLINE_ACCESS_KEY,
    allowedOrigins:(env.ONLINE_ALLOWED_ORIGINS??'').split(',').map(s=>s.trim()).filter(Boolean)});
}
