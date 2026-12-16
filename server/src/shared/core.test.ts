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
