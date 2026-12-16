import { useState } from 'react';
import { PassagePanel, type PassageTarget } from '../../components/passage-panel/PassagePanel';
import { ProgramFrame } from '../../components/program-frame/ProgramFrame';
import { keeperApi } from '../../lib/keeper-api';
import { useLoaded } from '../../lib/use-loaded';
import { go, useRoute } from '../../lib/use-route';
import { Archive } from './Archive';
import { ArchiveProject } from './ArchiveProject';
import { BadAnswers } from './BadAnswers';
import { KeeperSettings } from './KeeperSettings';
import { Update } from './Update';
import '../page.css';

/** The keeper's program: its menu, and the document open beside the screen. */
export function KeeperApp() {
  const [place = 'archive', id] = useRoute();
  const [target, setTarget] = useState<PassageTarget | null>(null);
  const archive = useLoaded(() => keeperApi.get_archive(), []);
  const bad = useLoaded(async () => (await keeperApi.list_bad_answers()).entries, []);
  const places = [
    { id: 'archive', label: '자료 현황' },
    { id: 'update', label: '업데이트' },
    { id: 'bad', label: '나쁜 답', ...(bad.data?.length ? { count: bad.data.length } : {}) },
    { id: 'settings', label: '설정' },
  ];
  const current = places.some((p) => p.id === place) ? place : 'archive';
  const common = { openId: target?.doc_id ?? null, onOpen: setTarget };
  return (
    <ProgramFrame
      name="알것 관리"
      places={places}
      place={current}
      onPlace={(next) => {
        setTarget(null);
        go(next);
      }}
      status={archive.data?.read_up_to && <span>{archive.data.read_up_to}까지의 자료</span>}
      panel={
        target && (
          <PassagePanel
            target={target}
            load={keeperApi.get_document}
            open={keeperApi.open_file}
            onClose={() => setTarget(null)}
          />
        )
      }
      onClosePanel={() => setTarget(null)}
    >
      {current === 'archive' &&
        (id ? (
          <ArchiveProject {...common} folder={id} />
        ) : (
          <Archive archive={archive.data} error={archive.error} />
        ))}
      {current === 'update' && <Update onPublished={archive.reload} />}
      {current === 'bad' && (
        <BadAnswers
          {...common}
          entries={bad.data}
          error={bad.error}
          onResolved={() => {
            setTarget(null);
            bad.reload();
          }}
        />
      )}
      {current === 'settings' && <KeeperSettings />}
    </ProgramFrame>
  );
}
