import type { CopyProgress } from '../../lib/reader-types';
import { ProgressBar } from '../progress-bar/ProgressBar';

/** How far one of the two files of the archive's data has been copied to this PC. */
export function CopyBar({ what, percent, minutes_left }: CopyProgress) {
  return (
    <ProgressBar value={percent}>
      {what === 'documents' ? '문서 내용 받기' : '검색에 필요한 파일 받기'}
      {minutes_left && ` · 약 ${minutes_left}분 남음`}
    </ProgressBar>
  );
}
