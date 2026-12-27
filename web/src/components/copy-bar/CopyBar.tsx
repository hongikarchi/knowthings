import type { CopyProgress } from '../../lib/reader-types';
import { ProgressBar } from '../progress-bar/ProgressBar';

/** How much of the archive's data, or of the meaning model, has arrived on this PC. */
export function CopyBar({ what, percent, minutes_left }: CopyProgress) {
  return (
    <ProgressBar value={percent}>
      {what === 'documents' ? '자료 받기' : '검색에 필요한 파일 받기'}
      {minutes_left && ` · 약 ${minutes_left}분 남음`}
    </ProgressBar>
  );
}
