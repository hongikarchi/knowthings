// Drives the window of a packed reader from outside, as a person, Windows and the page do, with a made-up
// server in place of the real one. It also takes the C# window of 0.11.0 and before, to show what is the same.
//
//   node scripts/program/check-window.mjs <folder with KnowThings.exe> [--only <text>] [--pictures <folder>]
//
// It opens windows and brings them to the front: run it in Windows Sandbox or on a PC that nobody is using.
// Settings, names and entries in Windows are its own. Nothing of an installed reader is touched.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { desktop } from './desktop.mjs';

const args = process.argv.slice(2);
const option = name => args.includes(name) ? args.splice(args.indexOf(name), 2)[1] : '';
const [only, pictures] = [option('--only'), option('--pictures')];
const given = resolve(args[0]);

const TITLE = '알것';
const OPENING = '알것을 여는 중입니다…';
const FAILED = '알것을 열 수 없습니다. 알림 영역에서 알것을 종료한 뒤 다시 여세요.';
const MENU = ['알것 열기', '설정', '-', 'PC를 켤 때 같이 켜기', '-', '업데이트 없음 (설치본 아님)', '-', '종료'];
const SYSCOMMAND = 0x112, CROSS = 0xf060, MINIMISE = 0xf020, MAXIMISE = 0xf030;

let failed = 0;
function ok(good, what, seen) {
  console.log(`  ${good ? 'ok  ' : 'FAIL'} ${what}${good || seen === undefined ? '' : ': ' + JSON.stringify(seen)}`);
  if (!good) failed++;
}
const same = (seen, wanted, what) => ok(JSON.stringify(seen) === JSON.stringify(wanted), what, seen);
async function until(what, seconds = 15) {
  for (const end = Date.now() + seconds * 1000; ; await wait(50)) {
    const found = await what();
    if (found || Date.now() > end) return found;
  }
}

const temp = fs.realpathSync.native(fs.mkdtempSync(join(tmpdir(), 'knowthings-window-')));
const app = join(temp, '한글 폴더', 'current');
const exe = join(app, 'KnowThings.exe');
fs.cpSync(given, app, { recursive: true, filter: path => path !== join(given, 'program') });
fs.mkdirSync(join(app, 'program'));
const pc = await desktop();
await pc.build(fs.readFileSync(join(import.meta.dirname, 'stand-in-server.cs'), 'utf8'), join(app, 'program/server.exe'));

const freePort = () => new Promise(done => {
  const server = createServer().listen(0, '127.0.0.1', () => {
    const { port } = server.address();
    server.close(() => done(port));
  });
});

/** One reader with settings of its own. Files in them tell the made-up server how to behave. */
async function reader(files = {}) {
  const home = fs.mkdtempSync(join(temp, '설정 '));
  const at = name => join(home, name);
  const read = name => fs.existsSync(at(name)) ? fs.readFileSync(at(name), 'utf8') : '';
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(at(name), text);
  const debug = await freePort();
  const env = { ...process.env, KNOWTHINGS_HOME: home, KNOWTHINGS_TEST_UPDATES: temp, NODE_OPTIONS: '--no-warnings',
    NODE_PATH: temp, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=' + debug };
  const one = {
    start(...words) {
      const child = spawn(exe, words, { env, stdio: 'ignore' });
      const run = { pid: child.pid, ended: new Promise(done => child.on('exit', done)) };
      run.endsWithin = seconds => Promise.race([run.ended.then(() => true), wait(seconds * 1000, false, { ref: false })]);
      return run;
    },
    /** Starts the one that stays. */
    async open(...words) {
      await pc.browserArguments(env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS);
      const started = one.log().length;
      one.run = one.start(...words);
      await until(() => one.log().length > started);
      return one;
    },
    look: () => pc.look(one.run.pid, TITLE),
    shows: (seconds) => until(async () => { const now = await one.look(); return now.visible && now; }, seconds),
    says: text => until(async () => (await one.look()).texts?.includes(text)),
    command: what => pc.send(one.run.pid, TITLE, SYSCOMMAND, what),
    menu: press => pc.menu(one.run.pid, press),
    log: () => read('server.log').split(/\r?\n/).filter(Boolean),
    /** The program that the server started. */
    child: () => Number(one.log().findLast(line => line.startsWith('start')).split('|').at(-1)),
    place: () => JSON.parse(read('window.json') || '{}'),
    put: (name, text = '') => fs.writeFileSync(at(name), text),
    drop: name => fs.rmSync(at(name)),
    /** Evaluates in the page. */
    async page(script) {
      const list = await fetch(`http://127.0.0.1:${debug}/json`).then(all => all.json(), () => []);
      const page = list.find(({ type, url }) => type === 'page' && url.startsWith('http://127.0.0.1'));
      if (!page) return;
      const socket = new WebSocket(page.webSocketDebuggerUrl);
      await new Promise(done => socket.onopen = done);
      const answer = new Promise(done => socket.onmessage = ({ data }) => done(JSON.parse(data)));
      socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate',
        params: { expression: script, returnByValue: true, awaitPromise: true } }));
      const { result } = await answer;
      socket.close();
      return result?.result?.value;
    },
    heard: () => one.page('window.heard'),
    ready: () => until(async () => (await one.heard())?.length, 20),
    /** Nothing of it runs on. */
    gone: () => until(async () => !(await pc.running(app, home)).length && !await pc.runs(one.child())),
    picture: name => pictures && pc.picture(one.run.pid, TITLE, join(resolve(pictures), name + '.png')),
  };
  return one;
}

const CASES = {
  async 'first start, and 설정 before the page is there'() {
    const one = await (await reader({ slow: '' })).open();
    const now = await one.shows();
    ok(now.visible && now.texts.includes(OPENING), 'the window says that it opens', now);
    const [left, top, right, bottom] = now.area;
    const [wide, high] = [Math.trunc((right - left) * 3 / 4), Math.trunc((bottom - top) * 3 / 4)];
    const [x, y] = [left + Math.trunc((right - left - wide) / 2), top + Math.trunc((bottom - top - high) / 2)];
    same(now.rect, [x, y, x + wide, y + high], 'three quarters of the screen, in the middle');
    await one.picture('opening');
    same((await one.menu()).map(item => item.name), MENU, 'the menu');
    same(await pc.icons(one.run.pid), [1], 'the number of the icon');
    await one.menu('설정');
    await wait(300);
    one.drop('slow');
    await one.ready();
    await until(async () => (await one.heard()).length > 1);
    const heard = await one.heard();
    same(Object.keys(heard[0]).sort(), ['autostart', 'enabled', 'label', 'type', 'version'], 'the page hears the state');
    same([heard[0].autostart, heard[0].label, heard[0].enabled], [false, MENU[5], false], 'nothing is on');
    same(heard.slice(1), [{ type: 'open-settings' }], 'then the settings open');
    same((await one.look()).texts, [], 'the text is gone');
    await wait(500);
    await one.picture('page');
    ok(one.log()[0].startsWith(`start ${join(app, 'program')}|||`), 'the server runs in its folder, without NODE_*');

    await one.page('chrome.webview.postMessage({ no: "text" }); chrome.webview.postMessage("other")');
    same(await one.page('String(window.open("/other"))'), 'null', 'no second window');
    const url = await one.page('location.href');
    await one.page('location.href = "http://127.0.0.1:9/"');
    await wait(500);
    same(await one.page('location.href'), url, 'no other address');
    await one.page('location.reload()');
    await wait(500);
    await one.ready();
    same((await one.heard()).map(({ type }) => type), ['state'], 'a page that loads again hears the state again');
    await one.menu('종료');
    ok(await one.run.endsWithin(5), '종료 ends it');
    same(one.log().slice(1), ['asked', 'end'], 'the server was asked, and ended by itself');
    ok(await one.gone(), 'nothing runs on');
  },

  async 'starts with Windows'() {
    const one = await (await reader()).open();
    await one.ready();
    const entries = () => pc.startup(exe);
    const ticked = async () => (await one.menu()).find(({ name }) => name === MENU[3]).ticked;
    same([await entries(), await ticked()], [[], false], 'off at first');
    await one.menu(MENU[3]);
    ok(await until(async () => (await entries()).length), 'the menu turns it on');
    same([await entries(), await ticked()], [[`"${exe}" --background`], true], 'the entry and the tick');
    same((await one.heard()).at(-1).autostart, true, 'the page knows');
    await one.page('chrome.webview.postMessage("autostart-off")');
    ok(await until(async () => !(await entries()).length), 'the page turns it off');
    same([(await one.heard()).at(-1).autostart, await ticked()], [false, false], 'the page and the menu know');
    await one.page('chrome.webview.postMessage("autostart-on")');
    await until(async () => (await entries()).length);
    await one.start('--quit').ended;
    await one.run.ended;
    await one.open('--background');
    same(await ticked(), true, 'the next start knows');
    await one.menu(MENU[3]);
    ok(await until(async () => !(await entries()).length), 'the menu turns it off');
    await one.start('--quit').ended;
    await one.run.ended;
  },

  async 'into the tray and back'() {
    const one = await (await reader()).open();
    await one.ready();
    await one.command(CROSS);
    ok(await until(async () => !(await one.look()).visible, 5), 'the cross hides the window');
    same(one.place().TrayHintShown, true, 'it was said once where the reader stays');
    ok(!await one.run.endsWithin(0.5), 'the reader runs on');
    await one.start('--background').ended;
    await wait(500);
    ok(!(await one.look()).visible, 'a second start in the background changes nothing');
    const second = one.start();
    ok(await second.endsWithin(5), 'a second start ends');
    ok(await one.shows(5), 'and the window is there');
    await one.command(CROSS);
    await until(async () => !(await one.look()).visible);
    await pc.click(one.run.pid);
    ok(await one.shows(5), 'a click on the icon shows it');
    for (const [how, big] of [[0, false], [MAXIMISE, true]]) {
      if (how) await one.command(how);
      await one.command(MINIMISE);
      ok(await until(async () => (await one.look()).small, 5), 'it is minimised');
      await one.start().ended;
      const back = await until(async () => { const now = await one.look(); return !now.small && now.front && now; }, 5);
      same([back.small, back.big, back.front], [false, big, true], `a second start brings it back in front${big ? ', maximised' : ''}`);
      ok(await until(() => one.page('document.hasFocus()'), 5), 'with the keyboard in the page');
    }
    await one.start('--quit').ended;
    ok(await one.run.endsWithin(5), '--quit ends it');
    ok(await one.start('--quit').endsWithin(5), '--quit ends by itself when none runs');
    ok(await one.gone(), 'nothing runs on');
  },

  async 'the place of the window'() {
    const one = await (await reader()).open();
    await one.shows();
    const move = async rect => { await pc.move(one.run.pid, TITLE, rect); await wait(200); };
    const quit = async () => { await one.start('--quit').ended; await one.run.ended; };
    const kept = () => { const { X, Y, Width, Height, Maximized } = one.place(); return [X, Y, Width, Height, Maximized]; };
    await move([111, 57, 777, 555]);
    await one.command(CROSS);
    await until(() => one.place().X);
    same(kept(), [111, 57, 777, 555, false], 'kept when the window goes into the tray');
    await quit();
    await one.open();
    same((await one.shows()).rect, [111, 57, 888, 612], 'the next start has it');
    await move([120, 60, 700, 500]);
    await one.command(MAXIMISE);
    await wait(300);
    await quit();
    same(kept(), [120, 60, 700, 500, true], 'kept when the reader ends, maximised');
    await one.open();
    ok((await one.shows()).big, 'the next start is maximised');
    await one.command(0xf120);
    await wait(300);
    same((await one.look()).rect, [120, 60, 820, 560], 'and goes back to the size before');
    await quit();
    const standard = [];
    for (const text of ['{"X":90000,"Y":0,"Width":800,"Height":600}', '{"X":1,', '{}']) {
      one.put('window.json', text);
      await one.open();
      standard.push((await one.shows()).rect);
      await quit();
    }
    const [off, damaged, none] = standard;
    same([off, damaged], [none, none], 'off the screen or damaged: as at the first start');
  },

  async 'busy'() {
    const one = await (await reader({ busy: '', hold: '' })).open();
    await one.ready();
    await one.menu('종료');
    await one.start('--quit').ended;
    await until(() => one.log().includes('asked'));
    await wait(300);
    one.drop('hold');
    await wait(500);
    same(one.log().slice(1), ['asked'], 'asked once, however often it is pressed');
    const now = await one.look();
    ok(now.visible, 'the window stays', now);
    ok(!await one.run.endsWithin(0.5), 'the reader runs on');
    one.drop('busy');
    await one.menu('종료');
    ok(await one.run.endsWithin(5), 'afterwards it ends');
    ok(await one.gone(), 'nothing runs on');
  },

  async 'in the background'() {
    const one = await (await reader({ slow: '' })).open('--background');
    await wait(700);
    const now = await one.look();
    ok(!now.visible, 'no window', now);
    same(await pc.icons(one.run.pid), [1], 'the icon is there');
    ok(!(await pc.running(temp, app)).some(name => /webview/i.test(name)), 'no browser');
    const quit = one.start('--quit');
    await quit.ended;
    ok(!await one.run.endsWithin(0.5), 'the end waits for a server that is starting');
    one.drop('slow');
    ok(await one.run.endsWithin(5), 'and then comes');
    await one.open('--background');
    await one.start().ended;
    ok(await one.shows(5), 'a second start makes the window');
    ok(await one.ready(), 'and the page');
    await one.start('--quit').ended;
    await one.run.ended;
  },

  async 'the server dies, or does not start'() {
    const one = await (await reader()).open();
    await one.ready();
    await pc.killServer(one.run.pid);
    ok(await one.says(FAILED), 'the window says that it cannot be opened', await one.look());
    await one.picture('failed');
    await one.menu('종료');
    ok(await one.run.endsWithin(5), 'it ends at once');
    ok(await one.gone(), 'nothing runs on');
    for (const how of ['wrong', 'dead']) {
      const other = await (await reader({ [how]: '' })).open();
      ok(await other.says(FAILED), `the same with a server that is ${how}`, await other.look());
      await other.start('--quit').ended;
      ok(await other.run.endsWithin(5), 'it ends');
      ok(await other.gone(), 'nothing runs on');
    }
  },

  async 'ended from outside'() {
    const one = await (await reader()).open();
    await one.ready();
    await pc.kill(one.run.pid);
    ok(await one.gone(), 'killed: the server and its own programs end too', await pc.running(temp, app));
    await one.open();
    await one.ready();
    await pc.send(one.run.pid, TITLE, 0x10, 0);
    ok(await one.run.endsWithin(6), 'closed by another program: it ends');
    same(one.log().slice(-2).map(line => line.split(' ')[0]), ['start', 'end'], 'in order, and without asking');
    ok(await one.gone(), 'nothing runs on');
    await one.open();
    await one.ready();
    await pc.move(one.run.pid, TITLE, [130, 70, 710, 510]);
    await wait(200);
    ok(await pc.shutDown(one.run.pid, TITLE), 'it does not hold Windows up');
    ok(await one.run.endsWithin(6), 'Windows shuts down: it ends');
    same([one.place().X, one.log().at(-1)], [130, 'end'], 'in order, with its place kept');
    ok(await one.gone(), 'nothing runs on');
  },
};

try {
  for (const [name, run] of Object.entries(CASES)) {
    if (!name.includes(only)) continue;
    console.log(name);
    try {
      await run();
    } catch (error) {
      ok(false, error.stack);
    }
    await pc.clear(app);
  }
} finally {
  await pc.clear(app);
  await pc.browserArguments('').catch(() => {});
  await pc.end();
  fs.rmSync(temp, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
}
console.log(failed ? `${failed} failed` : 'all as it should be');
process.exitCode = failed ? 1 : 0;
