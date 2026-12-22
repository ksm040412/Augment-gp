// Optional read-only, local Linux operator tool. No sockets, secrets, args/environment logging,
// or public metrics endpoints. Run beside the actual server while another device drives.
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {setTimeout as wait} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';
const round=n=>Math.round(100*n)/100;
export function readStat(stat,status){
  // Linux comm (2) is parenthesized and can contain spaces/parentheses.
  const f=stat.slice(stat.lastIndexOf(')')+2).trim().split(/\s+/),rr=/^VmRSS:\s+(\d+)\s+kB$/m.exec(status);
  const user=Number(f[11]),system=Number(f[12]),start=f[19];
  if(!Number.isSafeInteger(user)||user<0||!Number.isSafeInteger(system)||system<0||!/^\d+$/.test(start)||!rr)throw Error('Incompatible Linux /proc counters');
  return {cpuTicks:user+system,start,rssKiB:Number(rr[1])};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const pid=Number(process.argv[2]),seconds=Number(process.argv[3]??30);
  if(process.platform!=='linux'||!Number.isSafeInteger(pid)||pid<1||!Number.isInteger(seconds)||seconds<2||seconds>900)throw Error('Linux only: node operator-process-sample.mjs SERVER_PID [2..900 seconds]');
  const hz=Number(execFileSync('getconf',['CLK_TCK'],{encoding:'utf8'}));if(!(hz>0))throw Error('CLK_TCK unavailable');
  const get=()=>({...readStat(readFileSync('/proc/'+pid+'/stat','utf8'),readFileSync('/proc/'+pid+'/status','utf8')),at:performance.now()});
  const first=get();let last=first,peak=first.rssKiB;
  for(let n=0;n<seconds;n++){
    await wait(1000);last=get();if(last.start!==first.start||last.cpuTicks<first.cpuTicks)throw Error('Server process restarted; discard measurement');
    peak=Math.max(peak,last.rssKiB);
  }
  const span=last.at-first.at,cpuMs=(last.cpuTicks-first.cpuTicks)*1000/hz;
  console.log(JSON.stringify({utc:new Date().toISOString(),method:'Linux local /proc; one PID, one-second RSS samples; not whole-machine utilization or container quota',
    wallMs:round(span),cpuMs:round(cpuMs),cpuPercentOfOneCore:round(100*cpuMs/span),rssStartMiB:round(first.rssKiB/1024),
    rssEndMiB:round(last.rssKiB/1024),rssPeakSampledMiB:round(peak/1024)}));
}
