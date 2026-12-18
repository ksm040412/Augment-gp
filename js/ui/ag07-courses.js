// Private AG07 course roster; original TRACK TEST 05 order and labels.
const source=[
  {
    "id": "harbor-ring",
    "ko": "하버 링",
    "en": "Harbor Ring",
    "label": "입문",
    "level": 1,
    "accent": "#53d4f9",
    "tag": "해안 · 헤어핀",
    "hint": "직선 끝 거리판을 보며 헤어핀 제동 시점을 익혀 보세요.",
    "palette": null,
    "order": 1,
    "raceRound": 1,
    "scene": "harbor"
  },
  {
    "id": "aero-field",
    "ko": "에어로 필드",
    "en": "Aero Field",
    "label": "초급",
    "level": 2,
    "accent": "#75dcf6",
    "tag": "활주로 · 고속 곡선",
    "hint": "넓은 고속 곡선에서 브레이크보다 미리 방향을 잡아 속도를 이어가세요.",
    "palette": {
      "floorHeight": -2,
      "sky": "#91cde9",
      "haze": "#cadce3",
      "sea": "#9eab79",
      "grass": "#9eab79",
      "curbRed": "#ef6749",
      "asphalt": "#4a515f",
      "wall": "#e9e7dd"
    },
    "order": 2,
    "raceRound": 2,
    "scene": "aero-field"
  },
  {
    "id": "ridge-park",
    "ko": "리지 파크",
    "en": "Ridge Park",
    "label": "중급",
    "level": 3,
    "accent": "#adf076",
    "tag": "산악 · 연속 S자",
    "hint": "연속 S자에서는 다음 코너를 위해 첫 코너 출구에 여유를 두세요.",
    "palette": {
      "floorHeight": -12,
      "sky": "#71b5e3",
      "haze": "#d1e8ec",
      "sea": "#547944",
      "grass": "#8aa647",
      "curbRed": "#ff6739",
      "asphalt": "#484e58",
      "wall": "#b6c4bc"
    },
    "order": 3,
    "raceRound": 2,
    "scene": "ridge-park"
  },
  {
    "id": "copper-works",
    "ko": "코퍼 웍스",
    "en": "Copper Works",
    "label": "중급",
    "level": 3,
    "accent": "#ffa873",
    "tag": "산업단지 · 직각 코너",
    "hint": "짧은 직선에선 늦게 제동하는 것보다 차를 일찍 펴고 가속하는 게 중요해요.",
    "palette": {
      "floorHeight": -0.1,
      "sky": "#dfac7d",
      "haze": "#ba9077",
      "sea": "#63534a",
      "grass": "#9c7356",
      "curbRed": "#bb5329",
      "asphalt": "#4c4345",
      "wall": "#ab8b77"
    },
    "order": 4,
    "raceRound": 4,
    "scene": "copper-works"
  },
  {
    "id": "salt-run",
    "ko": "솔트 런",
    "en": "Salt Run",
    "label": "중급",
    "level": 3,
    "accent": "#a4e2f1",
    "tag": "소금평원 · 두 개의 긴 직선",
    "hint": "앞 코너 탈출 속도가 다음 직선 내내 이어져요. 출구를 넓게 쓰세요.",
    "palette": {
      "floorHeight": -2,
      "sky": "#628ebd",
      "haze": "#e8c29f",
      "sea": "#e6ded2",
      "grass": "#e6ded2",
      "curbRed": "#e67b43",
      "asphalt": "#515567",
      "wall": "#f1e3c9"
    },
    "order": 5,
    "raceRound": 5,
    "scene": "salt-run"
  },
  {
    "id": "crescent-bay",
    "ko": "크레센트 베이",
    "en": "Crescent Bay",
    "label": "상급",
    "level": 4,
    "accent": "#68ead4",
    "tag": "해안 절벽 · 조여지는 곡선",
    "hint": "긴 곡선은 갈수록 조여요. 초반에 안쪽으로 붙기보다 나중에 안쪽을 찍으세요.",
    "palette": {
      "floorHeight": -12,
      "sky": "#83c8df",
      "haze": "#c9e0d6",
      "sea": "#247d89",
      "grass": "#9bac76",
      "curbRed": "#f56f48",
      "asphalt": "#454d56",
      "wall": "#d1c6aB"
    },
    "order": 6,
    "raceRound": 6,
    "scene": "crescent-bay"
  },
  {
    "id": "red-quarry",
    "ko": "레드 쿼리",
    "en": "Red Quarry",
    "label": "상급",
    "level": 4,
    "accent": "#ff927a",
    "tag": "채석장 · 반대 방향 헤어핀",
    "hint": "첫 헤어핀을 빠져나올 때부터 반대편 두 번째 헤어핀을 준비하세요.",
    "palette": {
      "floorHeight": -12,
      "sky": "#eab785",
      "haze": "#e5c6af",
      "sea": "#a26f53",
      "grass": "#bc7b52",
      "curbRed": "#f36946",
      "asphalt": "#44454a",
      "wall": "#ccaf94"
    },
    "order": 7,
    "raceRound": 7,
    "scene": "red-quarry"
  },
  {
    "id": "lumen-city",
    "ko": "루멘 시티",
    "en": "Lumen City",
    "label": "상급",
    "level": 4,
    "accent": "#e4a1ff",
    "tag": "야간 도심 · 복합 코너",
    "hint": "긴 직선 뒤 좁아지는 코너에 대비해 일찍 감속하세요.",
    "palette": {
      "floorHeight": -0.1,
      "sky": "#090e25",
      "haze": "#333360",
      "sea": "#141b31",
      "grass": "#345056",
      "curbRed": "#f15287",
      "asphalt": "#343952",
      "wall": "#6b7694"
    },
    "order": 8,
    "raceRound": 3,
    "scene": "lumen-city"
  },
  {
    "id": "glass-gate",
    "ko": "글라스 게이트",
    "en": "Glass Gate",
    "label": "최상급",
    "level": 5,
    "accent": "#aef9b5",
    "tag": "온실 정원 · 두 종류의 시케인",
    "hint": "첫 시케인의 리듬을 두 번째에 그대로 쓰지 마세요. 코너 사이 간격이 달라요.",
    "palette": {
      "floorHeight": -3,
      "sky": "#86c9d2",
      "haze": "#daece9",
      "sea": "#557a65",
      "grass": "#829851",
      "curbRed": "#ef745c",
      "asphalt": "#475362",
      "wall": "#b6c7bd"
    },
    "order": 9,
    "raceRound": 9,
    "scene": "glass-gate"
  },
  {
    "id": "meridian-gp",
    "ko": "메리디언 GP",
    "en": "Meridian GP",
    "label": "최상급",
    "level": 5,
    "accent": "#ffd47d",
    "tag": "대형 경기장 · 종합 기술",
    "hint": "고속 곡선, 정밀 제동, 연속 전환을 지나 마지막 추월 직선의 탈출 속도를 살리세요.",
    "palette": {
      "floorHeight": -0.1,
      "sky": "#9cc4e4",
      "haze": "#adcdde",
      "sea": "#546d59",
      "grass": "#7e9e5a",
      "curbRed": "#c64244",
      "asphalt": "#414a55",
      "wall": "#d5dadf"
    },
    "order": 10,
    "raceRound": 10,
    "scene": "meridian-gp"
  }
];
export const AG07_COURSES=Object.freeze(source.map(course=>Object.freeze({...course,palette:course.palette?Object.freeze(course.palette):null})));
const byId=new Map(AG07_COURSES.map(course=>[course.id,course]));
export const ag07CourseFor=id=>typeof id==='string'?byId.get(id)??null:null;
export function selectedAG07Course(params){return ag07CourseFor(params?.get('track'))??AG07_COURSES[0];}
