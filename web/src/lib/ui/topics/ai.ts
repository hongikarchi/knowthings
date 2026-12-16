/* Topic: AI 화면 (AI). Registry and behaviour; the look is in ai.css.
   What a person sees while working with an assistant: the box to ask in, the wait, the answer as it
   comes, and what can be done with it. Nothing pretends: the wait shows real seconds, an answer
   only streams while it is being written, and every movement stops on its own or when stopped. */
import { UI, type Topic, type El, type Props } from '../ui';

const { icon, attrs, esc, $, $$, on } = UI;

const Q = '1층 면적 합계 알려줘';
const A =
  '1층 바닥 면적은 412.6㎡입니다. 계단실 18.2㎡와 승강기 홀 9.4㎡를 넣었고, 바깥 테라스는 뺐습니다.';
const VERSIONS = [
  '1층 바닥 면적은 412.6㎡입니다. 계단실과 승강기 홀을 넣었습니다.',
  '합계 412.6㎡. 방 14곳, 공용 2곳을 더한 값입니다.',
  '1층은 412.6㎡로, 2층보다 31㎡ 넓습니다.',
];
const THOUGHT = '평면도에서 면적 표를 찾고, 계단실을 넣을지 확인함.';

const ib = (cls: string, glyph: string, label: string, more = '') =>
  `<button type="button" class="${cls}" aria-label="${label}"${more}>${icon(glyph)}</button>`;
const stateTag = (s: string) =>
  (
    ({
      running: UI.tag('info', '답하는 중'),
      done: UI.tag('ok', '완료'),
      stopped: UI.tag('warn', '멈춤'),
      failed: UI.tag('danger', '실패'),
    }) as Record<string, string>
  )[s] || '';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* writes text into el a few letters at a time; returns a stop function. Not a loop: it ends. */
const stream = (el: El, text: string, done?: ((i: number) => void) | null, from = 0) => {
  let i = from,
    t = 0;
  const step = () => {
    i = Math.min(text.length, i + 1 + Math.floor(Math.random() * 3));
    el.textContent = text.slice(0, i);
    if (i < text.length) t = window.setTimeout(step, 28);
    else done && done(i);
  };
  t = window.setTimeout(step, 28);
  return () => {
    clearTimeout(t);
    return i;
  };
};

/* ---------- the components ---------- */

const promptInput = (p: Props) => {
  const filled = p.state !== 'empty',
    running = p.state === 'running';
  return `<div ${attrs('prompt-input', p)}>${p['has-target'] === 'true' ? `<div class="ui-prompt-input__targets"><span class="ui-prompt-input__target">${icon('box')}1층 평면<button type="button" aria-label="1층 평면 빼기">${icon('close')}</button></span></div>` : ''}<textarea rows="1" aria-label="질문" placeholder="무엇이든 물어보세요">${filled && !running ? Q : ''}</textarea><div class="ui-prompt-input__foot">${ib('ui-prompt-input__tool', 'paperclip', '파일 붙이기')}<span class="ui-prompt-input__say" data-say>${running ? '답하는 중' : 'Enter 보내기'}</span>${running ? ib('ui-prompt-input__send', 'stop', '멈추기', ' data-stop') : ib('ui-prompt-input__send', 'arrow-up', '보내기', filled ? '' : ' disabled')}</div></div>`;
};

const thinking = (p: Props, text = THOUGHT) =>
  `<details ${attrs('thinking-indicator', p)}><summary>${p.state === 'thinking' ? '<i class="ui-thinking-indicator__spin" aria-hidden="true"></i><span data-word>생각하는 중</span>' : `${icon('chevron-right')}<span data-word>4초 동안 생각함</span>`}<span class="ui-tabular" data-sec>${p.state === 'thinking' ? '2초' : ''}</span></summary><p>${text}</p></details>`;

const streaming = (p: Props) =>
  `<div ${attrs('streaming-response', p)}><p class="ui-streaming-response__text"><span data-text>${p.state === 'streaming' ? A.slice(0, 34) : p.state === 'stopped' ? A.slice(0, 40) : A}</span><i class="ui-streaming-response__caret" aria-hidden="true"></i></p><div class="ui-streaming-response__foot">${p.state === 'streaming' ? `${stateTag('running')}<button type="button" class="ui-streaming-response__act" data-stop>${icon('stop')}멈추기</button>` : p.state === 'stopped' ? `${stateTag('stopped')}<button type="button" class="ui-streaming-response__act" data-go>이어 쓰기</button>` : `<button type="button" class="ui-streaming-response__act" data-go>${icon('refresh')}다시 받기</button>`}</div></div>`;

const suggestions = [
  ['면적 합계', '1층 면적 합계 알려줘'],
  ['법규 검토', '이 대지에 걸리는 법규 뽑아줘'],
  ['도면 정리', '도면 이름을 번호 순으로 정리해줘'],
];
const suggested = (p: Props) =>
  `<div ${attrs('suggested-prompts', p)} role="group" aria-label="추천 질문">${suggestions.map(([t, q]) => `<button type="button" class="ui-suggested-prompts__item" data-q="${q}">${p.layout === 'list' ? icon('arrow-up-right') : ''}<span>${p.layout === 'list' ? q : t}</span></button>`).join('')}</div>`;

const regenerate = (p: Props, n = 2) =>
  `<div ${attrs('regenerate', p)}><p class="ui-regenerate__text" data-text>${VERSIONS[p.versions === 'many' ? n - 1 : 0]}</p><div class="ui-regenerate__foot">${ib('ui-regenerate__act', 'copy', '복사')}${ib('ui-regenerate__act', 'refresh', '다시 만들기', ' data-again')}${p.versions === 'many' ? `<span class="ui-regenerate__pager">${ib('ui-regenerate__act', 'chevron-left', '앞 답', ' data-prev')}<span class="ui-tabular" data-at>${n}/${n}</span>${ib('ui-regenerate__act', 'chevron-right', '다음 답', ' data-next')}</span>` : ''}</div></div>`;

const sources: [string, string][] = [
  ['건축법 시행령 제119조', '법령'],
  ['설계 지침 12쪽', '지침'],
];
const citations = (p: Props) => {
  const mark = (n: number) =>
    p.style === 'source'
      ? `<button type="button" class="ui-citations__chip" data-n="${n}" aria-pressed="false">${sources[n - 1]![1]}</button>`
      : `<button type="button" class="ui-citations__mark ui-tabular" data-n="${n}" aria-pressed="false" aria-label="출처 ${n}">${n}</button>`;
  return `<div ${attrs('citations', p)}><p>바닥 면적에는 계단실을 넣습니다${mark(1)} 테라스는 지붕이 없으면 뺍니다${mark(2)}</p><ol class="ui-citations__list">${sources.map(([t, k], i) => `<li data-n="${i + 1}"><span class="ui-citations__n ui-tabular">${i + 1}</span><span>${t}</span><i>${k}</i></li>`).join('')}</ol></div>`;
};

const feedback = (p: Props) =>
  `<div ${attrs('response-feedback', p)} role="group" aria-label="이 답 평가">${ib('ui-response-feedback__btn', 'thumb-up', '좋은 답', ` data-k="up" aria-pressed="${p.state === 'up'}"`)}${ib('ui-response-feedback__btn', 'thumb-down', '아쉬운 답', ` data-k="down" aria-pressed="${p.state === 'down'}"`)}${ib('ui-response-feedback__btn', 'copy', '복사', ' data-k="copy"')}</div>`;

const editPrompt = (p: Props, q = Q) =>
  p.state === 'editing'
    ? `<div ${attrs('edit-prompt', p)}><textarea class="ui-edit-prompt__field" rows="2" aria-label="질문 고치기">${esc(q)}</textarea><div class="ui-edit-prompt__foot"><button type="button" class="ui-button" data-size="s" data-cancel>취소</button><button type="button" class="ui-button" data-variant="primary" data-size="s" data-send>보내기</button></div></div>`
    : `<div ${attrs('edit-prompt', p)}><p class="ui-edit-prompt__bubble" data-q>${esc(q)}</p>${ib('ui-edit-prompt__edit', 'edit', '질문 고치기', ' data-edit')}</div>`;

const chip = (name: string, size: string, glyph = 'file', state = 'done') =>
  `<span class="ui-file-attachment__chip" data-state="${state}">${icon(glyph)}<span class="ui-file-attachment__name">${esc(name)}</span><i class="ui-tabular">${size}</i><button type="button" aria-label="${esc(name)} 빼기">${icon('close')}</button>${state === 'uploading' ? '<span class="ui-file-attachment__bar" style="--_at:45%"></span>' : ''}</span>`;
const attachment = (p: Props) =>
  `<div ${attrs('file-attachment', p)}><div class="ui-file-attachment__chips">${chip('현장 사진.jpg', '1.8MB', 'image')}${p.state === 'uploading' ? chip('평면도.pdf', '2.4MB', 'file', 'uploading') : ''}</div><textarea rows="1" aria-label="질문" placeholder="파일에 대해 물어보세요"></textarea><div class="ui-file-attachment__foot">${ib('ui-file-attachment__add', 'paperclip', '파일 붙이기')}<span class="ui-file-attachment__hint">끌어다 놓아도 됩니다</span></div><span class="ui-file-attachment__drop" aria-hidden="true">${icon('upload')}여기에 놓기</span></div>`;

const STEPS = ['평면도 열기', '방 이름 읽기', '면적 더하기', '표로 정리'];
const stepMark: Record<string, string> = {
  pending: 'circle',
  running: '',
  done: 'check',
  failed: 'x-circle',
  skipped: 'minus',
};
const stepWord: Record<string, string> = { failed: '실패', skipped: '생략' };
const stepRow = (t: string, s: string, sec = '') =>
  `<li data-step="${s}"${s === 'running' ? ' aria-current="step"' : ''}><span class="ui-agent-steps__mark">${s === 'running' ? '<i></i>' : icon(stepMark[s]!)}</span><span>${t}</span><span class="ui-agent-steps__end">${stepWord[s] || (sec ? `<span class="ui-tabular">${sec}</span>` : '')}</span></li>`;
const agentSteps = (p: Props, states?: string[]) => {
  const st =
    states ||
    (
      {
        running: ['done', 'done', 'running', 'pending'],
        done: ['done', 'done', 'done', 'done'],
        failed: ['done', 'done', 'failed', 'skipped'],
      } as Record<string, string[]>
    )[p.state]!;
  const doneN = st.filter((s) => s === 'done').length;
  return `<div ${attrs('agent-steps', p)}><header><b>면적 표 만들기</b><span class="ui-tabular" data-count>${doneN}/${STEPS.length}</span>${p.state === 'running' ? UI.tag('info', '하는 중') : stateTag(p.state)}</header><ol>${STEPS.map((t, i) => stepRow(t, st[i]!, st[i] === 'done' ? `${(0.6 + i * 0.3).toFixed(1)}초` : '')).join('')}</ol></div>`;
};

const shared = [
  'color/surface',
  'color/line',
  'color/ink',
  'color/ink-2',
  'color/ink-3',
  'radius/m',
  'line/hair',
];

export const ai: Topic = {
  id: 'ai',
  ko: 'AI 화면',
  en: 'AI',
  group: 'screens',
  note: '도우미에게 묻고 답을 받는 화면의 부품',
  items: [
    {
      id: 'prompt-input',
      ko: '질문 입력창',
      en: 'Prompt input',
      also: ['프롬프트 창', '채팅 입력', '컴포저'],
      keywords: ['맨 아래 큰 입력 상자', '오른쪽 아래 위쪽 화살표 단추', '클립과 보내기 단추'],
      use: '도우미에게 길게 묻고, 무엇을 두고 묻는지 붙일 때.',
      diff: {
        'text-area': '보내기와 멈추기가 붙는다',
        'file-attachment': '그 안에 파일을 붙이는 칸',
      },
      props: { state: ['empty', 'filled', 'running'], 'has-target': ['true', 'false'] },
      labels: { empty: '비었음', filled: '씀', running: '답하는 중' },
      parts: {
        '대상 칩': 'target-chip',
        '입력 칸': 'field',
        '보내기 단추': 'send-button',
        '멈추기 단추': 'stop-button',
      },
      tokens: [
        'color/surface',
        'color/hover',
        'color/press',
        'color/ink',
        'color/ink-2',
        'color/ink-3',
        'color/line-control',
        'color/cta',
        'color/cta-hover',
        'color/on-cta',
        'color/focus',
        'type/body',
        'type/input-touch',
        'type/small',
        'space/1',
        'space/2',
        'size/control-s',
        'radius/s',
        'radius/m',
        'line/hair',
        'motion/fast',
      ],
      wide: true,
      render: (p) => promptInput(p),
      stage: () =>
        `<div class="demo-ai-wrap" data-ui="ai-prompt">${promptInput({ state: 'empty', 'has-target': 'true' })}</div>`,
    },
    {
      id: 'thinking-indicator',
      ko: '생각 중 표시',
      en: 'Thinking indicator',
      also: ['추론 표시', '생각하는 중', '고민 중'],
      keywords: ['생각하는 중 글자와 초', '누르면 펼쳐지는 생각', '돌아가는 작은 고리'],
      use: '답을 쓰기 전에 오래 걸릴 때, 얼마나 걸렸는지와 무엇을 했는지 보일 때.',
      diff: {
        'typing-indicator': '사람이 아니라 도우미가 생각한다',
        spinner: '걸린 초와 생각한 내용을 보인다',
        'streaming-response': '답이 나오기 전',
      },
      props: { state: ['thinking', 'done'] },
      labels: { thinking: '생각 중', done: '끝남' },
      tokens: [
        'color/ink',
        'color/ink-2',
        'color/ink-3',
        'color/line',
        'type/label',
        'radius/s',
        'radius/pill',
        'motion/fast',
      ],
      wide: true,
      render: (p) => thinking(p),
      stage: () =>
        `<div class="demo-ai-wrap" data-ui="ai-think"><p class="demo-ai-q">${Q}</p><div class="demo-ai-row">${thinking({ state: 'done' })}<button type="button" class="demo-ai-again" data-again>${icon('refresh')}다시 묻기</button></div><p class="demo-ai-a" data-answer>${VERSIONS[1]}</p></div>`,
    },
    {
      id: 'streaming-response',
      ko: '흘러나오는 답',
      en: 'Streaming response',
      also: ['스트리밍', '타자 치듯 나오는 답', '실시간 답변'],
      keywords: ['글자가 조금씩 이어 붙음', '끝에 붙은 커서 막대', '멈추기 단추'],
      use: '긴 답을 다 쓸 때까지 기다리지 않고 쓰는 대로 보일 때.',
      diff: { typewriter: '꾸밈이 아니라 실제로 쓰는 중', 'thinking-indicator': '답이 나오는 중' },
      props: { state: ['streaming', 'done', 'stopped'] },
      labels: { streaming: '나오는 중', done: '다 나옴', stopped: '멈춤' },
      parts: { 커서: 'caret', '멈추기 단추': 'stop-button' },
      tokens: [
        'color/surface',
        'color/hover',
        'color/press',
        'color/ink',
        'color/line',
        'type/label',
        'space/1',
        'space/2',
        'size/control-s',
        'radius/s',
        'line/hair',
        'motion/fast',
      ],
      wide: true,
      render: (p) => streaming(p),
      stage: () =>
        `<div class="demo-ai-wrap" data-ui="ai-stream">${streaming({ state: 'done' })}</div>`,
    },
    {
      id: 'suggested-prompts',
      ko: '추천 질문',
      en: 'Suggested prompts',
      also: ['예시 질문', '질문 제안', '시작 질문'],
      keywords: ['빈 대화의 질문 단추들', '누르면 입력창에 들어감', '둥근 질문 칩'],
      use: '빈 대화에서 무엇을 물을 수 있는지 보일 때.',
      diff: { chip: '누르면 질문이 된다', 'first-use-empty': '그 안의 시작 단추' },
      props: { layout: ['chips', 'list'] },
      labels: { chips: '칩', list: '줄' },
      tokens: [
        'color/surface',
        'color/hover',
        'color/press',
        'color/ink',
        'color/ink-2',
        'color/ink-3',
        'color/line',
        'type/body',
        'type/label',
        'space/2',
        'space/3',
        'space/4',
        'size/control-s',
        'size/hit-touch',
        'radius/s',
        'radius/pill',
        'line/hair',
        'motion/fast',
      ],
      wide: true,
      render: (p) => suggested(p),
      stage: () =>
        `<div class="demo-ai-wrap demo-ai-start" data-ui="ai-suggest"><p class="demo-ai-hello">무엇을 도와 드릴까요?</p>${suggested({ layout: 'chips' })}<input class="ui-input demo-ai-field" aria-label="질문" placeholder="무엇이든 물어보세요"></div>`,
    },
    {
      id: 'regenerate',
      ko: '다시 만들기',
      en: 'Regenerate',
      also: ['재생성', '다른 답 받기', '답 다시'],
      keywords: ['답 아래 빙글 도는 화살표', '2/3 처럼 넘기는 답', '다른 답 보기'],
      use: '같은 질문에 다른 답을 받아 보고, 앞 답과 견줄 때.',
      diff: { 'edit-prompt': '질문은 그대로 둔다', 'response-feedback': '평가가 아니라 새 답' },
      props: { versions: ['many', 'one'] },
      labels: { many: '여러 답', one: '답 하나' },
      parts: { '다시 만들기 단추': 'regenerate-button', '답 넘기기': 'version-pager' },
      tokens: [
        'color/hover',
        'color/press',
        'color/ink',
        'color/ink-3',
        'type/small',
        'space/2',
        'radius/s',
      ],
      wide: true,
      render: (p) => regenerate(p),
      stage: () =>
        `<div class="demo-ai-wrap" data-ui="ai-regen">${regenerate({ versions: 'many' }, 1)}</div>`,
    },
    {
      id: 'citations',
      ko: '출처 표시',
      en: 'Citations',
      also: ['인용 표시', '각주 번호', '근거 링크'],
      keywords: ['문장 끝의 작은 번호', '답 아래 출처 목록', '누르면 근거가 밝아짐'],
      use: '답의 문장마다 어디서 왔는지 짚어 보일 때.',
      diff: { link: '문장과 출처를 번호로 잇는다', tooltip: '출처는 늘 아래에 보인다' },
      props: { style: ['number', 'source'] },
      labels: { number: '번호', source: '출처 이름' },
      parts: { 번호: 'marker', '출처 목록': 'source-list' },
      tokens: [
        'color/surface',
        'color/hover',
        'color/press',
        'color/selected',
        'color/ink',
        'color/ink-2',
        'color/ink-3',
        'color/line',
        'type/label',
        'type/small',
        'space/1',
        'space/2',
        'size/hit-touch',
        'radius/s',
        'radius/pill',
        'line/hair',
      ],
      wide: true,
      render: (p) => citations(p),
      stage: () =>
        `<div class="demo-ai-wrap" data-ui="ai-cite">${citations({ style: 'number' })}</div>`,
    },
    {
      id: 'response-feedback',
      ko: '답 평가',
      en: 'Response feedback',
      also: ['좋아요 싫어요', '답변 피드백', '엄지 단추'],
      keywords: ['답 아래 엄지 위아래', '아쉬우면 까닭 고르기', '복사 단추와 나란히'],
      use: '답이 쓸모 있었는지 한 번에 알리고, 아쉬우면 까닭을 받을 때.',
      diff: { 'thumbs-rating': '답 하나에 붙고 까닭을 묻는다', regenerate: '새 답이 아니라 평가' },
      props: { state: ['default', 'up', 'down'] },
      labels: { default: '안 누름', up: '좋음', down: '아쉬움' },
      tokens: ['color/hover', 'color/press', 'color/ink', 'color/ink-3', 'radius/s', 'motion/fast'],
      render: (p) => feedback(p),
      stage: () =>
        `<div class="demo-ai-wrap" data-ui="ai-feedback"><p class="demo-ai-a">${VERSIONS[0]}</p>${feedback({ state: 'default' })}<div class="demo-ai-why" hidden><span>무엇이 아쉬웠나요?</span>${['틀렸음', '너무 김', '출처 없음'].map((t) => `<button type="button" class="ui-chip" aria-pressed="false">${t}</button>`).join('')}<button type="button" class="ui-button" data-size="s" data-variant="primary" data-send>보내기</button></div><p class="demo-ai-thanks" role="status"></p></div>`,
    },
    {
      id: 'edit-prompt',
      ko: '질문 고치기',
      en: 'Edit prompt',
      also: ['프롬프트 수정', '보낸 말 고치기', '다시 묻기'],
      keywords: ['내 말풍선 옆 연필', '말풍선이 입력 칸으로 바뀜', '고쳐서 다시 보냄'],
      use: '보낸 질문을 고쳐 그 자리에서 다시 물을 때.',
      diff: { regenerate: '질문을 바꾼다', 'text-field': '보낸 말풍선이 입력 칸이 된다' },
      props: { state: ['view', 'editing'] },
      labels: { view: '보기', editing: '고치는 중' },
      parts: { 말풍선: 'bubble', '연필 단추': 'edit-button' },
      tokens: [
        'color/surface',
        'color/hover',
        'color/ink',
        'color/ink-3',
        'color/line-control',
        'color/focus',
        'type/input-touch',
        'space/2',
        'space/3',
        'size/hit-touch',
        'radius/s',
        'radius/m',
        'line/hair',
      ],
      wide: true,
      render: (p) => editPrompt(p),
      stage: () =>
        `<div class="demo-ai-wrap" data-ui="ai-edit"><div data-slot>${editPrompt({ state: 'view' })}</div><p class="demo-ai-a" data-answer>${VERSIONS[0]}</p></div>`,
    },
    {
      id: 'file-attachment',
      ko: '파일 첨부',
      en: 'File attachment',
      also: ['첨부 칩', '파일 붙이기', '업로드 칩'],
      keywords: ['입력창 위 파일 칩', '클립 단추', '끌어다 놓으면 점선 테두리'],
      use: '질문과 함께 도면, 사진, 문서를 넘길 때.',
      diff: { 'file-upload': '질문에 붙어 함께 간다', 'prompt-input': '그 위에 붙는 칩' },
      props: { state: ['default', 'uploading', 'dropping'] },
      labels: { default: '붙음', uploading: '올리는 중', dropping: '끌어 놓는 중' },
      parts: { '파일 칩': 'file-chip', '진행 막대': 'progress', '놓는 자리': 'drop-zone' },
      /* slots: none; the files come from a data prop, each with its name and progress */
      slots: {},
      tokens: [
        'color/surface',
        'color/hover',
        'color/press',
        'color/ink',
        'color/ink-2',
        'color/ink-3',
        'color/line-control',
        'type/label',
        'type/small',
        'space/1',
        'space/2',
        'radius/s',
        'radius/m',
        'line/hair',
        'motion/ease',
      ],
      wide: true,
      render: (p) => attachment(p),
      stage: () =>
        `<div class="demo-ai-wrap" data-ui="ai-attach">${attachment({ state: 'default' })}</div>`,
    },
    {
      id: 'agent-steps',
      ko: '에이전트 단계',
      en: 'Agent steps',
      also: ['작업 단계', '진행 단계', '할 일 목록'],
      keywords: ['세로로 선 단계와 표시', '지금 단계의 점', '단계마다 걸린 초'],
      use: '도우미가 여러 단계로 일할 때, 지금 어디이고 무엇이 끝났는지 보일 때.',
      diff: {
        'step-indicator': '사람이 아니라 도우미가 밟는다',
        checklist: '스스로 지워 간다',
        'progress-bar': '단계 이름과 실패를 보인다',
      },
      props: { state: ['running', 'done', 'failed'] },
      labels: { running: '하는 중', done: '끝남', failed: '실패' },
      parts: { '단계 표시': 'step-mark', '단계 수': 'count' },
      tokens: [
        'color/ink',
        'color/ink-2',
        'color/ink-3',
        'color/line-control',
        'color/accent',
        'color/ok',
        'color/danger',
        'type/body',
        'type/label',
        'type/small',
        'space/1',
        'space/2',
        'radius/pill',
      ],
      wide: true,
      render: (p) => agentSteps(p),
      stage: () =>
        `<div class="demo-ai-wrap demo-ai-steps" data-ui="ai-steps">${agentSteps({ state: 'done' })}<button type="button" class="demo-ai-again" data-again aria-label="다시 실행">${icon('play')}</button></div>`,
    },
  ],
};

/* ---------- behaviour ---------- */

/* ai-prompt: typing enables send; Enter sends; while answering, send becomes stop */
UI.part('ai-prompt', (el) => {
  const box = $('.ui-prompt-input', el),
    ta = $('textarea', el),
    say = $('[data-say]', el);
  let timer = 0;
  const setSend = (running: boolean) => {
    const old = $('.ui-prompt-input__send', el);
    old.outerHTML = running
      ? ib('ui-prompt-input__send', 'stop', '멈추기', ' data-stop')
      : ib('ui-prompt-input__send', 'arrow-up', '보내기', ta.value.trim() ? '' : ' disabled');
  };
  const idle = (word: string) => {
    clearTimeout(timer);
    box.dataset.state = ta.value.trim() ? 'filled' : 'empty';
    say.textContent = word;
    setSend(false);
  };
  const send = () => {
    if (!ta.value.trim() || box.dataset.state === 'running') return;
    ta.value = '';
    box.dataset.state = 'running';
    say.textContent = '답하는 중';
    setSend(true);
    timer = window.setTimeout(() => idle('답을 받았습니다'), 2200);
  };
  on(ta, 'input', () => {
    if (box.dataset.state !== 'running') idle('Enter 보내기');
  });
  on(ta, 'keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      send();
    }
  });
  on(el, 'click', (e) => {
    if (e.target.closest('[data-stop]')) {
      idle('멈췄습니다');
      ta.focus();
    } else if (e.target.closest('.ui-prompt-input__send')) send();
    else if (e.target.closest('.ui-prompt-input__target button')) {
      e.target.closest('.ui-prompt-input__targets').remove();
      ta.focus();
    } else if (e.target.closest('.ui-prompt-input__tool')) UI.toast('파일 고르기 창이 열립니다');
  });
});

/* ai-think: asks again; real seconds count while thinking, then the answer follows */
UI.part('ai-think', (el) => {
  let run = 0;
  on($('[data-again]', el), 'click', async () => {
    const me = ++run,
      t0 = Date.now();
    const old = $('.ui-thinking-indicator', el),
      ans = $('[data-answer]', el);
    old.outerHTML = thinking({ state: 'thinking' }, '');
    const ind = $('.ui-thinking-indicator', el),
      sec = $('[data-sec]', ind),
      note = $('p', ind);
    ans.hidden = true;
    const words = THOUGHT.split(' ');
    for (let i = 0; i < 6; i++) {
      await sleep(450);
      if (me !== run) return;
      sec.textContent = `${Math.floor((Date.now() - t0) / 1000)}초`;
      note.textContent = words.slice(0, Math.ceil(((i + 1) * words.length) / 6)).join(' ');
    }
    const s = Math.max(1, Math.round((Date.now() - t0) / 1000));
    const open = ind.open;
    ind.outerHTML = thinking({ state: 'done' }).replace('4초 동안', `${s}초 동안`);
    $('.ui-thinking-indicator', el).open = open;
    ans.hidden = false;
    ans.style.animation = 'none';
    void ans.offsetWidth;
    ans.style.animation = '';
  });
});

/* ai-stream: the answer streams; stop keeps what came; go on continues from there */
UI.part('ai-stream', (el) => {
  let stop: (() => number) | null = null;
  const draw = (state: string, from = 0) => {
    const host = $('.ui-streaming-response', el),
      keep = $('[data-text]', host).textContent;
    host.outerHTML = streaming({ state });
    const t = $('[data-text]', el);
    if (state === 'streaming') {
      t.textContent = from ? keep : '';
      stop = stream(
        t,
        A,
        () => {
          stop = null;
          draw('done');
        },
        from,
      );
    } else if (state === 'stopped') t.textContent = keep;
  };
  on(el, 'click', (e) => {
    if (e.target.closest('[data-stop]') && stop) {
      const at = stop();
      stop = null;
      draw('stopped');
      $('[data-text]', el).textContent = A.slice(0, at);
    } else if (e.target.closest('[data-go]')) {
      const stopped = $('.ui-streaming-response', el).dataset.state === 'stopped';
      draw('streaming', stopped ? $('[data-text]', el).textContent.length : 0);
    }
  });
});

/* ai-suggest: a suggestion becomes the question in the box */
UI.part('ai-suggest', (el) =>
  on(el, 'click', (e) => {
    const it = e.target.closest('.ui-suggested-prompts__item');
    if (!it) return;
    const f = $('.demo-ai-field', el);
    f.value = it.dataset.q;
    f.focus();
  }),
);

/* ai-regen: a new answer streams in as the next version; the pager walks the versions */
UI.part('ai-regen', (el) => {
  const versions = [VERSIONS[0]!];
  let at = 0,
    busy = false;
  const show = () => {
    $('[data-text]', el).textContent = versions[at]!;
    $('[data-at]', el).textContent = `${at + 1}/${versions.length}`;
  };
  on(el, 'click', (e) => {
    if (busy) return;
    if (e.target.closest('[data-again]')) {
      busy = true;
      (el.querySelector('.ui-regenerate') as El).dataset.busy = '';
      versions.push(VERSIONS[versions.length % VERSIONS.length]!);
      at = versions.length - 1;
      $('[data-at]', el).textContent = `${at + 1}/${versions.length}`;
      stream($('[data-text]', el), versions[at]!, () => {
        busy = false;
        delete (el.querySelector('.ui-regenerate') as El).dataset.busy;
      });
    } else if (e.target.closest('[data-prev]')) {
      at = Math.max(0, at - 1);
      show();
    } else if (e.target.closest('[data-next]')) {
      at = Math.min(versions.length - 1, at + 1);
      show();
    } else if (e.target.closest('[aria-label="복사"]')) UI.toast('답을 복사했습니다');
  });
});

/* ai-cite: a marker lights its source, a source lights its marker */
UI.part('ai-cite', (el) =>
  on(el, 'click', (e) => {
    const hit = e.target.closest('[data-n]');
    if (!hit) return;
    const n = hit.dataset.n,
      now = !$(`li[data-n="${n}"]`, el).hasAttribute('data-on');
    $$('li[data-n]', el).forEach((li) => li.toggleAttribute('data-on', now && li.dataset.n === n));
    $$('button[data-n]', el).forEach((b) =>
      b.setAttribute('aria-pressed', String(now && b.dataset.n === n)),
    );
  }),
);

/* ai-feedback: up thanks at once; down asks why first */
UI.part('ai-feedback', (el) => {
  const why = $('.demo-ai-why', el),
    thanks = $('.demo-ai-thanks', el);
  on(el, 'click', (e) => {
    const b = e.target.closest('.ui-response-feedback__btn');
    if (b) {
      const k = b.dataset.k;
      if (k === 'copy') {
        UI.toast('답을 복사했습니다');
        return;
      }
      const was = b.getAttribute('aria-pressed') === 'true';
      $$('[data-k=up],[data-k=down]', el).forEach((x) =>
        x.setAttribute('aria-pressed', String(!was && x === b)),
      );
      $('.ui-response-feedback', el).dataset.state = was ? 'default' : k;
      why.hidden = was || k !== 'down';
      thanks.textContent = !was && k === 'up' ? '알려 주셔서 고맙습니다' : '';
      if (!why.hidden) $('.ui-chip', why).focus();
      return;
    }
    const c = e.target.closest('.demo-ai-why .ui-chip');
    if (c) c.setAttribute('aria-pressed', String(c.getAttribute('aria-pressed') !== 'true'));
    if (e.target.closest('[data-send]')) {
      why.hidden = true;
      thanks.textContent = '까닭을 보냈습니다. 고맙습니다';
    }
  });
});

/* ai-edit: the bubble turns into a field; sending replaces the answer */
UI.part('ai-edit', (el) => {
  const slot = $('[data-slot]', el),
    ans = $('[data-answer]', el);
  let q = Q;
  const view = () => {
    slot.innerHTML = editPrompt({ state: 'view' }, q);
  };
  on(el, 'click', (e) => {
    if (e.target.closest('[data-edit]')) {
      slot.innerHTML = editPrompt({ state: 'editing' }, q);
      const f = $('textarea', slot);
      f.focus();
      f.setSelectionRange(f.value.length, f.value.length);
    } else if (e.target.closest('[data-cancel]')) {
      view();
      $('[data-edit]', el).focus();
    } else if (e.target.closest('[data-send]')) {
      const v = $('textarea', slot).value.trim();
      if (v) q = v;
      view();
      stream(
        ans,
        v === Q ? VERSIONS[0]! : '고친 질문으로 다시 답합니다. 2층 면적은 381.4㎡입니다.',
      );
    }
  });
  on(el, 'keydown', (e) => {
    if (!e.target.matches('.ui-edit-prompt__field')) return;
    if (e.key === 'Escape') {
      view();
      $('[data-edit]', el).focus();
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      $('[data-send]', el).click();
    }
  });
});

/* ai-attach: the clip adds a file that uploads; files dragged in from the computer are taken too */
UI.part('ai-attach', (el) => {
  const box = $('.ui-file-attachment', el),
    chips = $('.ui-file-attachment__chips', el);
  const mb = (n: number) => `${(n / 1048576).toFixed(1)}MB`;
  const add = (name: string, size: string, glyph: string) => {
    chips.insertAdjacentHTML('beforeend', chip(name, size, glyph, 'uploading'));
    const c = chips.lastElementChild as El,
      bar = $('.ui-file-attachment__bar', c);
    bar.style.setProperty('--_at', '0%');
    requestAnimationFrame(() =>
      requestAnimationFrame(() => bar.style.setProperty('--_at', '100%')),
    );
    setTimeout(() => {
      c.dataset.state = 'done';
      bar.remove();
    }, 1300);
  };
  on(el, 'click', (e) => {
    const x = e.target.closest('.ui-file-attachment__chip button');
    if (x) {
      x.closest('.ui-file-attachment__chip').remove();
      return;
    }
    if (e.target.closest('.ui-file-attachment__add')) add('평면도.pdf', '2.4MB', 'file');
  });
  let depth = 0;
  on(box, 'dragenter', (e) => {
    e.preventDefault();
    depth++;
    box.dataset.state = 'dropping';
  });
  on(box, 'dragover', (e) => e.preventDefault());
  on(box, 'dragleave', () => {
    if (--depth <= 0) {
      depth = 0;
      box.dataset.state = 'default';
    }
  });
  on(box, 'drop', (e) => {
    e.preventDefault();
    depth = 0;
    box.dataset.state = 'default';
    [...(e.dataTransfer?.files || [])]
      .slice(0, 3)
      .forEach((f) => add(f.name, mb(f.size), f.type.startsWith('image') ? 'image' : 'file'));
  });
});

/* ai-steps: runs the steps again, one after another; each shows its real time */
UI.part('ai-steps', (el) => {
  let run = 0;
  on($('[data-again]', el), 'click', async () => {
    const me = ++run,
      st = STEPS.map(() => 'pending'),
      secs: string[] = [];
    const draw = (state: string) => {
      $('.ui-agent-steps', el).outerHTML = agentSteps({ state }, st);
      $$('.ui-agent-steps li', el).forEach((li, i) => {
        if (secs[i])
          $('.ui-agent-steps__end', li).innerHTML = `<span class="ui-tabular">${secs[i]}</span>`;
      });
    };
    for (let i = 0; i < STEPS.length; i++) {
      st[i] = 'running';
      draw('running');
      const t0 = Date.now();
      await sleep(450 + i * 120);
      if (me !== run) return;
      st[i] = 'done';
      secs[i] = `${((Date.now() - t0) / 1000).toFixed(1)}초`;
    }
    draw('done');
  });
});
void esc;
