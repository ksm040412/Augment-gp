import tracks from '../../../data/tracks.json' with { type: 'json' };
export function readFileSync(target){
  if(String(target).endsWith('/data/tracks.json'))return JSON.stringify(tracks);
  throw Error('workerd 검사에는 이 파일이 없습니다: '+target);
}
