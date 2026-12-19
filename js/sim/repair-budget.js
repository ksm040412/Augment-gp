// Read the selector that actually owns this car (player and AI use independent
// selection sessions). Never make a second writable balance for service.
const readers=new WeakMap();
export function registerRepairBudget(race,carId,read){
  let cars=readers.get(race);
  if(!cars)readers.set(race,cars=new Map());
  cars.set(carId,read);
}
export function repairBudgetOf(race,carId){
  const car=readers.get(race)?.get(carId)?.();
  if(!car)return null;
  const emergencyLaps=Object.freeze([...(car.emergencyLaps??[])]);
  const contractSpend=car.history.reduce((n,r)=>n+(r.gridPlan?r.spentRerolls:0),0);
  // Revision is the number of successful single-slot replacements at an offer;
  // a service debit never increments it. Completed offers record the final id.
  const cardReplacements=car.history.reduce((n,r)=>n+JSON.parse(r.offerId)[3],car.offer?.revision??0);
  return Object.freeze({remainingRerolls:car.remainingRerolls,cardReplacements,contractSpend,emergencyLaps});
}

const EMPTY=Object.freeze([]);
// A held selector has an independent immutable record of every successful
// repair debit, including its actual offer scope and quantized physical result.
// Pair this read with the budget view when validating a recovery checkpoint.
export function repairTradeReceiptsOf(race,carId){
  const car=readers.get(race)?.get(carId)?.();
  return car?car.serviceReceipts??EMPTY:null;
}
