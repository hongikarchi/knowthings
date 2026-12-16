import { BackNavigation } from '../../components/back-navigation/BackNavigation';
import { ErrorState } from '../../components/error-state/ErrorState';
import { FileTable } from '../../components/file-table/FileTable';
import { PageHeader } from '../../components/page-header/PageHeader';
import type { PassageTarget } from '../../components/passage-panel/PassagePanel';
import { Spinner } from '../../components/spinner/Spinner';
import { keeperApi } from '../../lib/keeper-api';
import { useLoaded } from '../../lib/use-loaded';
import { go } from '../../lib/use-route';

export interface ArchiveProjectProps {
  folder: string;
  openId: number | null;
  onOpen: (target: PassageTarget) => void;
}

export function ArchiveProject({ folder, openId, onOpen }: ArchiveProjectProps) {
  const { data, error } = useLoaded(
    () => keeperApi.list_project_files({ folder_name: folder }),
    [folder],
  );
  return (
    <div className="kt-page">
      <div>
        <BackNavigation type="arrow-label" onClick={() => go('archive')}>
          자료 현황
        </BackNavigation>
      </div>
      <PageHeader line={`폴더: ${folder}`}>{data?.files[0]?.project?.name ?? folder}</PageHeader>
      {error && <ErrorState cause={error}>파일 목록을 열지 못했습니다.</ErrorState>}
      {!data && !error && <Spinner label="true">파일 목록을 여는 중</Spinner>}
      {data && (
        <FileTable
          files={data.files}
          openId={openId}
          onOpen={(doc_id) => onOpen({ doc_id, mark: null })}
        />
      )}
    </div>
  );
}
