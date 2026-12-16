import type { KeeperApi } from './keeper-types';
import type { ReaderApi } from './reader-types';

type Operation = keyof ReaderApi | keyof KeeperApi;
export const disconnected = () => new Error('알것과 연결이 끊겼습니다. 다시 시도해 주세요.');

export async function post(operation: Operation, input: object) {
  const response = await fetch(`/api/${operation}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  }).catch(() => {
    throw disconnected();
  });
  if (!response.ok) throw await response.json();
  return response;
}

export async function read<T>(operation: Operation, input = {}): Promise<T> {
  return (await post(operation, input)).json();
}
