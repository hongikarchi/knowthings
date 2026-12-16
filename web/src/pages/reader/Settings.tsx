import { useEffect, useState } from 'react';
import { ButtonLoading } from '../../components/button-loading/ButtonLoading';
import { PageHeader } from '../../components/page-header/PageHeader';
import { StatusDot } from '../../components/status-dot/StatusDot';
import { TextField } from '../../components/text-field/TextField';
import { readerApi } from '../../lib/reader-api';
import type { Connection, ReaderSettings } from '../../lib/reader-types';

const programs = { claude: 'Claude Code', codex: 'Codex' };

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
}: {
  value: ReaderSettings;
  onChange: (value: ReaderSettings) => void;
}) {
  return (
    <>
      <TextField
        label="알것 자료 폴더"
        helperText="알것이 찾아볼 자료가 들어 있는 회사 서버의 폴더입니다. 보통은 바꿀 필요가 없습니다."
        value={value.database_folder}
        onChange={(e) => onChange({ ...value, database_folder: e.target.value })}
      />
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
  !!v.database_folder.trim() && !!v.person.trim();

export function Settings({
  connection,
  onSaved,
}: {
  connection: Connection | null;
  onSaved: () => void;
}) {
  const [value, setValue] = useState<ReaderSettings | null>(null);
  const [state, setState] = useState<'default' | 'loading' | 'success'>('default');
  useEffect(() => {
    void readerApi.get_settings().then(setValue);
  }, []);
  const save = async () => {
    if (!value) return;
    setState('loading');
    await readerApi.update_settings(value);
    onSaved();
    setState('success');
    setTimeout(() => setState('default'), 1500);
  };
  return (
    <div className="kt-page" data-width="text">
      <PageHeader>설정</PageHeader>
      {value && (
        <>
          <SettingsFields value={value} onChange={setValue} />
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
