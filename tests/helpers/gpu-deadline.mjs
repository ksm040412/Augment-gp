// Node-side deadline also catches a renderer whose event loop cannot service
// the test-only frame's own mirror timeout.
export async function deadline(promise,ms,label){
  let timer;
  try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label+' exceeded '+ms+' ms')),ms);})]);}
  finally{clearTimeout(timer);}
}
