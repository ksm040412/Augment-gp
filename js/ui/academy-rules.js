// 단계표 수업의 공통 규칙과 표시 도우미. 시간·거리·속도 수치는 모두 제안이며 근거는 docs/DRIVING-ACADEMY.md 에 있다.
export const kmh=v=>Math.round(v*3.6);
export const sec=ticks=>(ticks/60).toFixed(1)+'초';
export const OFF_ROAD_TICKS=30; // 제안: 도로를 0.5초 이상 벗어나면 그 단계만 다시
export const HANDS_ON_TICKS=30; // 제안: 직접 조작한 시간이 0.5초보다 짧은 통과는 인정하지 않는다

// 모든 주행 단계의 공통 실패: 접촉(벽·차), 0.5초 이상 이탈, 복구 사용
export function cleanFail(x){
  if(x.contacts)return '다른 차와 닿았어요. 조금 더 떨어져 달려 보세요.';
  if(x.walls)return '벽에 부딪혔어요. 조금 더 일찍 속도를 줄이고 도로 안쪽으로 달려 보세요.';
  if(x.recovered)return '복구를 써서 위치가 바뀌었어요. 이 단계를 처음부터 다시 해요.';
  if(x.offTicks>=OFF_ROAD_TICKS)return '도로를 벗어났어요. 속도를 더 줄이고 흰 선 안쪽으로 달려 보세요.';
  return null;
}
