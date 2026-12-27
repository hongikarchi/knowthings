import type { ReaderSettings } from '../../lib/reader-types';
import { TextField } from '../text-field/TextField';

/** The two values of the reader, asked at the first start and changed on the settings screen later. */
export function SettingsFields({
  value,
  onChange,
  hideFolder,
}: {
  value: ReaderSettings;
  hideFolder?: boolean;
  onChange: (value: ReaderSettings) => void;
}) {
  return (
    <>
      {!hideFolder && (
        <TextField
          label="알것 자료 폴더"
          helperText="같은 자료 폴더의 주소가 여러 개면 안내받은 순서대로 세미콜론(;)으로 구분해 적으세요."
          value={value.database_folder}
          onChange={(e) => onChange({ ...value, database_folder: e.target.value })}
        />
      )}
      <TextField
        label="이름"
        helperText="질문 기록에 이 이름이 보입니다. 질문 기록은 사무소 사람 모두가 볼 수 있습니다."
        value={value.person}
        onChange={(e) => onChange({ ...value, person: e.target.value })}
      />
    </>
  );
}

export const complete = (v: ReaderSettings): boolean =>
  v.database_folder.split(';').every((address) => !!address.trim()) && !!v.person.trim();
