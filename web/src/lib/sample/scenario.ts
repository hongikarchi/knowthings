// Which state the sample shows. The development-only switch (components/dev-switch) sets it; nothing else does.

export const scenarios = {
  answered: '답이 나옴',
  not_in_archive: '자료에 답이 없음',
  late: '제시간에 답이 안 옴',
  cut: '쓰다가 시간이 다 됨',
  at_once: '답이 한꺼번에 옴(Codex)',
  unchecked: '원문에서 확인 못 한 문장',
  nothing: '찾은 문서 없음',
  signed_out: 'AI 로그인 안 됨',
  server_down: '회사 서버에 연결 안 됨',
  no_data: '받은 자료 없음',
  arriving: '첫 자료 받는 중',
  arriving_offline: '첫 자료 받는 중 연결 끊김',
  no_space: '디스크 공간 부족',
  model_late: '검색 준비가 늦음',
  copying: '새 자료 받는 중',
} as const;

export type Scenario = keyof typeof scenarios;

let current: Scenario = 'answered';
const listeners = new Set<() => void>();

export const scenario = {
  get: (): Scenario => current,
  set(next: Scenario) {
    current = next;
    listeners.forEach((f) => f());
  },
  subscribe(f: () => void): () => void {
    listeners.add(f);
    return () => listeners.delete(f);
  },
};
