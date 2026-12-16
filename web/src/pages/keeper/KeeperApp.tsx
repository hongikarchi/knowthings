import { ProgramFrame } from '../../components/program-frame/ProgramFrame';
import { keeperApi } from '../../lib/keeper-api';
import { useLoaded } from '../../lib/use-loaded';
import { go, useRoute } from '../../lib/use-route';
import { dayOf, spokenDay } from '../../lib/words';
import { Archive } from './Archive';
import { ArchiveProject } from './ArchiveProject';
import { BadAnswers } from './BadAnswers';
import { KeeperSettings } from './KeeperSettings';
import { Update } from './Update';
import '../page.css';

/** The keeper's program: its menu and its screens. */
export function KeeperApp() {
  const [place = 'archive', id] = useRoute();
  const archive = useLoaded(() => keeperApi.get_archive(), []);
  const bad = useLoaded(async () => (await keeperApi.list_bad_answers()).entries, []);
  const show = (next: string) => () => go(next);
  const items = [
    { id: 'archive', label: '자료 현황', icon: 'archive', onSelect: show('archive') },
    { id: 'update', label: '업데이트', icon: 'refresh', onSelect: show('update') },
    {
      id: 'bad',
      label: '나쁜 답',
      icon: 'thumb-down',
      ...(bad.data?.length ? { count: bad.data.length } : {}),
      onSelect: show('bad'),
    },
  ];
  const current = place === 'settings' || items.some((p) => p.id === place) ? place : 'archive';
  return (
    <ProgramFrame
      program="keeper"
      items={items}
      place={current}
      foot={{
        title: '마지막 업데이트',
        note: archive.data?.built_at ? spokenDay(dayOf(archive.data.built_at)) : '아직 없음',
        onSettings: show('settings'),
      }}
    >
      {current === 'archive' &&
        (id ? (
          <ArchiveProject key={id} folder={id} />
        ) : (
          <Archive archive={archive.data} error={archive.error} />
        ))}
      {current === 'update' && <Update onPublished={archive.reload} />}
      {current === 'bad' && (
        <BadAnswers entries={bad.data} error={bad.error} onResolved={bad.reload} />
      )}
      {current === 'settings' && <KeeperSettings />}
    </ProgramFrame>
  );
}
