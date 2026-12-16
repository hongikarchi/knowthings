import { useEffect, useRef, useState, type ReactNode } from 'react';
import '../../lib/ui/topics/search.css';
import { cutBytes } from '../../lib/bytes';
import type { ReaderApi } from '../../lib/reader-types';
import { uiIcon } from '../../lib/ui/react';
import { errorWords, useLoaded } from '../../lib/use-loaded';
import { dateWords } from '../../lib/words';
import { BackNavigation } from '../back-navigation/BackNavigation';
import { Button } from '../button/Button';
import { DetailPanel } from '../detail-panel/DetailPanel';
import { ErrorState } from '../error-state/ErrorState';
import { FilePath } from '../file-path/FilePath';
import { InlineError } from '../inline-error/InlineError';
import { KeyValueList } from '../key-value-list/KeyValueList';
import { PageHeader } from '../page-header/PageHeader';
import { Spinner } from '../spinner/Spinner';
import './PassagePanel.css';

/** What the panel shows: a document, and the bytes of it a sentence rests on when they are known. */
export interface PassageTarget {
  database_version?: string;
  doc_id: number;
  mark: { start: number; length: number } | null;
}

export interface PassagePanelProps {
  target: PassageTarget;
  load: ReaderApi['get_document'];
  open: ReaderApi['open_file'];
  onClose: () => void;
  closeLabel?: string;
  /** The list the document was opened from. */
  back?: { label: string; onBack: () => void };
  /** The question the document is shown for. */
  about?: string;
  /** More that can be done with the document, after opening the original. */
  actions?: ReactNode;
}

/** A document opened beside the screen, at the passage a sentence rests on. */
export function PassagePanel({
  target,
  load,
  open,
  onClose,
  closeLabel,
  back,
  about,
  actions,
}: PassagePanelProps) {
  const { doc_id, database_version } = target;
  const { data, error } = useLoaded(
    () => load({ doc_id, database_version }),
    [doc_id, database_version],
  );
  const [openError, setOpenError] = useState<string | null>(null);
  const mark = useRef<HTMLElement>(null);
  const document =
    data?.doc_id === doc_id && (!database_version || data.database_version === database_version)
      ? data
      : null;

  useEffect(() => {
    mark.current?.scrollIntoView({ block: 'center' });
  }, [document, target]);
  useEffect(() => setOpenError(null), [target.doc_id]);

  const openOriginal = (what: 'file' | 'folder') =>
    open({ doc_id: target.doc_id, what }).then(
      () => setOpenError(null),
      (e: unknown) => setOpenError(errorWords(e)),
    );
  const [before, marked, after] =
    document && target.mark
      ? cutBytes(document.text, target.mark.start, target.mark.length)
      : [document?.text ?? '', '', ''];

  return (
    <DetailPanel
      aria-label={document?.file_name ?? '문서'}
      where={
        back ? (
          <BackNavigation type="arrow-label" onClick={back.onBack}>
            {back.label}
          </BackNavigation>
        ) : (
          '문서 내용'
        )
      }
      onClose={onClose}
      closeLabel={closeLabel}
      actions={
        document && (
          <>
            <Button
              variant="secondary"
              size="s"
              icon="start"
              iconContent={uiIcon('folder-open')}
              onClick={() => openOriginal('folder')}
            >
              폴더 열기
            </Button>
            <Button
              variant="secondary"
              size="s"
              icon="start"
              iconContent={uiIcon('external-link')}
              onClick={() => openOriginal('file')}
            >
              원본 파일 열기
            </Button>
            {actions}
          </>
        )
      }
    >
      {about && <p className="ui-quiet">질문: {about}</p>}
      {error && <ErrorState cause={error}>문서를 열지 못했습니다.</ErrorState>}
      {!document && !error && <Spinner label="true">문서를 여는 중</Spinner>}
      {document && (
        <>
          <PageHeader size="s">{document.file_name}</PageHeader>
          {openError && <InlineError>{openError}</InlineError>}
          <KeyValueList
            density="compact"
            items={[
              { label: '프로젝트', value: document.project?.name },
              { label: '종류', value: document.kind },
              { label: '날짜', value: dateWords(document.date, document.date_precision) },
              { label: '쪽수', value: document.pages && `${document.pages}쪽` },
            ]}
          />
          <p className="kt-passage">
            {before}
            {marked && (
              <mark ref={mark} className="ui-match-highlight">
                {marked}
              </mark>
            )}
            {after}
          </p>
          <FilePath kind="folder" aria-label="폴더 위치 복사">
            {document.folder}
          </FilePath>
        </>
      )}
    </DetailPanel>
  );
}
