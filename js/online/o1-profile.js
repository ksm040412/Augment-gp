// 운전자 한 명을 보여 주는 작은 그림과 글자. 색은 게임의 스킨·헬멧 목록에서만 온다. 닉네임은 늘 글자로만 넣는다.
import {findGarageLivery} from '../sim/garage-liveries.js';
import {findGarageHelmet} from '../sim/garage-helmets.js';
const CAR='<path class="tire" d="M7 2h10v6H7zM7 24h10v6H7zM45 1h13v7H45zM45 24h13v7H45z"/><path class="c1" d="M4 13h13l8-4h12l7-3h9v20h-9l-7-3H25l-8-4H4z"/><path class="c0" d="M4 14h16l9-3h15v10H29l-9-3H4z"/><path class="c2" d="M2 5h5v22H2zM56 6h5v20h-5z"/><path class="c3" d="M30 15.2h18v1.6H30z"/><ellipse class="cab" cx="31" cy="16" rx="4.4" ry="3.2"/>';
const HEAD='<path class="c0" d="M4 19C4 9 11 3 19 3c9 0 14 7 14 15l-1 5H18l-2 6H8c-3-2-4-6-4-10z"/><path class="c1" d="M8 29c-3-2-4-6-4-10l12 3 2 1-2 6z"/><path class="c2" d="M12 4.6C14 3.600 16.500 3 19 3c2 0 4 .4 5.500 1.100L9 15z"/><path class="visor" d="M17 13.500h15.600c.5 2 .5 4.500.2 6.500H18.500c-1.500-1.700-2-4.200-1.500-6.500z"/>';
function art(kind,row){
  const box=document.createElement('span');box.className='o1-art o1-art-'+kind;box.setAttribute('aria-hidden','true');
  box.innerHTML='<svg viewBox="0 0 '+(kind==='car'?'64 32':'36 32')+'">'+(kind==='car'?CAR:HEAD)+'</svg>';
  row.colors.forEach((c,i)=>box.style.setProperty('--c'+i,c));return box;
}
const el=(tag,cls,text='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=text;return n;};
export const lookText=p=>findGarageLivery(p.livery).name+' · '+findGarageHelmet(p.helmet).name;
export const personArt=p=>{const box=el('span','o1-arts');box.append(art('car',findGarageLivery(p.livery)),art('helmet',findGarageHelmet(p.helmet)));box.title=lookText(p);return box;};
// tag: '나'·'상대' 같은 짧은 표시, note: 준비 상태 같은 한 줄
export function personCard(person,{tag='',note='',state=''}={}){
  const card=el('div','o1-person'),text=el('div','o1-person-text'),name=el('b','o1-person-name');
  if(state)card.dataset.state=state;
  if(!person){card.dataset.state='empty';text.append(el('b','o1-person-name',note));card.append(text);return card;}
  const nick=el('span','o1-nick',person.nickname);nick.title=person.nickname;
  if(tag)name.append(el('i','',tag));name.append(nick);
  text.append(name,el('small','o1-person-look',lookText(person)));
  if(note)text.append(el('small','o1-person-note',note));
  card.dataset.livery=person.livery;card.dataset.helmet=person.helmet;
  card.append(personArt(person),text);return card;
}
