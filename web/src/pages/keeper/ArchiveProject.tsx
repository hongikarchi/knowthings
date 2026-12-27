import { useState } from 'react';
import { BackNavigation } from '../../components/back-navigation/BackNavigation';
import { ErrorState } from '../../components/error-state/ErrorState';
import { FileTable } from '../../components/file-table/FileTable';
import { PageHeader } from '../../components/page-header/PageHeader';
import { PassagePanel } from '../../components/passage-panel/PassagePanel';
import { Spinner } from '../../components/spinner/Spinner';
import { Workspace } from '../../components/workspace/Workspace';
import { allPages } from '../../lib/all-pages';
import { keeperApi } from '../../lib/keeper-api';
import { useLoaded } from '../../lib/use-loaded';
import { go } from '../../lib/use-route';

export function ArchiveProject({ folder, partial }: { folder: string; partial?: string[] }) {
  const { data: files, error } = useLoaded(
    () =>
      allPages('files', (cursor) =>
        keeperApi.list_project_files({ folder_name: folder, cursor, limit: 200 }),
      ),
    [folder],
  );
  const [openId, open] = useState<number | null>(null);
  return (
    <Workspace
      label="문서"
      onClose={() => open(null)}
      material={
        openId !== null &&
        ((close) => (
          <PassagePanel
            target={{ doc_id: openId, mark: null }}
            load={keeperApi.get_document}
            open={keeperApi.open_file}
            onClose={close}
          />
        ))
      }
    >
      <div className="kt-page">
        <div>
          <BackNavigation type="arrow-label" onClick={() => go('archive')}>
            자료 현황
          </BackNavigation>
        </div>
        <PageHeader line={folder && `폴더: ${folder}`}>
          {files?.[0]?.project?.name || folder || '프로젝트 밖의 파일'}
        </PageHeader>
        {error && <ErrorState cause={error}>파일 목록을 열지 못했습니다.</ErrorState>}
        {!files && !error && <Spinner label="true">파일 목록을 여는 중</Spinner>}
        {files && (
          <FileTable partial={new Set(partial)} files={files} openId={openId} onOpen={open} />
        )}
      </div>
    </Workspace>
  );
}
