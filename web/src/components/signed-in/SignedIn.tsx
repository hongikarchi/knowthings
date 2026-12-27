import type { Connection } from '../../lib/reader-types';
import { StatusDot } from '../status-dot/StatusDot';

const programs = { claude: 'Claude Code', codex: 'Codex' };

/** Whether an AI program is signed in, and what to do when none is. */
export function SignedIn({ connection }: { connection: Connection | null }) {
  if (!connection) return <StatusDot tone="neutral">확인하는 중</StatusDot>;
  return connection.ai_program ? (
    <StatusDot tone="ok">{programs[connection.ai_program]}에 로그인되어 있습니다</StatusDot>
  ) : (
    <StatusDot tone="warn">
      로그인되어 있지 않습니다. 이 PC의 Claude Code나 Codex 프로그램을 열어 로그인하세요
    </StatusDot>
  );
}
