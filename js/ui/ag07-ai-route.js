// Deliberate, versioned opt-in for standalone AG07 races. Never allow a
// policy change to reach the existing championship checkpoint protocol.
export function resolveAg07AiPolicy(params,{ag07Ready=false,practice=false,seasonRoute=false}={}){
  const values=params.getAll('ai');
  if(!ag07Ready||practice||seasonRoute||params.has('season')||params.has('seasonRound'))return 'legacy';
  return values.length===1&&values[0]==='competition-v1'?'competition-v1':'legacy';
}
