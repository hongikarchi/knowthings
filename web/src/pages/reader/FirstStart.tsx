import { useState } from 'react';
import { Button } from '../../components/button/Button';
import { InlineError } from '../../components/inline-error/InlineError';
import { ProgressBar } from '../../components/progress-bar/ProgressBar';
import { SingleColumnFrame } from '../../components/single-column-frame/SingleColumnFrame';
import { readerApi } from '../../lib/reader-api';
import type { ReaderSettings } from '../../lib/reader-types';
import { errorWords, useLoaded } from '../../lib/use-loaded';
import { complete, SettingsFields, SignedIn } from './Settings';
import '../page.css';

/** The first start: where the archive's data lies, who asks, whether an AI program is signed in, the first copy. */
export function FirstStart({ onDone }: { onDone: () => void }) {
  const loaded = useLoaded(() => readerApi.get_settings(), []);
  const connection = useLoaded(() => readerApi.get_connection(), []);
  const [edited, setEdited] = useState<ReaderSettings | null>(null);
  const [copied, setCopied] = useState<{ documents: number; search: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const value = edited ?? loaded.data;
  const [done, setDone] = useState(false);

  const copy = async () => {
    if (!value) return;
    setError(null);
    setCopied({ documents: 0, search: 0 });
    try {
      await readerApi.update_settings(value);
      await readerApi.copy_database(({ what, percent }) =>
        setCopied((c) => ({ documents: 0, search: 0, ...c, [what]: percent })),
      );
      setDone(true);
    } catch (e) {
      setCopied(null);
      setError(errorWords(e));
    }
  };
  return (
    <SingleColumnFrame heading="알것 시작하기">
      {value && (
        <SettingsFields
          value={value}
          onChange={setEdited}
          hideFolder={!!loaded.data?.database_folder && !error}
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
          <ProgressBar value={copied.documents}>문서 내용 받기</ProgressBar>
          <ProgressBar value={copied.search}>검색에 필요한 파일 받기</ProgressBar>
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
