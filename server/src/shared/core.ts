import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { coreFailed, validReply } from './contracts.ts';

export type Progress = (value: Record<string, unknown>) => void;
export type Call = <T>(op: string, input: unknown, progress?: Progress, id?: string) => Promise<T>;

interface Pending {
  op: string;
  progress?: Progress;
  resolve: (result: unknown) => void;
  reject: (reason: unknown) => void;
}

// One process, many interleaved requests. A broken stream invalidates the whole generation.
export function startCore(
  command: string,
  onExit: () => void,
  args: string[] = [],
  stderr: 'ignore' | 'inherit' = 'ignore',
) {
  const child = spawn(command, args, { windowsHide: true, stdio: ['pipe', 'pipe', stderr] });
  const pending = new Map<string, Pending>();
  let failed = false;
  function fail() {
    if (failed) return;
    failed = true;
    for (const request of pending.values()) request.reject(coreFailed);
    pending.clear();
    child.kill();
    onExit();
  }
  child.once('error', fail).once('close', fail);
  child.stdin.on('error', fail);
  // Not readline: it also ends a line at U+2028, which the text of a document may hold.
  let rest = '';
  child.stdout
    .setEncoding('utf8')
    .on('error', fail)
    .on('data', (chunk: string) => {
      rest += chunk;
      if (!chunk.includes('\n')) return;
      const lines = rest.split('\n');
      rest = lines.pop()!;
      lines.forEach(take);
    });
  function take(line: string) {
    if (failed) return;
    try {
      const reply = JSON.parse(line);
      const task = pending.get(reply.id);
      if (!task || !validReply(reply) || (!reply.error && reply.op !== task.op)) return fail();
      if (reply.progress) return task.progress?.(reply.progress);
      pending.delete(reply.id);
      if (reply.error) task.reject(reply.error);
      else task.resolve(reply.result);
    } catch {
      fail();
    }
  }
  const call: Call = <T>(
    op: string,
    input: unknown,
    progress?: Progress,
    id: string = randomUUID(),
  ) =>
    new Promise<T>((resolve, reject) => {
      if (failed || pending.has(id)) return reject(coreFailed);
      pending.set(id, { op, progress, resolve: (value) => resolve(value as T), reject });
      child.stdin.write(JSON.stringify({ id, op, input }) + '\n');
    });
  return { call, close: () => child.stdin.end() };
}
