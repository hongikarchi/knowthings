import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startCore } from './core.ts';

test('interleaved progress, errors and a terminal stop acknowledgement', async (t) => {
  const child = startCore(process.execPath, () => {}, [
    '-e',
    `
    require('node:readline').createInterface({input:process.stdin}).on('line',line=>{
      const {id,op,input}=JSON.parse(line);
      if(op==='create_answer') console.log(JSON.stringify({id,op,progress:{step:'search'}}));
      else {
        console.log(JSON.stringify({id:input.target_id,error:{code:'stopped',message:'중지'}}));
        console.log(JSON.stringify({id,op,result:{}}));
      }
    });`,
  ]);
  t.after(() => {
    child.close();
  });
  const steps: unknown[] = [];
  const answer = child.call('create_answer', {}, (p) => steps.push(p), 'a');
  const stop = child.call('stop', { target_id: 'a' });
  await assert.rejects(answer, { code: 'stopped' });
  assert.deepEqual(await stop, {});
  assert.deepEqual(steps, [{ step: 'search' }]);
});

test('a reply is one line, whatever separators its text holds and however it arrives', async (t) => {
  const child = startCore(process.execPath, () => {}, [
    '-e',
    `
    const error = {code:'stopped', message:'가\\u2028나\\u2029다'};
    const reply = Buffer.from(JSON.stringify({id:'a',error}) + '\\n');
    process.stdout.write(reply.subarray(0, 52));
    setTimeout(() => process.stdout.write(reply.subarray(52)), 50);
    process.stdin.resume();`,
  ]);
  t.after(() => {
    child.close();
  });
  await assert.rejects(child.call('stop', { target_id: 'b' }, undefined, 'a'), {
    message: '가\u2028나\u2029다',
  });
});

test('invalid output or an unexpected child exit rejects every pending request', async () => {
  for (const script of [
    'process.exit(1)',
    "console.log(JSON.stringify({id:'a',op:'get_project',result:{}}))",
  ]) {
    const child = startCore(process.execPath, () => {}, ['-e', script]);
    await Promise.all(
      ['a', 'b'].map((id) =>
        assert.rejects(child.call('get_project', { project_id: 1 }, undefined, id), {
          code: 'core_failed',
        }),
      ),
    );
  }
});
