import { useEffect, useState } from 'react';
import { ButtonLoading } from '../../components/button-loading/ButtonLoading';
import { InlineError } from '../../components/inline-error/InlineError';
import { errorWords } from '../../lib/use-loaded';
import { PageHeader } from '../../components/page-header/PageHeader';
import { TextArea } from '../../components/text-area/TextArea';
import { TextField } from '../../components/text-field/TextField';
import { keeperApi } from '../../lib/keeper-api';
import type { KeeperSettings as Values } from '../../lib/keeper-types';

export function KeeperSettings({ onSaved }: { onSaved: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [value, setValue] = useState<Values | null>(null);
  const [state, setState] = useState<'default' | 'loading' | 'success'>('default');
  useEffect(() => {
    void keeperApi.get_settings().then(setValue, (e) => setError(errorWords(e)));
  }, []);
  if (!value) return error && <InlineError>{error}</InlineError>;
  const change = (part: Partial<Values>) => setValue({ ...value, ...part });
  const save = async () => {
    setState('loading');
    setError(null);
    const archive_folders = value.archive_folders.map((f) => f.trim()).filter(Boolean);
    try {
      setValue(
        await keeperApi.update_settings({
          ...value,
          archive_folders,
          publish_folder: value.publish_folder.trim(),
          spreadsheet: value.spreadsheet.trim(),
        }),
      );
      onSaved();
      setState('success');
      setTimeout(() => setState('default'), 1500);
    } catch (e) {
      setState('default');
      setError(
        e && typeof e === 'object' && 'code' in e && e.code === 'bad_input'
          ? '읽을 폴더와 알것 자료 폴더의 전체 경로를 입력하세요.'
          : errorWords(e),
      );
    }
  };
  return (
    <div className="kt-page" data-width="text">
      <PageHeader>설정</PageHeader>
      <TextArea
        label="읽을 폴더"
        helperText="프로젝트 파일이 들어 있는 회사 서버의 폴더입니다. 여러 개면 한 줄에 하나씩 적습니다."
        rows={3}
        value={value.archive_folders.join('\n')}
        onChange={(e) => change({ archive_folders: e.target.value.split('\n') })}
      />
      <TextField
        label="알것 자료 폴더"
        helperText="업데이트한 자료를 올릴 회사 서버의 폴더입니다. 직원 PC가 여기서 받아 갑니다."
        value={value.publish_folder}
        onChange={(e) => change({ publish_folder: e.target.value })}
      />
      <TextField
        label="예산과 일정 엑셀 파일"
        helperText="지금은 경로만 저장합니다. 업데이트할 때는 읽지 않습니다."
        value={value.spreadsheet}
        onChange={(e) => change({ spreadsheet: e.target.value })}
      />
      {error && <InlineError>{error}</InlineError>}
      <div>
        <ButtonLoading
          variant="primary"
          state={state}
          busyLabel="저장 중"
          doneLabel="저장됨"
          disabled={!value.publish_folder.trim() || !value.archive_folders.some((f) => f.trim())}
          onClick={save}
        >
          저장
        </ButtonLoading>
      </div>
    </div>
  );
}
