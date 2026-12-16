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
import { errorWords } from '../../lib/use-loaded';
import { go } from '../../lib/use-route';
import { number } from '../../lib/words';

const steps = [
  { id: 'list', label: '바뀐 파일 확인하기' },
  { id: 'read', label: '파일 읽기' },
  { id: 'index', label: '찾을 수 있게 정리하기' },
  { id: 'publish', label: '회사 서버에 올리기' },
];

const leftWords = (seconds: number): string =>
  seconds >= 60 ? `약 ${Math.ceil(seconds / 60)}분 남음` : `약 ${seconds}초 남음`;

/** An update: what would change, its run, and what came of it. It runs in the server, so leaving the screen or the
    window does not stop it; the screen asks after it. */
export function Update({ onPublished }: { onPublished: () => void }) {
  const [run, setRun] = useState<UpdateRun | null>(null);
  const [preview, setPreview] = useState<(UpdateDatabaseOutput & { minutes: number }) | null>(null);
  /** The result of an update that ended before is left behind by looking at a new preview. */
  const [again, setAgain] = useState(false);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const state = run?.state;
  const showing = state === 'running' || (state && state !== 'none' && !again) ? 'run' : 'preview';

  useEffect(() => {
    void keeperApi.get_update().then(setRun);
  }, []);
  useEffect(() => {
    if (state !== 'running') return;
    const t = setInterval(() => void keeperApi.get_update().then(setRun), 500);
    return () => clearInterval(t);
  }, [state]);
  useEffect(() => {
    if (state === 'done') onPublished();
    // told once, when the update ends
  }, [state]);
  useEffect(() => {
    if (!state || showing !== 'preview') return;
    let live = true;
    Promise.all([keeperApi.update_database({ dry_run: true }), keeperApi.estimate_update()]).then(
      ([changes, time]) => live && setPreview({ ...changes, ...time }),
      (e: unknown) => live && setError(errorWords(e)),
    );
    return () => {
      live = false;
    };
  }, [state, showing]);

  const start = async () => {
    try {
      await keeperApi.update_database({});
      setPreview(null);
      setAgain(false);
      setRun(await keeperApi.get_update());
    } catch (e) {
      setError(errorWords(e));
    }
  };
  const stop = async () => {
    setAsking(false);
    await keeperApi.stop_update();
    setRun(await keeperApi.get_update());
  };

  return (
    <div className="kt-page" data-width="text">
      <PageHeader line="회사 서버에서 새로 생기거나 바뀐 파일을 읽어, 알것이 찾아볼 자료를 새로 만듭니다.">
        업데이트
      </PageHeader>
      {error && <ErrorState cause={error}>업데이트하지 못했습니다.</ErrorState>}

      {showing === 'preview' && !preview && !error && (
        <Spinner label="true">바뀐 파일을 확인하는 중</Spinner>
      )}
      {showing === 'preview' && preview && (
        <>
          <Preview changes={preview} />
          <div className="kt-row">
            <Button variant="primary" onClick={start}>
              업데이트 시작
            </Button>
            <span className="ui-quiet">
              약 {preview.minutes}분 걸립니다. 창을 닫아도 계속됩니다.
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
            {`파일 ${number(run.files_to_do)}개 가운데 ${number(run.files_done)}개 읽음`}
          </ProgressBar>
          <div className="kt-row">
            <Button variant="secondary" onClick={() => setAsking(true)}>
              멈추기
            </Button>
            <span className="ui-quiet ui-tabular">
              {leftWords(run.seconds_left)}. 창을 닫아도 계속됩니다.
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
              {number(run.read)}개를 읽었고 {number(run.failed.length)}개를 읽지 못했습니다
            </h2>
            {run.failed.length > 0 && (
              <Table
                headerRow={
                  <>
                    <TableHead plain>읽지 못한 파일</TableHead>
                    <TableHead plain>이유</TableHead>
                  </>
                }
              >
                {run.failed.map((f) => (
                  <TableRow key={f.path}>
                    <TableCell header>{f.path}</TableCell>
                    <TableCell>{f.why}</TableCell>
                  </TableRow>
                ))}
              </Table>
            )}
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
      {showing === 'run' && state === 'stopped' && (
        <>
          <Banner
            type="warn"
            closable="false"
            hasAction="false"
            detail="직원들은 전과 같은 자료를 계속 씁니다."
          >
            업데이트를 멈췄습니다.
          </Banner>
          <div>
            <Button variant="primary" onClick={() => setAgain(true)}>
              바뀐 파일 다시 확인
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
            <Button variant="primary" onClick={stop}>
              멈추기
            </Button>
          </>
        }
      >
        지금까지 읽은 것은 버립니다. 직원들은 전과 같은 자료를 계속 씁니다.
      </AlertDialog>
    </div>
  );
}

function Preview({ changes }: { changes: UpdateDatabaseOutput }) {
  const groups = [
    { label: '새 파일', paths: changes.added },
    { label: '바뀐 파일', paths: changes.changed },
    { label: '옮긴 파일', paths: changes.moved.map((m) => `${m.from} → ${m.to}`) },
    { label: '지워진 파일', paths: changes.removed },
  ];
  if (groups.every((g) => !g.paths.length))
    return <p>마지막 업데이트 뒤로 바뀐 파일이 없습니다.</p>;
  return (
    <div>
      {groups.map(
        ({ label, paths }) =>
          paths.length > 0 && (
            <Accordion key={label} header={`${label} ${number(paths.length)}개`}>
              <ul className="kt-paths">
                {paths.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </Accordion>
          ),
      )}
    </div>
  );
}
