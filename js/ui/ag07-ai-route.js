import { isTrialAiPolicy } from '../sim/ai-policy.js?v=4';

// Deliberate, versioned opt-in for standalone AG07 races. Never allow a
// policy change to reach the existing championship checkpoint protocol.
export function resolveAg07AiPolicy(params,{ag07Ready=false,practice=false,seasonRoute=false}={}){
  const values=params.getAll('ai');
  if(!ag07Ready||practice||seasonRoute||params.has('season')||params.has('seasonRound'))return 'legacy';
  return values.length===1&&isTrialAiPolicy(values[0])?values[0]:'legacy';
}

const labels=Object.freeze({
  'competition-v1':'기존 v1 시험',
  'competition-v2':'v2 · 전술만',
  'competition-v2-personality':'v2 · 개성만',
  'competition-v2-blend':'v2 · 전술 + 완화된 개성',
  'competition-v3-release':'v3 · 복귀 상태 고착 해소',
  'competition-v4':'v4 · 선제 추월 판단',
  'competition-v3-hold':'v3 · 현재 라인 유지와 추월 판단',
});
export function ag07AiTrialLabel(policy){
  return Object.hasOwn(labels,policy)?labels[policy]:null;
}
