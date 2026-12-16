import { useState } from 'react';
import { Button } from '../../components/button/Button';
import { ButtonLoading } from '../../components/button-loading/ButtonLoading';
import { InlineError } from '../../components/inline-error/InlineError';
import { PageHeader } from '../../components/page-header/PageHeader';
import { ProgressBar } from '../../components/progress-bar/ProgressBar';
import { StatusDot } from '../../components/status-dot/StatusDot';
import { Switch } from '../../components/switch/Switch';
import { TextField } from '../../components/text-field/TextField';
import { readerApi } from '../../lib/reader-api';
import { tell, type ShellState } from '../../lib/reader-shell';
import type { Connection, CopyProgress, ReaderSettings } from '../../lib/reader-types';
import { errorWords, useLoaded } from '../../lib/use-loaded';

const programs = { claude: 'Claude Code', codex: 'Codex' };

export function CopyBar({ what, percent, minutes_left }: CopyProgress) {
  return (
    <ProgressBar value={percent}>
      {what === 'documents' ? '문서 내용 받기' : '검색에 필요한 파일 받기'}
      {minutes_left && ` · 약 ${minutes_left}분 남음`}
    </ProgressBar>
  );
}

/** Whether an AI program is signed in, and what to do when none is. */
export function SignedIn({ connection }: { connection: Connection | null }) {
  if (!connection) return <StatusDot tone="neutral">확인하는 중</StatusDot>;
  return connection.ai_program ? (
    <StatusDot tone="ok">{programs[connection.ai_program]}에 로그인되어 있습니다</StatusDot>
  ) : (
    <StatusDot tone="warn">
      로그인되어 있지 않습니다. 이 PC의 Claude Code나 Codex 프로그램을 열어 로그인하세요
    </StatusDot>
  );
}

/** The two values of the reader, asked at the first start and changed here later. */
export function SettingsFields({
  value,
  onChange,
  hideFolder,
}: {
  value: ReaderSettings;
  hideFolder?: boolean;
  onChange: (value: ReaderSettings) => void;
}) {
  return (
    <>
      {!hideFolder && (
        <TextField
          label="알것 자료 폴더"
          helperText="같은 자료 폴더의 주소가 여러 개면 안내받은 순서대로 세미콜론(;)으로 구분해 적으세요."
          value={value.database_folder}
          onChange={(e) => onChange({ ...value, database_folder: e.target.value })}
        />
      )}
      <TextField
        label="이름"
        helperText="질문 기록에 이 이름이 보입니다. 질문 기록은 사무소 사람 모두가 볼 수 있습니다."
        value={value.person}
        onChange={(e) => onChange({ ...value, person: e.target.value })}
      />
    </>
  );
}

export const complete = (v: ReaderSettings): boolean =>
  v.database_folder.split(';').every((address) => !!address.trim()) && !!v.person.trim();

export function Settings({
  shell,
  connection,
  progress,
  onSaved,
}: {
  shell: ShellState | null;
  connection: Connection | null;
  progress: CopyProgress | null;
  onSaved: () => void;
}) {
  const loaded = useLoaded(readerApi.get_settings, []);
  const [edited, setEdited] = useState<ReaderSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const value = edited ?? loaded.data;
  const [state, setState] = useState<'default' | 'loading' | 'success'>('default');
  const save = async () => {
    if (!value) return;
    setState('loading');
    setError(null);
    try {
      await readerApi.update_settings(value);
      onSaved();
      setState('success');
      setTimeout(() => setState('default'), 1500);
    } catch (e) {
      setError(errorWords(e));
      setState('default');
    }
  };
  return (
    <div className="kt-page" data-width="text">
      <PageHeader>설정</PageHeader>
      {progress && <CopyBar {...progress} />}
      {shell && (
        <div className="kt-part">
          <div className="kt-row" aria-live="polite">
            <b>알것 {shell.version}</b>
            <Button
              variant="secondary"
              disabled={!shell.enabled}
              onClick={() => tell('update-now')}
            >
              {shell.label}
            </Button>
          </div>
          <Switch
            checked={shell.autostart}
            onChange={(e) => tell(e.target.checked ? 'autostart-on' : 'autostart-off')}
          >
            PC를 켤 때 같이 켜기
          </Switch>
        </div>
      )}
      {(error || loaded.error) && <InlineError>{error ?? loaded.error}</InlineError>}
      {value && (
        <>
          <SettingsFields value={value} onChange={setEdited} />
          <div className="kt-part">
            <b>진단 기록</b>
            질문·답변·문서 내용은 빼고 PC 정보와 실행 시간, 오류 기록을 회사 서버에 자동으로
            보냅니다.
            <Button
              variant="secondary"
              onClick={() => window.location.assign('/diagnostics.jsonl')}
            >
              진단 기록 저장
            </Button>
          </div>
          <div className="kt-part">
            <b>답을 쓰는 AI</b>
            <SignedIn connection={connection} />
          </div>
          <div>
            <ButtonLoading
              variant="primary"
              state={state}
              busyLabel="저장 중"
              doneLabel="저장됨"
              disabled={!complete(value)}
              onClick={save}
            >
              저장
            </ButtonLoading>
          </div>
        </>
      )}
    </div>
  );
}
