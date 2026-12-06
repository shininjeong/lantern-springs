import type { BathId } from "./layout";

// 손님 = 우리 옛이야기 속 신령 5분. 차례대로 나루터에 와요.
// patience: 태운 뒤 탕에 들어갈 때까지 기다려 주는 시간(초)
// bumpCost: 덜컹(부딪힘) 한 번에 줄어드는 인내심(초)
export interface God {
  bath: BathId;
  model: string; // GLB 안 모델 이름
  name: string;
  mood: string;
  patience: number;
  bumpCost: number;
  tipPerStar: number; // 별 하나에 엽전 몇 냥
  hover: number; // 떠 있는 높이(m)
  lines: { board: string; bump: string; hurry: string; thanks: [string, string, string] };
}

export const GODS: God[] = [
  {
    bath: "open",
    model: "god_mountain",
    name: "산신령님",
    mood: "느긋함",
    patience: 80,
    bumpCost: 4,
    tipPerStar: 10,
    hover: 0.1,
    lines: {
      board: "허허, 노천탕까지 부탁하네. 천천히 가도 괜찮네",
      bump: "어이쿠, 수염 엉키겠네!",
      hurry: "허허… 이러다 산에 해 뜨겠구먼",
      thanks: ["흠, 그럭저럭이구먼", "고맙네, 젊은이", "허허! 산삼 같은 솜씨로구나!"],
    },
  },
  {
    bath: "herb",
    model: "god_wind",
    name: "영등할매님",
    mood: "급함",
    patience: 42,
    bumpCost: 4,
    tipPerStar: 10,
    hover: 0.35,
    lines: {
      board: "약초탕! 바람보다 빨리 가 봐!",
      bump: "에구머니!",
      hurry: "아이고 답답해! 바람이 더 빠르겠네!",
      thanks: ["늦었지만 봐줄게", "제법 빠르구나!", "바람처럼 날랬어! 최고야!"],
    },
  },
  {
    bath: "fall",
    model: "god_hearth",
    name: "조왕신님",
    mood: "깐깐함",
    patience: 62,
    bumpCost: 10,
    tipPerStar: 10,
    hover: 0.1,
    lines: {
      board: "폭포탕으로. 덜컹거리면 불씨 꺼진다",
      bump: "덜컹! 살살 좀 가게!",
      hurry: "불씨 꺼지겠네, 서두르게",
      thanks: ["불 조절이 엉망이었네", "음, 따끈하니 괜찮았네", "불맛 나는 솜씨야! 훌륭해"],
    },
  },
  {
    bath: "herb",
    model: "god_moon",
    name: "달님",
    mood: "수줍음",
    patience: 60,
    bumpCost: 6,
    tipPerStar: 10,
    hover: 0.25,
    lines: {
      board: "저… 약초탕까지… 부탁해요",
      bump: "앗…!",
      hurry: "구름 뒤에 숨고 싶어요…",
      thanks: ["…고마워요", "덕분에 환해졌어요", "오늘 밤 제일 밝게 비춰 줄게요!"],
    },
  },
  {
    bath: "open",
    model: "god_dragon",
    name: "용왕님",
    mood: "호탕함",
    patience: 55,
    bumpCost: 5,
    tipPerStar: 20,
    hover: 0.1,
    lines: {
      board: "하하! 노천탕으로 가자! 파도처럼 달려라!",
      bump: "하하, 파도 타는 맛이로군!",
      hurry: "바다가 기다리다 마르겠구나!",
      thanks: ["다음엔 더 빨리 오너라", "시원하구나! 고맙다", "하하하! 용궁 잔치에 초대하마!"],
    },
  },
];

// 남은 인내심 비율 → 별 1~3개 (인내심이 바닥나도 별 1개, 판은 계속)
export function starsFor(ratio: number) {
  return ratio >= 0.5 ? 3 : ratio >= 0.2 ? 2 : 1;
}
