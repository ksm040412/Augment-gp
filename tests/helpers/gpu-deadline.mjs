// Node-side deadline also catches a renderer whose event loop cannot service
// the test-only frame's own mirror timeout.
export async function deadline(promise,ms,label){
  let timer;
  try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label+' exceeded '+ms+' ms')),ms);})]);}
  finally{clearTimeout(timer);}
}

// Context loss may invalidate an in-flight DevTools evaluation. Schedule
// cleanup separately and verify the actual lost-context flag, not just the
// return value of the dispose invocation.
export async function disposeScene(page,label){
  await deadline(page.evaluate(()=>{setTimeout(()=>__gpuBenchFrame.dispose(),0);}),30000,label+' dispose request');
  await deadline(page.waitForFunction(()=>__gpuBenchFrame.contextReleased,{},{timeout:90000}),100000,label+' context release');
}
