import { useState } from 'react';
import { Button } from '../../components/button/Button';
import { CopyBar } from '../../components/copy-bar/CopyBar';
import { InlineError } from '../../components/inline-error/InlineError';
import { complete, SettingsFields } from '../../components/settings-fields/SettingsFields';
import { SignedIn } from '../../components/signed-in/SignedIn';
import { SingleColumnFrame } from '../../components/single-column-frame/SingleColumnFrame';
import { readerApi } from '../../lib/reader-api';
import type { CopyProgress, ReaderSettings } from '../../lib/reader-types';
import { errorWords, useLoaded } from '../../lib/use-loaded';
import '../page.css';

/** The first start: where the archive's data lies, who asks, whether an AI program is signed in, and the button that
    begins to receive the data. */
export function FirstStart({ onDone }: { onDone: () => void }) {
  const loaded = useLoaded(() => readerApi.get_settings(), []);
  const connection = useLoaded(() => readerApi.get_connection(), []);
  const [edited, setEdited] = useState<ReaderSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<CopyProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const value = edited ?? loaded.data;

  const start = async () => {
    if (!value) return;
    setError(null);
    setBusy(true);
    try {
      await readerApi.update_settings(value);
      await readerApi.copy_database(setProgress);
      onDone();
    } catch (e) {
      setBusy(false);
      setProgress(null);
      setError(errorWords(e));
    }
  };
  return (
    <SingleColumnFrame className="kt-first-start" heading="알것 시작하기">
      {value && (
        <SettingsFields
          value={value}
          onChange={setEdited}
          hideFolder={!!loaded.data?.database_folder}
        />
      )}
      <div className="kt-part">
        <b>답을 쓰는 AI</b>
        <SignedIn connection={connection.data} />
        {connection.data?.ai_program === null && (
          <Button variant="secondary" size="s" onClick={connection.reload}>
            다시 확인
          </Button>
        )}
      </div>
      {progress && <CopyBar {...progress} />}
      {(error || loaded.error || connection.error) && (
        <InlineError>{error ?? loaded.error ?? connection.error}</InlineError>
      )}
      {error && (
        <Button variant="secondary" onClick={() => window.location.assign('#/settings')}>
          설정에서 진단 기록 저장
        </Button>
      )}
      <Button variant="primary" disabled={!value || !complete(value) || busy} onClick={start}>
        {busy ? '준비하는 중' : '시작하기'}
      </Button>
    </SingleColumnFrame>
  );
}
