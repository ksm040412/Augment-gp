// 메뉴 화면 공통: 이 기기를 처음 쓰는 사람에게는 지난 패치노트를 알리지 않도록 표시한다.
// '메인 메뉴'는 어디서 들어왔든 앱 홈(app.html) 하나다. 각 화면의 HTML 이 바로 연결하므로 여기서 링크를 바꾸지 않는다.
import { rememberFirstVisit } from './patch-notes.js';

if (globalThis.document) rememberFirstVisit();
