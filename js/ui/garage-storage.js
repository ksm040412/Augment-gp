// The garage only changes appearance through the existing career Web Lock.
import { readCareer, garageViewFromCareer, equipLiveryInCareer } from './career-storage.js?v=garage3';
export function readGarage(options={}){
  return garageViewFromCareer(readCareer(options.storage));
}
export const equipGarageLivery = equipLiveryInCareer;
