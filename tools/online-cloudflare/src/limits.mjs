// 무료 사용량을 지키는 상한. 공식 한도는 2026-12-24에 Cloudflare 문서 원본에서 확인했다(README 참고).
// 아래 상한 값은 모두 제안이다. 우리 추정치일 뿐 Cloudflare 청구 화면의 숫자가 아니다.
export const FREE=Object.freeze({gbSecondsPerDay:13000,requestsPerDay:100000,workerRequestsPerDay:100000,messagesPerRequest:20,gbPerObject:0.128});
export const LIMITS=Object.freeze({
  rooms:4, probes:4,               // 동시에 열 수 있는 방과 연결 시험 수
  roomSeconds:30*60, probeSeconds:60, // 방 하나가 가장 오래 살아 있을 수 있는 시간
  dailyShare:0.8,                  // 하루 무료 한도의 80%까지만 새 방에 쓴다
  // 접속 키가 없는 입장을 지키는 값. 같은 인터넷 주소(같은 집·같은 사지방) 단위로 센다.
  tryWindowMs:10*60_000,           // 이 시간 안의 횟수를 센다
  wrongCodes:12,                   // 틀린 방 코드
  creates:8,                       // 방 만들기
  ownRooms:3,                      // 한 곳에서 만들어 동시에 열어 둘 수 있는 방
  tryKeepMs:3600_000,              // 횟수 기록을 지우는 시간
  // 연결이 하나도 없는 방은 70~140초 뒤 메모리에서 내려갈 수 있다(Cloudflare 문서, 2026-12-25 확인). 이 간격으로 깨워 둔다.
  wakeMs:30_000,
  beatMs:60_000, staleMs:150_000, tombstoneMs:3600_000,
});
// 방 목록 객체를 부르기 전에 worker가 기억으로 거르는 값(같은 인터넷 주소, src/gate.mjs). 맞는 코드도 센다. 모두 제안이다.
// 동시에 여는 방이 4개(8명)뿐이다. 재접속은 한 번 끊길 때 한 사람이 최대 8번쯤 시도하므로 8명이 함께 두 번 끊겨도 막히지 않게 넉넉히 둔다.
// 하루 값을 한 곳이 다 써도 하루 요청 상한 80,000의 10%다: (600+1200+200+2000)×2 = 8,000.
export const GATE=Object.freeze({windowMs:10*60_000,places:5000,kinds:Object.freeze({
  join:{window:30,day:600}, resume:{window:120,day:1200}, create:{window:20,day:200},
  socket:{window:200,day:2000},    // 방 주소에 바로 연결. 참가·만들기·재접속마다 한 번씩 뒤따른다
  key:{window:30,day:200},         // 접속 키를 쓰는 연결 시험과 비상 스위치
})});
// 친구 기능의 상한. 방과 따로 센다. 방은 하루 한도의 80%까지 쓰므로 친구는 남은 20% 안에서만 쓴다(값은 모두 제안, docs/ONLINE-FRIENDS.md).
// 하루 쓰기 10만 행·읽기 500만 행은 계정 전체 한도이고, 넘으면 방도 열리지 않는다(Cloudflare 문서, 2026-12-26 확인).
export const FRIENDS=Object.freeze({
  friends:50, pending:20, blocks:100, devices:10,
  tokenDays:365,                   // 이 기간 한 번도 쓰지 않은 기기의 번호표는 만료
  windowMs:10*60_000,              // 아래 다섯 값은 이 시간 안의 횟수
  creates:5, wrongBackups:8, newBackups:5, wrongCodes:12, asks:30,
  perMinute:60, dayPerPlace:1000,  // 같은 인터넷 주소의 요청
  dayRequests:10_000, dayReads:1_000_000, dayWrites:30_000, dayNew:300,
  dayNewPerPlace:30,               // 한 곳이 하루 새 ID를 다 써서 다른 사람이 못 만드는 일을 막는다
});
export const dayOf=t=>new Date(t).toISOString().slice(0,10); // 공식 초기화 시각 = 00:00 UTC
export const maxSeconds=(kind,l=LIMITS)=>kind==='probe'?l.probeSeconds:l.roomSeconds;
// 이미 쓴 양 + 열려 있는 방이 끝까지 쓸 수 있는 양 + 새 방 하나. 이 합이 상한을 넘으면 새 방만 막는다.
export function hasBudget({seconds,requests,worker},openSeconds,kind,l=LIMITS){
  const gb=(seconds+openSeconds+maxSeconds(kind,l))*FREE.gbPerObject;
  return gb<=FREE.gbSecondsPerDay*l.dailyShare&&requests<FREE.requestsPerDay*l.dailyShare&&worker<FREE.workerRequestsPerDay*l.dailyShare;
}
