import { useState } from 'react';
import { BackNavigation } from '../../components/back-navigation/BackNavigation';
import { Button } from '../../components/button/Button';
import { ErrorState } from '../../components/error-state/ErrorState';
import { FileTable } from '../../components/file-table/FileTable';
import { KeyValueList } from '../../components/key-value-list/KeyValueList';
import { PageHeader } from '../../components/page-header/PageHeader';
import { PassagePanel } from '../../components/passage-panel/PassagePanel';
import { Spinner } from '../../components/spinner/Spinner';
import { Workspace } from '../../components/workspace/Workspace';
import { allPages } from '../../lib/all-pages';
import { readerApi } from '../../lib/reader-api';
import { uiIcon } from '../../lib/ui/react';
import { useLoaded } from '../../lib/use-loaded';
import { go } from '../../lib/use-route';

export interface ProjectDetailProps {
  id: number;
  onAsk: (name: string) => void;
}

export function ProjectDetail({ id, onAsk }: ProjectDetailProps) {
  const { data, error } = useLoaded(
    () =>
      Promise.all([
        readerApi.get_project({ project_id: id }),
        allPages('files', (cursor) =>
          readerApi.list_project_files({ project_id: id, cursor, limit: 200 }),
        ),
      ]),
    [id],
  );
  const [project, files] = data ?? [];
  const [openId, open] = useState<number | null>(null);
  const nameOf = (doc_id: number) =>
    files?.find((f) => f.doc_ids.includes(doc_id))?.name ?? '문서 보기';
  return (
    <Workspace
      label="문서"
      onClose={() => open(null)}
      material={
        openId !== null &&
        ((close) => (
          <PassagePanel
            target={{ doc_id: openId, mark: null }}
            load={readerApi.get_document}
            open={readerApi.open_file}
            onClose={close}
          />
        ))
      }
    >
      <div className="kt-page">
        <div>
          <BackNavigation type="arrow-label" onClick={() => go('projects')}>
            프로젝트
          </BackNavigation>
        </div>
        {error && <ErrorState cause={error}>프로젝트를 열지 못했습니다.</ErrorState>}
        {!data && !error && <Spinner label="true">프로젝트를 여는 중</Spinner>}
        {project && files && (
          <>
            <PageHeader
              line={
                project.aliases.length
                  ? `다른 이름: ${project.aliases.join(', ')}`
                  : `폴더: ${project.folder_name}`
              }
              actions={
                <Button variant="primary" onClick={() => onAsk(project.name)}>
                  이 프로젝트에 대해 묻기
                </Button>
              }
            >
              {project.name}
            </PageHeader>
            <section className="kt-part">
              <h2>기본 정보</h2>
              <KeyValueList
                items={project.cards.map((c) => ({
                  id: c.field,
                  label: c.field,
                  value: (
                    <span className="kt-row">
                      {c.text}
                      {c.doc_ids.map((d) => (
                        <Button
                          key={d}
                          variant="ghost"
                          size="s"
                          icon="start"
                          iconContent={uiIcon('file-text')}
                          onClick={() => open(d)}
                        >
                          {nameOf(d)}
                        </Button>
                      ))}
                    </span>
                  ),
                }))}
              />
            </section>
            <section className="kt-part">
              <h2>파일</h2>
              <FileTable files={files} openId={openId} onOpen={open} />
            </section>
          </>
        )}
      </div>
    </Workspace>
  );
}
