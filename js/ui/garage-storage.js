// The garage only changes appearance through the existing career Web Lock.
import { readCareer, garageViewFromCareer, equipLiveryInCareer, equipHelmetInCareer } from './career-storage.js?v=helmet4';
export function readGarage(options={}){
  return garageViewFromCareer(readCareer(options.storage));
}
export const equipGarageLivery = equipLiveryInCareer;
export const equipGarageHelmet = equipHelmetInCareer;
