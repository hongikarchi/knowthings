import { useEffect, useState } from 'react';
import { Accordion } from '../../components/accordion/Accordion';
import { AlertDialog } from '../../components/alert-dialog/AlertDialog';
import { Banner } from '../../components/banner/Banner';
import { Button } from '../../components/button/Button';
import { ErrorState } from '../../components/error-state/ErrorState';
import { PageHeader } from '../../components/page-header/PageHeader';
import { ProgressBar } from '../../components/progress-bar/ProgressBar';
import { Spinner } from '../../components/spinner/Spinner';
import { StepList } from '../../components/step-list/StepList';
import { Table, TableCell, TableHead, TableRow } from '../../components/table/Table';
import { keeperApi } from '../../lib/keeper-api';
import type { UpdateDatabaseOutput, UpdateRun } from '../../lib/keeper-types';
import type { Reason } from '../../lib/reader-types';
import { errorWords, type Loaded } from '../../lib/use-loaded';
import { go } from '../../lib/use-route';
import { duration, number, reasonWords } from '../../lib/words';

const steps = [
  { id: 'list', label: '바뀐 파일 확인하기' },
  { id: 'read', label: '파일 읽기' },
  { id: 'index', label: '찾을 수 있게 정리하기' },
  { id: 'publish', label: '회사 서버에 올리기' },
];

/** The server owns the run. Only the preview and confirmation belong to this screen. */
export function Update({ update }: { update: Loaded<UpdateRun> }) {
  const { data: run, reload } = update;
  const [preview, setPreview] = useState<UpdateDatabaseOutput | null>(null);
  /** The result of an update that ended before is left behind by looking at a new preview. */
  const [again, setAgain] = useState(false);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<'start' | 'stop' | null>(null);
  const [limit, setLimit] = useState(200);
  const state = run?.state;
  const showing = state === 'running' || (state && state !== 'none' && !again) ? 'run' : 'preview';
  const failure =
    error ??
    update.error ??
    (showing === 'run' && run?.state === 'failed' ? run.error.message : null);

  useEffect(() => {
    if (!state || showing !== 'preview') return;
    let live = true;
    setError(null);
    setPreview(null);
    keeperApi.update_database({ dry_run: true }).then(
      (changes) => live && setPreview(changes),
      (e: unknown) => live && setError(errorWords(e)),
    );
    return () => {
      live = false;
    };
  }, [state, showing]);

  const request = async (stop: boolean) => {
    setAsking(false);
    setPending(stop ? 'stop' : 'start');
    setError(null);
    // The start response waits for the plan. Show progress and allow stopping during a long scan.
    const timer = setTimeout(reload, 500);
    try {
      if (stop) await keeperApi.stop_update();
      else await keeperApi.update_database({});
      setPreview(null);
      setAgain(false);
      setLimit(200);
    } catch (e) {
      if (!(e && typeof e === 'object' && 'code' in e && e.code === 'stopped'))
        setError(errorWords(e));
    } finally {
      clearTimeout(timer);
      reload();
      setPending(null);
    }
  };

  return (
    <div className="kt-page" data-width="text">
      <PageHeader line="회사 서버에서 새로 생기거나 바뀐 파일을 읽어, 알것이 찾아볼 자료를 새로 만듭니다.">
        업데이트
      </PageHeader>
      {failure && (
        <ErrorState
          cause={failure}
          action={
            update.error && (
              <Button variant="secondary" onClick={reload}>
                다시 시도
              </Button>
            )
          }
        >
          업데이트하지 못했습니다.
        </ErrorState>
      )}

      {showing === 'preview' && !preview && !failure && (
        <Spinner label="true">바뀐 파일을 확인하는 중</Spinner>
      )}
      {showing === 'preview' && preview && (
        <>
          <Preview changes={preview} />
          <div className="kt-row">
            <Button variant="primary" disabled={pending === 'start'} onClick={() => request(false)}>
              업데이트 시작
            </Button>
            <span className="ui-quiet">
              {pending === 'start'
                ? '바뀐 파일을 확인하고 있습니다.'
                : `약 ${duration(preview.minutes * 60)} 걸립니다.`}{' '}
              창을 닫아도 계속됩니다.
            </span>
          </div>
        </>
      )}

      {showing === 'run' && run && state === 'running' && (
        <>
          <StepList label="업데이트 순서" steps={steps} current={run.step} />
          <ProgressBar
            value={run.files_to_do ? Math.round((run.files_done / run.files_to_do) * 100) : 0}
          >
            {`파일 ${number(run.files_to_do)}개 가운데 ${number(run.files_done)}개 처리`}
          </ProgressBar>
          <div className="kt-row">
            <Button
              variant="secondary"
              disabled={pending === 'stop'}
              onClick={() => setAsking(true)}
            >
              {pending === 'stop' ? '멈추는 중' : '멈추기'}
            </Button>
            <span className="ui-quiet ui-tabular">
              {run.seconds_left
                ? `약 ${duration(run.seconds_left)} 남음.`
                : '남은 시간을 계산하고 있습니다.'}{' '}
              창을 닫아도 계속됩니다.
            </span>
          </div>
        </>
      )}
      {showing === 'run' && run && state === 'done' && (
        <>
          <Banner
            type="success"
            closable="false"
            hasAction="false"
            detail="직원 PC가 한 시간 안에 새 자료를 받아 갑니다."
          >
            새 자료를 올렸습니다.
          </Banner>
          <section className="kt-part">
            <h2>
              {number(run.read)}개를 읽었고 {number(run.failed.length)}개를 읽지 못했습니다.
            </h2>
            {!!run.partial?.length && <Paths label="일부만 읽은 파일" paths={run.partial} />}
            {run.failed.length > 0 && (
              <Table
                headerRow={
                  <>
                    <TableHead plain>읽지 못한 파일</TableHead>
                    <TableHead plain>이유</TableHead>
                  </>
                }
              >
                {run.failed.slice(0, limit).map((f) => (
                  <TableRow key={f.path}>
                    <TableCell header>{f.path}</TableCell>
                    <TableCell>{reasonWords[f.why as Reason] ?? f.why}</TableCell>
                  </TableRow>
                ))}
              </Table>
            )}
            {limit < run.failed.length && <More onClick={() => setLimit(limit + 200)} />}
          </section>
          <div className="kt-row">
            <Button variant="primary" onClick={() => go('archive')}>
              자료 현황 보기
            </Button>
            <Button variant="secondary" onClick={() => setAgain(true)}>
              바뀐 파일 다시 확인
            </Button>
          </div>
        </>
      )}
      {showing === 'run' && (state === 'stopped' || state === 'failed') && (
        <>
          {state === 'stopped' && (
            <Banner
              type="warn"
              closable="false"
              hasAction="false"
              detail="직원들은 전과 같은 자료를 계속 씁니다."
            >
              업데이트를 멈췄습니다.
            </Banner>
          )}
          <div>
            <Button variant="primary" onClick={() => setAgain(true)}>
              이어서 업데이트
            </Button>
          </div>
        </>
      )}

      <AlertDialog
        tone="neutral"
        open={asking && state === 'running'}
        onClose={() => setAsking(false)}
        title="업데이트를 멈출까요?"
        actions={
          <>
            <Button variant="secondary" onClick={() => setAsking(false)}>
              계속하기
            </Button>
            <Button variant="primary" onClick={() => request(true)}>
              멈추기
            </Button>
          </>
        }
      >
        저장한 부분부터 이어서 업데이트할 수 있습니다. 직원들은 전과 같은 자료를 계속 씁니다.
      </AlertDialog>
    </div>
  );
}

function More({ onClick }: { onClick: () => void }) {
  return (
    <Button variant="secondary" size="s" onClick={onClick}>
      파일 더 보기
    </Button>
  );
}

function Paths({
  label,
  paths,
  total = paths.length,
}: {
  label: string;
  paths: string[];
  total?: number;
}) {
  const [limit, setLimit] = useState(200);
  const sample = total > paths.length ? ` (처음 ${number(paths.length)}개만 표시)` : '';
  return (
    <Accordion header={`${label} ${number(total)}개${sample}`}>
      <ul className="kt-paths">
        {paths.slice(0, limit).map((path) => (
          <li key={path}>{path}</li>
        ))}
      </ul>
      {limit < paths.length && <More onClick={() => setLimit(limit + 200)} />}
    </Accordion>
  );
}

export function Preview({ changes }: { changes: UpdateDatabaseOutput }) {
  const groups = [
    { label: '새 파일', paths: changes.added, total: changes.added_count },
    { label: '바뀐 파일', paths: changes.changed },
    { label: '읽기를 미뤄 둔 파일', paths: changes.retry ?? [] },
    { label: '옮긴 파일', paths: changes.moved.map((m) => `${m.from} → ${m.to}`) },
    { label: '지워진 파일', paths: changes.removed },
  ];
  const visible = groups.filter(({ paths, total }) => (total ?? paths.length) > 0);
  return (
    <>
      {!!changes.skipped_folders && (
        <Banner
          type="warn"
          closable="false"
          hasAction="false"
          detail="이 폴더들의 기존 기록은 그대로 둡니다."
        >
          하위 폴더 {number(changes.skipped_folders)}개를 열지 못했습니다.
        </Banner>
      )}
      {visible.length ? (
        <div>
          {visible.map((group) => (
            <Paths key={group.label} {...group} />
          ))}
        </div>
      ) : (
        <p>
          {changes.skipped_folders
            ? '확인한 폴더에는 바뀐 파일이 없습니다.'
            : '마지막 업데이트 뒤로 바뀐 파일이 없습니다.'}
        </p>
      )}
    </>
  );
}
