// A made-up archive: no project, person, file or sentence here is the office's (AGENTS.md, "The repository is
// public"). Both programs' samples read it.
import { byteLength, cutBytes } from '../bytes';
import type {
  ArchiveDocument,
  ArchiveFile,
  Card,
  DatePrecision,
  DocumentRef,
  FileCounts,
  FilePageInput,
  GetDocumentInput,
  Passage,
  ProjectFacts,
  RankedDocument,
  Reason,
  SearchDocumentsOutput,
} from '../reader-types';

export const VERSION = 'sample-2026-12-14';
export const READ_UP_TO = '2026-12-14';
export const BUILT_AT = '2026-12-14T21:40:00+09:00';
const ROOT = '\\\\견본서버\\프로젝트';

/** The API's own way to fail: a code and a sentence that is safe to show. */
export const fail = (code: string, message: string): never => {
  throw { code, message };
};

export const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

export interface SampleProject extends ProjectFacts {
  cards: Card[];
}

export const projects: SampleProject[] = [
  {
    project_id: 1,
    folder_name: '2301 가나다 주택',
    name: '가나다 주택',
    aliases: ['가나다동 단독주택', '홍길동 주택'],
    start_month: '2023-01',
    period: '2023년 1월 ~ 2024년 9월',
    use: '단독주택',
    size: '지상 2층, 지하 1층, 연면적 248㎡',
    client_kind: '개인',
    cards: [
      { field: '기간', text: '2023년 1월 ~ 2024년 9월', doc_ids: [101, 104] },
      { field: '용도', text: '단독주택', doc_ids: [101] },
      { field: '규모', text: '지상 2층, 지하 1층, 연면적 248㎡', doc_ids: [104] },
      { field: '발주처', text: '개인', doc_ids: [101] },
    ],
  },
  {
    project_id: 2,
    folder_name: '2205 라마바 사옥',
    name: '라마바 사옥',
    aliases: ['라마바 본사', 'LMB 사옥'],
    start_month: '2022-05',
    period: '2022년 5월 ~ 2025년 2월',
    use: '업무시설',
    size: '지상 7층, 지하 2층, 연면적 5,320㎡',
    client_kind: '민간 회사',
    cards: [
      { field: '기간', text: '2022년 5월 ~ 2025년 2월', doc_ids: [201] },
      { field: '용도', text: '업무시설', doc_ids: [201] },
      { field: '규모', text: '지상 7층, 지하 2층, 연면적 5,320㎡', doc_ids: [201] },
      { field: '발주처', text: '민간 회사', doc_ids: [201] },
    ],
  },
  {
    project_id: 3,
    folder_name: '2409 사아자 도서관',
    name: '사아자 도서관',
    aliases: ['사아자 작은도서관'],
    start_month: '2024-09',
    period: '2024년 9월 ~ 진행 중',
    use: '도서관',
    size: '지상 3층, 연면적 1,480㎡',
    client_kind: '공공기관',
    cards: [
      { field: '기간', text: '2024년 9월 ~ 진행 중', doc_ids: [301] },
      { field: '용도', text: '도서관', doc_ids: [301] },
      { field: '규모', text: '지상 3층, 연면적 1,480㎡', doc_ids: [301] },
      { field: '발주처', text: '공공기관', doc_ids: [301] },
    ],
  },
  {
    project_id: 4,
    folder_name: '2111 차카타 어린이집',
    name: '차카타 어린이집',
    aliases: ['차카타 보육시설'],
    start_month: '2021-11',
    period: '2021년 11월 ~ 2023년 3월',
    use: '어린이집',
    size: '지상 2층, 연면적 690㎡',
    client_kind: '공공기관',
    cards: [
      { field: '기간', text: '2021년 11월 ~ 2023년 3월', doc_ids: [401] },
      { field: '용도', text: '어린이집', doc_ids: [401] },
      { field: '발주처', text: '공공기관', doc_ids: [401] },
    ],
  },
  {
    project_id: 5,
    folder_name: '2507 파하 카페',
    name: '파하 카페',
    aliases: [],
    start_month: '2025-07',
    period: null,
    use: '근린생활시설',
    size: null,
    client_kind: null,
    cards: [{ field: '용도', text: '근린생활시설', doc_ids: [501] }],
  },
];

interface SampleDocument extends DocumentRef {
  pages: number;
  text: string;
}

const doc = (
  doc_id: number,
  folder: string,
  file_name: string,
  kind: string,
  date: string,
  precision: DatePrecision,
  pages: number,
  text: string,
): SampleDocument => {
  const project = projects.find((p) => p.project_id === Math.floor(doc_id / 100))!;
  return {
    doc_id,
    file_id: doc_id,
    part: null,
    project: { project_id: project.project_id, name: project.name },
    path: `${project.folder_name}\\${folder}\\${file_name}`,
    file_name,
    date,
    date_precision: precision,
    kind,
    pages,
    text,
  };
};

export const documents: SampleDocument[] = [
  doc(
    101,
    '01 계약',
    '가나다 주택 설계 계약서.pdf',
    '계약서',
    '2023-01-16',
    'day',
    9,
    `건축물의 설계 계약서

건축주 홍길동(이하 "갑")과 설계자(이하 "을")는 가나다동 단독주택의 설계에 관하여 다음과 같이 계약한다.

제3조 (계약 금액)
설계비는 금 사천팔백만 원(₩48,000,000)으로 하고 부가가치세는 따로 계산한다. 구조, 기계, 전기 분야의 설계비를 포함하며, 지반 조사와 측량 비용은 포함하지 않는다.

제4조 (대금의 지급)
갑은 설계비를 네 번에 나누어 지급한다. 계약할 때 20%, 기본설계를 마쳤을 때 30%, 건축허가를 받았을 때 30%, 실시설계 도서를 받았을 때 20%로 한다.

| 때 | 비율 |
| --- | --- |
| 계약할 때 | 20% |
| 기본설계를<br>마쳤을 때 | 30% |
| 건축허가를<br>받았을 때 | 30% |
| 실시설계 도서를<br>받았을 때 | 20% |

제5조 (계약의 변경)
건물의 규모나 용도가 바뀌어 설계 업무가 늘어난 때에는 갑과 을이 협의하여 계약 금액을 조정한다.`,
  ),
  doc(
    102,
    '03 회의록',
    '가나다 주택 3차 회의록.hwp',
    '회의록',
    '2023-06-21',
    'day',
    3,
    `3차 설계 회의록

일시: 2023년 6월 21일 오후 2시
참석: 건축주 홍길동, 담당 김견본, 구조 이보기

1. 지하 주차장
건축주가 지하에 차 두 대를 세울 자리를 요청하였다. 지하층을 새로 두면 굴착과 흙막이 설계가 늘어나므로, 추가 설계비를 계산하여 다음 회의 전에 보내기로 하였다.

2. 외벽 재료
벽돌과 노출 콘크리트의 견본을 비교하였고, 벽돌로 정하였다.`,
  ),
  doc(
    103,
    '01 계약',
    '가나다 주택 설계 변경 합의서.pdf',
    '합의서',
    '2023-07-10',
    'day',
    2,
    `설계 변경 합의서

지하 주차장이 추가됨에 따라 갑과 을은 2023년 1월 16일에 맺은 계약을 다음과 같이 바꾼다.

1. 설계비를 육백만 원 늘려 모두 오천사백만 원(₩54,000,000)으로 한다.
2. 늘어난 금액은 실시설계 도서를 받았을 때 함께 지급한다.
3. 나머지 조항은 처음 계약과 같다.`,
  ),
  doc(
    104,
    '06 준공',
    '가나다 주택 준공 보고.docx',
    '보고서',
    '2024-09-30',
    'day',
    12,
    `가나다 주택 준공 보고

가나다 주택은 2024년 9월 12일에 사용승인을 받았다. 공사는 2023년 11월에 시작하여 열 달 남짓 걸렸다.

건물은 지상 2층, 지하 1층이며 연면적은 248제곱미터이다. 외벽은 벽돌, 창은 삼중 유리로 하였다.

하자 점검은 사용승인 뒤 여섯 달과 열두 달에 한 번씩 하기로 건축주와 정하였다.`,
  ),
  doc(
    201,
    '00 제안',
    '라마바 사옥 설계 제안서.pdf',
    '제안서',
    '2022-05-01',
    'month',
    34,
    `라마바 사옥 설계 제안서

업무 범위는 계획설계, 기본설계, 실시설계와 인허가 업무이다. 건물은 지상 7층, 지하 2층, 연면적 5,320제곱미터로 계획한다.

설계 기간은 계약일부터 열한 달로 하고, 인허가에 걸리는 시간은 따로 본다.`,
  ),
  doc(
    202,
    '03 회의록',
    '라마바 사옥 외장재 검토 회의.hwp',
    '회의록',
    '2023-04-18',
    'day',
    4,
    `외장재 검토 회의

일시: 2023년 4월 18일
참석: 발주처 박예시, 담당 김견본, 외장 자문 최보기

알루미늄 패널, 테라코타, 유리 커튼월 세 가지를 비교하였다.

테라코타는 값이 가장 높지만 20년 동안의 유지 비용이 가장 낮았다. 발주처는 정면은 테라코타로, 나머지 세 면은 알루미늄 패널로 하기로 정하였다.

견본은 5월 둘째 주에 현장에서 다시 확인한다.

붙임 1. 재료 비교

<table>
<tr><th rowspan="2">재료</th><th colspan="2">비용 (제곱미터당 만 원)</th><th rowspan="2">살펴볼 점</th></tr>
<tr><td>처음 공사</td><td>20년 유지</td></tr>
<tr><td>알루미늄 패널</td><td>21</td><td>9</td><td>이음매가 보인다</td></tr>
<tr><td>테라코타</td><td>34</td><td>4</td><td>가장 무겁다<br>(바탕 철물 &amp; 앵커를 더 쓴다)</td></tr>
<tr><td>유리 커튼월</td><td>29</td><td>15</td><td>여름에 덥다</td></tr>
</table>

붙임 2. 층별 외벽 면적 (제곱미터)

| 재료 | 지상 1층 | 지상 2층 | 지상 3층 | 지상 4층 | 지상 5층 | 지상 6층 | 지상 7층 | 옥탑 | 합계 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 테라코타 | 96 | 88 | 88 | 88 | 88 | 88 | 80 | 12 | 628 |
| 알루미늄 패널 | 210 | 264 | 264 | 264 | 264 | 264 | 240 | 36 | 1,806 |

붙임 3. 견본 확인 일정 (읽다가 끝이 잘린 표)

<table>
<tr><th>날</th><th>확인할 것</th></tr>
<tr><td>5월 9일</td><td>테라코타 색`,
  ),
  doc(
    301,
    '01 계약',
    '사아자 도서관 설계 용역 계약서.pdf',
    '계약서',
    '2024-09-02',
    'day',
    21,
    `설계 용역 계약서

용역 이름: 사아자 도서관 건립 설계 용역
용역 기간: 계약한 날부터 240일

건물은 지상 3층, 연면적 1,480제곱미터의 도서관으로 한다.

계약 상대자는 용역을 마칠 때까지 매달 말일에 진행 상황을 서면으로 보고하여야 한다.`,
  ),
  doc(
    302,
    '03 회의록',
    '사아자 도서관 자문 회의록.hwp',
    '회의록',
    '2025-02-11',
    'day',
    5,
    `1차 자문 회의록

어린이 열람실은 소리가 나는 공간이므로 일반 열람실과 층을 나누는 것이 좋다는 의견이 있었다.

서가의 무게를 고려하여 열람실 바닥은 일반 사무실보다 큰 하중으로 설계하기로 하였다.`,
  ),
  doc(
    401,
    '02 인허가',
    '차카타 어린이집 협의 기록.hwp',
    '협의 기록',
    '2022-03-08',
    'day',
    6,
    `건축 허가 협의 기록

2022년 3월 8일, 담당 부서와 처음 협의하였다.

소방 부서는 2층 보육실에서 밖으로 바로 나가는 피난 계단을 하나 더 두라고 요구하였다. 도면을 고쳐 3월 29일에 다시 냈고, 4월 15일에 허가를 받았다.

보완에 걸린 시간은 모두 38일이었다.`,
  ),
  doc(
    501,
    '00 제안',
    '파하 카페 상담 기록.docx',
    '상담 기록',
    '2025-07-01',
    'month',
    1,
    `파하 카페 상담 기록

기존 1층 상가를 카페로 고치는 일이다. 규모와 예산은 아직 정하지 않았다.`,
  ),
];

const reference = ({ pages, text, ...ref }: SampleDocument): DocumentRef => ref;

export const documentOf = (doc_id: number): SampleDocument =>
  documents.find((d) => d.doc_id === doc_id) ?? fail('not_found', '문서를 찾을 수 없습니다.');

export const referenceOf = (doc_id: number): DocumentRef => reference(documentOf(doc_id));

/** Where a text stands in a document, in bytes. A sample that names a text its document lacks is a mistake. */
export function place(doc_id: number, text: string): Passage {
  const whole = documentOf(doc_id).text;
  const at = whole.indexOf(text);
  if (at < 0) throw new Error(`sample: document ${doc_id} does not hold "${text}"`);
  return { start_byte: byteLength(whole.slice(0, at)), byte_length: byteLength(text), text };
}

export async function getDocument(input: GetDocumentInput): Promise<ArchiveDocument> {
  await wait(250);
  if (input.database_version !== undefined && input.database_version !== VERSION)
    fail('not_found', '답변에 사용한 자료를 찾을 수 없습니다.');
  const d = documentOf(input.doc_id);
  const bytes = byteLength(d.text);
  const start = input.start_byte ?? 0;
  const end = Math.min(input.end_byte ?? bytes, bytes);
  return {
    ...reference(d),
    database_version: VERSION,
    folder: `${ROOT}\\${d.path.split('\\').slice(0, -1).join('\\')}`,
    pages: d.pages,
    char_count: d.text.length,
    byte_count: bytes,
    copies: [],
    versions: [],
    start_byte: start,
    end_byte: end,
    more: false,
    text: cutBytes(d.text, start, end - start)[1],
  };
}

/** The best passage of each document, as the search gives it. */
export const bestPassage: Record<number, string> = {
  101: '설계비는 금 사천팔백만 원(₩48,000,000)으로 하고 부가가치세는 따로 계산한다.',
  102: '추가 설계비를 계산하여 다음 회의 전에 보내기로 하였다.',
  103: '설계비를 육백만 원 늘려 모두 오천사백만 원(₩54,000,000)으로 한다.',
  104: '가나다 주택은 2024년 9월 12일에 사용승인을 받았다.',
  201: '설계 기간은 계약일부터 열한 달로 하고, 인허가에 걸리는 시간은 따로 본다.',
  202: '발주처는 정면은 테라코타로, 나머지 세 면은 알루미늄 패널로 하기로 정하였다.',
  301: '용역 기간: 계약한 날부터 240일',
  302: '어린이 열람실은 소리가 나는 공간이므로 일반 열람실과 층을 나누는 것이 좋다는 의견이 있었다.',
  401: '보완에 걸린 시간은 모두 38일이었다.',
  501: '규모와 예산은 아직 정하지 않았다.',
};

export function searchResult(doc_ids: number[]): SearchDocumentsOutput {
  const found: RankedDocument[] = doc_ids.map((id, i) => ({
    ...referenceOf(id),
    rank: i + 1,
    passages: [place(id, bestPassage[id]!)],
    copies: [],
  }));
  return {
    database_version: VERSION,
    read_up_to: READ_UP_TO,
    projects: found[0]?.project ? [found[0].project] : [],
    documents: found,
    project_facts: [],
    weak_match: false,
  };
}

// Files that were not read, by project: name, folder, why, size.
const unread: [number, string, string, Reason, number][] = [
  [1, '가나다 주택 배치.3dm', '04 3D', 'model', 182_400_000],
  [1, '대지 남쪽 1.jpg', '05 사진', 'photograph', 6_200_000],
  [1, '대지 남쪽 2.jpg', '05 사진', 'photograph', 5_900_000],
  [1, '거실 투시도.png', '05 사진', 'render', 14_800_000],
  [1, '설계 계약서 사본.pdf', '01 계약', 'duplicate', 1_900_000],
  [1, '지반 조사 원본.pdf', '02 조사', 'too_large', 890_000_000],
  [2, '사옥 전체.3dm', '04 3D', 'model', 420_000_000],
  [2, '정면 투시도.png', '05 그림', 'render', 22_000_000],
  [2, '옛 면적표.hwp', '02 계획', 'error', 48_000],
  [3, '도서관 모형 사진.jpg', '05 사진', 'photograph', 7_100_000],
  [3, '빈 문서.docx', '03 회의록', 'empty', 12_000],
  [4, '구조 계산.abc', '02 구조', 'no_reader', 640_000],
  [4, '준공 사진.jpg', '05 사진', 'photograph', 8_300_000],
  [5, '상가 현황.jpg', '05 사진', 'photograph', 4_400_000],
];

const file = (
  project_id: number,
  file_id: number,
  path: string,
  size_bytes: number,
  date: string,
  reason: Reason | null,
): ArchiveFile => {
  const p = projects.find((x) => x.project_id === project_id)!;
  const name = path.split('\\').at(-1)!;
  return {
    file_id,
    project: { project_id, name: p.name },
    path,
    folder: path.slice(0, -name.length - 1),
    name,
    extension: name.split('.').at(-1)!,
    size_bytes,
    modified_at: `${date}T10:00:00+09:00`,
    state: reason ? 'not_read' : 'read',
    reason,
    date,
    date_precision: 'day',
    doc_ids: reason ? [] : [file_id],
  };
};

const files: ArchiveFile[] = [
  ...documents.map((d) =>
    file(d.project!.project_id, d.file_id, d.path, d.pages * 210_000, d.date!, null),
  ),
  ...unread.map(([project_id, name, folder, reason, size], i) => {
    const p = projects.find((x) => x.project_id === project_id)!;
    const path = `${p.folder_name}\\${folder}\\${name}`;
    return file(project_id, 9001 + i, path, size, '2024-02-05', reason);
  }),
];

export const countsOf = (list: ArchiveFile[]): FileCounts => {
  const not_read: FileCounts['not_read'] = {};
  for (const f of list) if (f.reason) not_read[f.reason] = (not_read[f.reason] ?? 0) + 1;
  return { files: list.length, read: list.filter((f) => f.state === 'read').length, not_read };
};

export const filesOf = (project_id: number): ArchiveFile[] =>
  files.filter((f) => f.project?.project_id === project_id);

export function filePage(project_id: number, { cursor, limit = 100 }: FilePageInput) {
  if (!projects.some((p) => p.project_id === project_id))
    fail('not_found', '프로젝트를 찾을 수 없습니다.');
  const rows = filesOf(project_id);
  const start = cursor === undefined ? 0 : rows.findIndex((f) => String(f.file_id) === cursor);
  if (start < 0 || !Number.isInteger(limit) || limit < 1 || limit > 200)
    fail('bad_input', '잘못된 파일 목록 범위입니다.');
  const next = rows[start + limit];
  return {
    files: rows.slice(start, start + limit),
    next_cursor: next ? String(next.file_id) : null,
  };
}
