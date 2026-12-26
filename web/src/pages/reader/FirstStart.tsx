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

/** The first start: where the archive's data lies, who asks, whether an AI program is signed in, the first copy. */
export function FirstStart({ onDone }: { onDone: () => void }) {
  const loaded = useLoaded(() => readerApi.get_settings(), []);
  const connection = useLoaded(() => readerApi.get_connection(), []);
  const [edited, setEdited] = useState<ReaderSettings | null>(null);
  const [copied, setCopied] = useState<CopyProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const value = edited ?? loaded.data;
  const [done, setDone] = useState(false);

  const copy = async () => {
    if (!value) return;
    setError(null);
    setCopied({ what: 'documents', percent: 0 });
    try {
      await readerApi.update_settings(value);
      await readerApi.copy_database(setCopied);
      setDone(true);
    } catch (e) {
      setCopied(null);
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
      {copied && (
        <>
          {copied.what === 'search' && <CopyBar what="documents" percent={100} />}
          <CopyBar {...copied} />
          {copied.what === 'documents' && <CopyBar what="search" percent={0} />}
        </>
      )}
      {(error || loaded.error || connection.error) && (
        <InlineError>{error ?? loaded.error ?? connection.error}</InlineError>
      )}
      {error && (
        <Button variant="secondary" onClick={() => window.location.assign('#/settings')}>
          설정에서 진단 기록 저장
        </Button>
      )}
      {done ? (
        <Button variant="primary" onClick={onDone}>
          시작하기
        </Button>
      ) : (
        <Button
          variant="primary"
          disabled={!value || !complete(value) || copied !== null}
          onClick={copy}
        >
          {copied ? '자료를 받는 중' : '자료 받기'}
        </Button>
      )}
    </SingleColumnFrame>
  );
}
