import { useState } from 'react';
import { Button } from '../../components/button/Button';
import { ButtonLoading } from '../../components/button-loading/ButtonLoading';
import { CopyBar } from '../../components/copy-bar/CopyBar';
import { InlineError } from '../../components/inline-error/InlineError';
import { PageHeader } from '../../components/page-header/PageHeader';
import { complete, SettingsFields } from '../../components/settings-fields/SettingsFields';
import { SignedIn } from '../../components/signed-in/SignedIn';
import { Switch } from '../../components/switch/Switch';
import { readerApi } from '../../lib/reader-api';
import { tell, type ShellState } from '../../lib/reader-shell';
import type { Connection, DatabaseState, ReaderSettings } from '../../lib/reader-types';
import { errorWords, useLoaded } from '../../lib/use-loaded';
import { Guide } from './Guide';

export function Settings({
  shell,
  connection,
  database,
  onSaved,
}: {
  shell: ShellState | null;
  connection: Connection | null;
  database: DatabaseState | null;
  onSaved: () => void;
}) {
  const loaded = useLoaded(readerApi.get_settings, []);
  const [edited, setEdited] = useState<ReaderSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [guide, setGuide] = useState(false);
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
      {database?.progress && <CopyBar {...database.progress} />}
      {database?.problem && <InlineError>{database.problem.message}</InlineError>}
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
      <div className="kt-part">
        <b>사용 안내</b>
        <Button variant="secondary" onClick={() => setGuide(true)}>
          사용 안내 보기
        </Button>
      </div>
      <Guide open={guide} tray={!!shell} onClose={() => setGuide(false)} />
    </div>
  );
}
