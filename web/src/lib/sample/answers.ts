// The made-up questions with their answers, and the office's made-up question log.
import type { Citation, QuestionEntry, Sentence, Source } from '../reader-types';
import { bestPassage, place, projects, referenceOf, VERSION } from './archive';

const cite = (source: number, doc_id: number, text?: string, quoted = true): Citation => {
  const { start_byte, byte_length } = place(doc_id, text ?? bestPassage[doc_id]!);
  return {
    source,
    passage: { start_byte, byte_length },
    quote: text && quoted ? { text, start_byte } : null,
  };
};
const says = (text: string, ...citations: Citation[]): Sentence => ({
  text,
  citations,
  checked: true,
});
const sourcesOf = (...doc_ids: number[]): Source[] =>
  doc_ids.map((id, i) => ({ ...referenceOf(id), number: i + 1 }));

export interface SampleAnswer {
  /** A question that holds one of these words gets this answer. */
  words: string[];
  /** The question by itself, shown when it was asked as a follow-up. */
  standalone: string;
  found: number[];
  sentences: Sentence[];
  sources: Source[];
}

const fee: SampleAnswer = {
  words: ['설계비', '얼마', '계약 금액'],
  standalone: '가나다 주택의 설계비는 얼마였나요?',
  found: [103, 101, 102, 104],
  sentences: [
    says(
      '가나다 주택의 설계비는 모두 5,400만 원이며 부가가치세는 따로입니다.',
      cite(1, 103, '설계비를 육백만 원 늘려 모두 오천사백만 원(₩54,000,000)으로 한다.'),
      cite(2, 101),
    ),
    says(
      '처음 계약은 4,800만 원이었고, 지하 주차장이 더해지면서 600만 원이 늘었습니다.',
      cite(1, 103, '지하 주차장이 추가됨에 따라', false),
      cite(2, 101),
    ),
  ],
  sources: sourcesOf(103, 101),
};

const end: SampleAnswer = {
  words: ['언제', '끝', '준공', '사용승인', '기간'],
  standalone: '가나다 주택은 언제 끝났나요?',
  found: [104, 101, 103],
  sentences: [
    says(
      '가나다 주택은 2024년 9월 12일에 사용승인을 받아 끝났습니다.',
      cite(1, 104, '가나다 주택은 2024년 9월 12일에 사용승인을 받았다.'),
    ),
    says(
      '공사는 2023년 11월에 시작했습니다.',
      cite(1, 104, '공사는 2023년 11월에 시작하여 열 달 남짓 걸렸다.', false),
    ),
  ],
  sources: sourcesOf(104),
};

const pay: SampleAnswer = {
  words: ['나눠', '나누', '지급', '대금'],
  standalone: '가나다 주택의 설계비는 어떻게 나눠 받았나요?',
  found: [101, 103],
  sentences: [
    says(
      '네 번에 나눠 받았습니다. 계약 때 20%, 기본설계 뒤 30%, 허가 뒤 30%, 실시설계 뒤 20%입니다.',
      cite(1, 101, '갑은 설계비를 네 번에 나누어 지급한다.'),
    ),
    says(
      '늘어난 600만 원은 마지막 대금과 함께 받았습니다.',
      cite(1, 101, '실시설계 도서를<br>받았을 때 | 20%'),
      cite(2, 103, '늘어난 금액은 실시설계 도서를 받았을 때 함께 지급한다.', false),
    ),
  ],
  sources: sourcesOf(101, 103),
};

const facade: SampleAnswer = {
  words: ['외장', '외벽', '테라코타', '패널'],
  standalone: '라마바 사옥의 외장재는 무엇으로 정했나요?',
  found: [202, 201, 102],
  sentences: [
    says(
      '라마바 사옥의 정면은 테라코타, 나머지 세 면은 알루미늄 패널로 정했습니다.',
      cite(1, 202, '발주처는 정면은 테라코타로, 나머지 세 면은 알루미늄 패널로 하기로 정하였다.'),
    ),
    says(
      '테라코타는 값이 가장 높지만 20년 유지 비용이 가장 낮았기 때문입니다.',
      cite(1, 202, '<td>테라코타</td><td>34</td><td>4</td>', false),
    ),
    says(
      '다만 가장 무거워 바탕 철물과 앵커를 더 써야 합니다.',
      cite(1, 202, '가장 무겁다<br>(바탕 철물 &amp; 앵커를 더 쓴다)'),
    ),
  ],
  sources: sourcesOf(202),
};

const permit: SampleAnswer = {
  words: ['어린이집', '허가', '소방', '보완'],
  standalone: '차카타 어린이집은 허가 때 무엇을 보완했나요?',
  found: [401],
  sentences: [
    says(
      '2층 보육실에서 밖으로 바로 나가는 피난 계단을 하나 더 두었고, 보완에 38일이 걸렸습니다.',
      cite(1, 401, '보완에 걸린 시간은 모두 38일이었다.'),
    ),
  ],
  sources: sourcesOf(401),
};

/** Looked through in this order: the rarer words first. */
const known = [facade, permit, pay, end, fee];

/** The answer for a question whose subject the sample does not know: it says that it is a sample. */
const other = (question: string): SampleAnswer => ({
  words: [],
  standalone: question,
  found: [103, 101, 202, 401],
  sentences: [
    says(
      '지금은 견본 화면이라 이 질문의 답은 준비되어 있지 않습니다. 이 자리에 짧은 답이 나옵니다.',
      cite(1, 101),
    ),
  ],
  sources: sourcesOf(101),
});

/** Picks the answer of a question; a follow-up that names no project is made to stand alone. */
export function answerTo(
  question: string,
  followUp: boolean,
): SampleAnswer & { rewritten: string | null } {
  const a = known.find((k) => k.words.some((w) => question.includes(w))) ?? other(question);
  const named = projects.some((p) => [p.name, ...p.aliases].some((n) => question.includes(n)));
  if (!followUp || named) return { ...a, rewritten: null };
  return { ...a, rewritten: a.words.length ? a.standalone : `앞 질문에 이어서: ${question}` };
}

const entry = (
  n: number,
  conversation: number,
  asked_at: string,
  person: string,
  a: SampleAnswer,
  rest: Partial<QuestionEntry> = {},
): QuestionEntry => ({
  question_id: `sample-${n}`,
  conversation_id: `sample-${conversation}`,
  asked_at,
  database_version: VERSION,
  person,
  question: a.standalone,
  status: 'answered',
  sentences: a.sentences,
  sources: a.sources,
  rating: null,
  resolution: null,
  ...rest,
});

export const ME = '홍길동';

/** The log, newest first. */
export const log: QuestionEntry[] = [
  entry(9, 9, '2026-12-15T16:20:00+09:00', '김견본', permit, { rating: 'good' }),
  entry(8, 8, '2026-12-15T11:05:00+09:00', '이보기', other('파하 카페의 공사비는 얼마였나요?'), {
    status: 'not_in_passages',
    sentences: [],
    sources: [],
    rating: 'bad',
  }),
  entry(7, 6, '2026-12-14T14:12:00+09:00', ME, pay),
  entry(6, 6, '2026-12-14T14:10:00+09:00', ME, fee, { rating: 'good' }),
  entry(5, 5, '2026-12-12T09:41:00+09:00', '박예시', end, {
    question: '가나다 주택 하자 점검은 언제 하나요?',
    rating: 'bad',
  }),
  entry(4, 4, '2026-12-11T17:30:00+09:00', ME, facade, { rating: 'good' }),
  entry(3, 3, '2026-12-10T10:02:00+09:00', '최보기', facade, {
    question: '라마바 사옥 외벽 공사 기간은 얼마나 잡았나요?',
    rating: 'bad',
  }),
  entry(2, 2, '2026-12-09T15:55:00+09:00', '김견본', fee),
  entry(1, 1, '2026-12-08T13:24:00+09:00', ME, permit, { rating: 'good' }),
];
