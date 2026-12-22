// Deliberately no imports from championship, career, physics or official records.
// Monotonic, per-lesson markers: completing lesson B in one tab cannot erase A
// in another. A skip is not a pass, and never downgrades a previous pass.
const PREFIX = 'agp:academy:v1:';
const cache = new Map();
const valid = n => Number.isInteger(n) && n >= 1 && n <= 8;
const getStore = name => { try { return globalThis[name]; } catch { return null; } };
export function createAcademyStore(local, temporary, memory = new Map()) {
  const read = (store, k) => { try { return store?.getItem(PREFIX + k); } catch { return null; } };
  const values = k => [read(local,k), read(temporary,k), memory.get(k)];
  // Only the resume pointer is mutable. Compare revisions across storage scopes;
  // recovery of an old readable local copy must not hide newer tab progress.
  function latest() {
    let head={rev:0,active:0};
    for(const raw of values('resume')) {
      if(typeof raw!=='string'||!/^\d{1,15}:[0-8]$/.test(raw))continue;
      const [rev,active]=raw.split(':').map(Number);
      if(rev>head.rev)head={rev,active};
    }
    return head;
  }
  function setActive(n){return write('resume',(latest().rev+1)+':'+n);}
  function end(n,kind){
    if(!valid(n))throw RangeError('lesson');
    const scope=write(kind+n,'1');
    if(latest().active===n)setActive(0);
    return scope;
  }
  function write(k, v) {
    memory.set(k,v);
    for (const [s,scope] of [[local,'local'],[temporary,'tab']]) {
      try { if (s) { s.setItem(PREFIX+k,v); return scope; } } catch { /* try the next scope */ }
    }
    return 'memory';
  }
  const marker = (n, state) => valid(n) && values(state + n).includes('1');
  return {
    snapshot() {
      const rows = Array.from({length:8},(_,i)=>marker(i+1,'pass')?'completed':marker(i+1,'skip')?'skipped':marker(i+1,'start')?'started':'new');
      // Current is a resumable lesson, not a physical position or mid-lesson save.
      const recent = latest().active, upcoming = rows.findIndex(s=>s==='new'||s==='started');
      return {rows, offered:values('offered').includes('1'), graduated:rows[7]==='completed',
        current:valid(recent) ? recent : upcoming < 0 ? 1 : upcoming+1};
    },
    dismiss() { return write('offered','1'); },
    start(n) {
      if (!valid(n)) throw RangeError('lesson');
      write('offered','1'); write('start'+n,'1'); return setActive(n);
    },
    skip(n) { return end(n,'skip'); },
    complete(n) { return end(n,'pass'); }
  };
}
export const academyStore = () => createAcademyStore(getStore('localStorage'),getStore('sessionStorage'),cache);
