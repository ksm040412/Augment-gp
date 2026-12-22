// Academy-only metre coordinates shared by the completion checks and world-space renderer.
// These are training aids, not modifications to the official track or physics.
export const CORNER_TARGETS=Object.freeze({
  braking:Object.freeze({start:730,end:915}),
  apex:Object.freeze({start:980,end:1035}),
  exit:Object.freeze({start:1050,end:1170})
});
// The Harbor start straight is flat at s=250..340, with 15 m of asphalt.
// It leaves ~110 m of real approach when the preceding steering drill is done
// at the normal training pace. The marker and predicate never move.
export const STOP_TARGET=Object.freeze({start:250,end:340,startDist:250,endDist:340,entryDist:65});
export function insideStopTarget(target,dist,surface,arc=dist){
  return !!target&&surface==='asphalt'&&dist>=target.startDist&&dist<=target.endDist&&arc>=target.start&&arc<=target.end;
}
