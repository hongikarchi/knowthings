import { useSyncExternalStore } from 'react';
import { scenario, scenarios, type Scenario } from '../../lib/sample/scenario';
import { go } from '../../lib/use-route';
import { DropdownMenu, DropdownMenuDivider, DropdownMenuItem } from '../dropdown-menu/DropdownMenu';
import { Button } from '../button/Button';
import './DevSwitch.css';

/** Development only: which state the sample shows. The programs load it with `import.meta.env.DEV`. */
export default function DevSwitch({ onChange }: { onChange?: () => void }) {
  const now = useSyncExternalStore(scenario.subscribe, scenario.get, scenario.get);
  return (
    <div className="kt-dev-switch">
      <DropdownMenu
        menuLabel="견본 상태"
        trigger={
          <Button variant="secondary" size="s">
            견본: {scenarios[now]}
          </Button>
        }
      >
        {Object.entries(scenarios).map(([key, label]) => (
          <DropdownMenuItem
            key={key}
            onClick={() => {
              scenario.set(key as Scenario);
              onChange?.();
            }}
          >
            {label}
          </DropdownMenuItem>
        ))}
        <DropdownMenuDivider />
        <DropdownMenuItem onClick={() => go('start')}>처음 실행 화면 보기</DropdownMenuItem>
      </DropdownMenu>
    </div>
  );
}
