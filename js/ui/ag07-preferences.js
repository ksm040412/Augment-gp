// Only explicit AG07 choices belong in storage, never resolved URL/default
// values. Previous versions did not persist these settings on any route.
import { raceFormat } from '../sim/race-format.js';

export const AG07_PREFS_KEY='augment-gp.ag07-controls.v1';
const defaults=Object.freeze({camera:'cockpit',rearView:true,ag07Sound:true,ag07Volume:'normal'});
// 단일 경기에서 마지막으로 고른 경기 길이. 고른 적이 없으면 비워 둔다(기본 10랩은 race-format.js)
const saved=[...Object.keys(defaults),'raceLaps'];
const raceCameras=['tcam','cockpit'];
const inspectionCameras=['overview','straight','left','right','tour'];
const volumes=['quiet','normal','loud'];

function valid(key,value){
  if(key==='camera')return raceCameras.includes(value);
  if(key==='ag07Volume')return volumes.includes(value);
  if(key==='raceLaps')return raceFormat(value)!==null;
  return (key==='rearView'||key==='ag07Sound')&&typeof value==='boolean';
}
function clean(data){
  const result={};
  for(const key of saved){
    if(data&&Object.hasOwn(data,key)&&valid(key,data[key]))result[key]=data[key];
  }
  return result;
}
function browserStorage(){
  try{return globalThis.localStorage;}catch{return null;}
}
function read(storage){
  try{return clean(JSON.parse(storage?.getItem(AG07_PREFS_KEY)??'null'));}catch{return {};}
}
export function readAG07Preferences(storage=browserStorage()){
  return read(storage);
}
export function saveAG07Preference(key,value,storage=browserStorage()){
  if(!valid(key,value)||!storage)return false;
  try{
    storage.setItem(AG07_PREFS_KEY,JSON.stringify({...read(storage),[key]:value}));
    return true;
  }catch{return false;}
}
export function resolveAG07Preferences(params,saved={}){
  const result={...defaults,...clean(saved)};
  const camera=params.get('cam');
  if(raceCameras.includes(camera)||inspectionCameras.includes(camera))result.camera=camera;
  const rear=params.get('rear'),sound=params.get('sound');
  // The older rear=15/20 flags remain independent renderer cadence limits.
  if(rear==='0'||rear==='1')result.rearView=rear==='1';
  if(sound==='0'||sound==='1')result.ag07Sound=sound==='1';
  return result;
}
