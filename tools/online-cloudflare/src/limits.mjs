// 무료 사용량을 지키는 상한. 공식 한도는 2026-12-24에 Cloudflare 문서 원본에서 확인했다(README 참고).
// 아래 상한 값은 모두 제안이다. 우리 추정치일 뿐 Cloudflare 청구 화면의 숫자가 아니다.
export const FREE=Object.freeze({gbSecondsPerDay:13000,requestsPerDay:100000,workerRequestsPerDay:100000,messagesPerRequest:20,gbPerObject:0.128});
export const LIMITS=Object.freeze({
  rooms:4, probes:4,               // 동시에 열 수 있는 방과 연결 시험 수
  roomSeconds:30*60, probeSeconds:60, // 방 하나가 가장 오래 살아 있을 수 있는 시간
  dailyShare:0.8,                  // 하루 무료 한도의 80%까지만 새 방에 쓴다
  beatMs:60_000, staleMs:150_000, tombstoneMs:3600_000,
});
export const dayOf=t=>new Date(t).toISOString().slice(0,10); // 공식 초기화 시각 = 00:00 UTC
export const maxSeconds=(kind,l=LIMITS)=>kind==='probe'?l.probeSeconds:l.roomSeconds;
// 이미 쓴 양 + 열려 있는 방이 끝까지 쓸 수 있는 양 + 새 방 하나. 이 합이 상한을 넘으면 새 방만 막는다.
export function hasBudget({seconds,requests,worker},openSeconds,kind,l=LIMITS){
  const gb=(seconds+openSeconds+maxSeconds(kind,l))*FREE.gbPerObject;
  return gb<=FREE.gbSecondsPerDay*l.dailyShare&&requests<FREE.requestsPerDay*l.dailyShare&&worker<FREE.workerRequestsPerDay*l.dailyShare;
}
