import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { Call } from '../shared/core.ts';

const nothing = { database_version: null, built_at: null, read_up_to: null, projects: [] };
const report = (error: { code?: string; message: string }) => {
  if (error.code !== 'no_database') console.error(error.message);
};

/** What is published, received into a folder of this PC as an office PC does, and asked there. */
export function archive(home: string, models: string, search: Call) {
  let last: Promise<unknown> = Promise.resolve();
  let arrived = last;
  let model: Promise<unknown> | undefined;

  /** Takes the version that a folder publishes. Until it can answer, questions wait. */
  function follow(folder: string) {
    const version = Promise.withResolvers<unknown>();
    const copy = () =>
      search('copy_database', { folder }, (state) => {
        // Nothing complete was here, so the version answers while it arrives.
        if (state.database_version === state.copying) version.resolve(undefined);
      });
    // Where the folder is out of reach, what is on this PC answers.
    last = last.then(() => folder && copy()).catch(report);
    void last.then(version.resolve);
    arrived = version.promise;
  }

  async function open(folder: string) {
    model = undefined;
    // What cannot be opened is received again.
    await search('open_database', { home: join(home, 'parts') }).catch(report);
    follow(folder);
  }

  const call: Call = async (op, input) => {
    await arrived;
    return search(op, input);
  };

  /** The files per project, also before the first publication. */
  const count = () =>
    call('count_files', {}).catch((error) => {
      if (error.code === 'no_database') return nothing;
      throw error;
    });

  /** The model that a version names lies unpacked beside its packed form. */
  async function loadModel() {
    const packed = (await readdir(models)).find((name) => name.endsWith('.onnx.zst'));
    if (!packed) throw Error('no packed model in ' + models);
    const name = packed.slice(0, -4);
    await search('load_model', { model: name, model_file: join(models, name) });
  }

  async function candidates(question: string) {
    await arrived;
    await (model ??= loadModel().catch((error) => {
      model = undefined;
      report(error);
    }));
    return search('search_documents', { question });
  }
  return { open, follow, call, count, candidates };
}
