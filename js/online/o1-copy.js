// 글을 복사한다. 복사가 막힌 기기에서는 글을 골라 두고 직접 복사하게 한다.
export async function copyText(text,button,label,host){
  let done=false;
  try{await navigator.clipboard.writeText(text);done=true;}
  catch{
    const box=document.createElement('textarea');box.value=text;box.readOnly=true;box.className='o1-copy-box';host.append(box);box.select();
    try{done=document.execCommand('copy');}catch{}
    if(done)box.remove();else{box.setAttribute('aria-label','길게 눌러 복사할 글');setTimeout(()=>box.remove(),20000);}
  }
  button.textContent=done?'복사했어요':'직접 복사해 주세요';setTimeout(()=>{button.textContent=label;},2500);
  return done;
}
