// The structure rules of a code project, as a checker.
//
// The rules themselves are in the `code-manager` skill, `references/structure.md`. This file is
// their code. `code-manager.mjs init` copies it into a project as `scripts/check-structure.mjs`,
// with the project's template rules beside it (`check-structure.<template>.json`), so that the
// check runs on any PC and in CI without the skill. It needs only Node 22 or newer; with git it
// looks at what git keeps or would keep, without git at every file.
//
//   node check-structure.mjs [<folder>] [--json] [--all]
//
//   <folder>  the project's root. Default: the current folder.
//   --json    print the result as JSON instead of lines.
//   --all     after the structure rules, run every part's own checks: the commands each part
//             states under `check` in `structure.json`, in the part's folder. The one command
//             for a project with several parts.
//
// Which kind of project it is comes from `structure.json` at the root (its parts, their templates
// and languages, the project's exceptions). Without that file the checker detects the parts and
// says what it assumed.
//
// Exit codes: 0 no error (warnings do not count). 1 at least one error, or with --all a part's
// check that failed. 2 it could not run.

import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// --- The general rules as values (structure.md names the same lists; a test holds them together)

/** Throwaway probes and notes. Ignored by git, emptied when the task ends. */
export const SCRATCH = '.scratch';
export const CONFIG = 'structure.json';
/** What `design-system add` writes: the mapping, the source, and every file it brought. */
export const DESIGN_SYSTEM = 'design-system.json';
/** A design system's own repository: which of its files go where when a project brings it in. */
export const DESIGN_SYSTEM_MAP = 'design-system.map.json';

/** Files any project may have at its root. A language and a template add their own. */
export const ROOT_FILES = [
  'README.md',
  'CLAUDE.md',
  'AGENTS.md',
  'SKILLS.md',
  'CALENDAR.md',
  'LICENSE',
  'paseo.json',
  CONFIG,
  DESIGN_SYSTEM,
  DESIGN_SYSTEM_MAP,
  '.gitignore',
  '.gitattributes',
  '.worktreeinclude',
  '.mcp.json',
  '.editorconfig',
  '.env.example',
];
/** Folders any project may have at its root, also where a template fixes the tree. */
export const ROOT_FOLDERS = [
  'src',
  'scripts',
  'tests',
  'docs',
  'contracts',
  'LICENSES',
  '.github',
  '.claude',
  '.codex',
];

/**
 * Files known everywhere by a name in capitals, with or without an ending (`LICENSE`, `OFL.txt`,
 * `CHANGELOG.md`, `LICENSE-MIT`). Such a file passes the naming rule wherever it lies, may lie at
 * a part's root, and is never moved on its own: it goes where the files beside it go.
 */
export const CONVENTIONAL_NAMES = [
  'README',
  'LICENSE',
  'LICENCE',
  'UNLICENSE',
  'COPYING',
  'COPYRIGHT',
  'NOTICE',
  'PATENTS',
  'OFL',
  'UFL',
  'FONTLOG',
  'THIRD_PARTY_NOTICES',
  'AUTHORS',
  'CONTRIBUTORS',
  'MAINTAINERS',
  'CREDITS',
  'CODEOWNERS',
  'CHANGELOG',
  'CHANGES',
  'HISTORY',
  'CONTRIBUTING',
  'CODE_OF_CONDUCT',
  'SECURITY',
  'SUPPORT',
];
/** Of those, the licences. As text (no ending, `.md`, `.txt`, `.rst`) they count in any case. */
export const LICENCE_NAMES = [
  'LICENSE',
  'LICENCE',
  'UNLICENSE',
  'COPYING',
  'COPYRIGHT',
  'NOTICE',
  'PATENTS',
  'OFL',
  'UFL',
];
/** A folder of licence texts. Either spelling, singular or plural, any case. */
export const LICENCE_FOLDER = 'LICENSES';

/** Endings that only data has: such a file keeps the name it came with, wherever it lies. */
export const DATA_ENDINGS = [
  '.csv',
  '.tsv',
  '.xlsx',
  '.xls',
  '.ods',
  '.parquet',
  '.feather',
  '.arrow',
  '.jsonl',
  '.ndjson',
  '.geojson',
  '.shp',
  '.shx',
  '.dbf',
  '.prj',
  '.cpg',
  '.sbn',
  '.sbx',
  '.qpj',
  '.gpkg',
  '.kml',
  '.kmz',
  '.gpx',
  '.sqlite',
  '.nc',
  '.h5',
  '.hdf5',
];
/** A folder of this name holds data: what is not source code in it keeps its name too. */
export const DATA_FOLDER = 'data';

/** What a language's own tools expect at the root. Found by a marker file. */
export const LANGUAGES = {
  node: {
    markers: ['package.json'],
    rootFiles: [
      'package.json',
      'package-lock.json',
      'pnpm-lock.yaml',
      'yarn.lock',
      'bun.lock',
      'tsconfig.json',
      '.npmrc',
      '.nvmrc',
      '.node-version',
      '.prettierrc.json',
      '.prettierignore',
    ],
    rootPatterns: ['^tsconfig\\.[a-z0-9-]+\\.json$', '^[a-z0-9-]+\\.config\\.(js|cjs|mjs|ts)$'],
    loose: {},
  },
  python: {
    markers: ['pyproject.toml', 'setup.py', 'requirements.txt'],
    rootFiles: [
      'pyproject.toml',
      'uv.lock',
      'poetry.lock',
      'requirements.txt',
      'setup.py',
      'setup.cfg',
      'conftest.py',
      'noxfile.py',
      'tox.ini',
      'pytest.ini',
      'MANIFEST.in',
      '.python-version',
    ],
    rootPatterns: ['^requirements[-_a-z0-9]*\\.txt$'],
    // Where a loose file of this kind usually lives.
    loose: {
      '.ipynb': 'notebooks',
      '.csv': 'data',
      '.tsv': 'data',
      '.parquet': 'data',
      '.xlsx': 'data',
    },
  },
  rust: {
    markers: ['Cargo.toml'],
    rootFiles: [
      'Cargo.toml',
      'Cargo.lock',
      'rust-toolchain.toml',
      'rustfmt.toml',
      'clippy.toml',
      'build.rs',
    ],
    rootPatterns: [],
    loose: {},
    // A workspace's crates belong to the part that holds the workspace.
    within: true,
  },
  dotnet: {
    markers: [],
    // A solution or a project file, whatever its name.
    markerPatterns: ['\\.(sln|slnx|csproj)$'],
    rootFiles: [
      'Directory.Build.props',
      'Directory.Build.targets',
      'Directory.Packages.props',
      'global.json',
      'nuget.config',
      'NuGet.Config',
    ],
    rootPatterns: ['^[A-Za-z0-9_.-]+\\.(sln|slnx|csproj)$'],
    loose: {},
    // A solution's projects belong to the part that holds the solution.
    within: true,
  },
};

/**
 * The names a part's language is recorded under in `structure.json` (`languages.md` says which
 * one a part gets), each with the language above whose marker a part written in it holds. A
 * name that is not listed is accepted with its reason.
 */
export const PART_LANGUAGES = {
  typescript: 'node',
  javascript: 'node',
  python: 'python',
  rust: 'rust',
  csharp: 'dotnet',
  cpp: null,
  html: null,
};
/**
 * The languages a row of the table gives by the kind of work alone: recorded without a reason.
 * Every other one is recorded with what requires it (Python: the library, the host or the
 * study; C++: the library it links). TypeScript is given for a screen; outside the browser it
 * needs its reason too, as a warning, because servers written before that rule stay.
 */
export const LANGUAGES_BY_KIND = ['typescript', 'rust', 'csharp', 'html'];
const REASON = {
  python:
    'Python is chosen only where something requires it, and the record names that thing: the library that has no equal elsewhere, the host that takes only Python, or the study an exploratory analysis is for',
  cpp: 'C++ is chosen only to link an existing C++ library or SDK that has no binding, and the record names it',
};

/** A part with one of these has a screen, so its TypeScript runs in the browser. */
const SCREEN_EXT = new Set(['.html', '.tsx', '.jsx', '.vue', '.svelte']);

/** Files smaller than this are not compared: a one-line file can be the same as another by chance. */
export const DUPLICATE_BYTES = 100;
/** A file larger than this does not belong in git. */
export const HEAVY_BYTES = 10 * 1024 * 1024;
const HEAVY_EXT = new Set(
  '.3dm .3dmbak .dwg .rvt .skp .blend .psd .psb .ai .indd .zip .7z .rar'.split(' '),
);

const FONT_EXT = new Set(['.woff2', '.woff', '.ttf', '.otf', '.eot']);
const MEDIA_EXT = new Set(
  '.png .jpg .jpeg .webp .avif .gif .svg .ico .bmp .tif .tiff .mp4 .webm .mov'.split(' '),
);
const SCRIPT_EXT = new Set(['.mjs', '.js', '.cjs', '.ts', '.py', '.sh', '.ps1', '.bat', '.cmd']);
// Source files whose language names them otherwise: with underscores, or with capitals.
const SNAKE_EXT = new Set('.py .pyi .ipynb .rs .rb .go .c .h .cpp .hpp .sql .r .rmd'.split(' '));
const CAPITAL_EXT = new Set('.cs .java .kt .swift .vb .fs .csproj .sln .slnx'.split(' '));
// Of those, the project files .NET's own tools name after the namespace: `Company.Product.csproj`.
const PROJECT_FILE = /^[A-Za-z][A-Za-z0-9]*(\.[A-Za-z0-9]+)*\.(csproj|sln|slnx)$/;
// A file kept as a template for another project, and the component files it can hold.
const TEMPLATE_END = /(?<=.)\.tmpl$/;
const COMPONENT_EXT = ['.tsx', '.jsx'];
// What is source code also inside a data folder, and so follows the naming rule there.
const SOURCE_EXT = new Set([
  ...SCRIPT_EXT,
  ...SNAKE_EXT,
  ...CAPITAL_EXT,
  ...'.mts .cts .tsx .jsx .css .scss .html .vue .svelte'.split(' '),
]);
const DATA_EXT = new Set(DATA_ENDINGS);
// What a language's own tools name: such a file keeps that name wherever it lies.
const TOOL_NAMED = new Set(Object.values(LANGUAGES).flatMap((language) => language.rootFiles));
// Source whose imports are read, and how an import names a file of the part's `scripts/`.
const IMPORTING_EXT = new Set('.ts .tsx .mts .cts .js .jsx .mjs .cjs .py'.split(' '));
const JS_IMPORT = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)['"]([^'"\n]+)['"]/g;
const PY_IMPORT = /^[ \t]*(?:from|import)[ \t]+scripts\.([A-Za-z0-9_]+)/gm;
const FONT_FOLDER = /^fonts?$/i;
const NAME_TAIL = '([-_.][A-Za-z0-9]+)*$';
const CONVENTIONAL = new RegExp(`^(${CONVENTIONAL_NAMES.join('|')})${NAME_TAIL}`);
const LICENCE = new RegExp(`^(${LICENCE_NAMES.join('|')})${NAME_TAIL}`, 'i');
const LICENCE_TEXT = new Set(['', '.md', '.txt', '.rst']);
const LICENCE_DIR = /^licen[sc]es?$/i;

// What an install or a build makes again: never looked at, and an error when git tracks it.
const BUILT = new Set(
  'node_modules .venv venv __pycache__ .pytest_cache .mypy_cache .ruff_cache .ipynb_checkpoints'.split(
    ' ',
  ),
);
const SKIPPED = new Set(['.git', 'dist', 'coverage', SCRATCH, ...BUILT]);

const WORD = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const SNAKE = /^_{0,2}[a-z0-9]+(_[a-z0-9]+)*_{0,2}$/;
const PASCAL = /^[A-Z][A-Za-z0-9]*$/;
const ADR = /^ADR-\d{3}-[a-z0-9]+(-[a-z0-9]+)*\.md$/;
// A document that tools and people look for by a name in capitals: README.md, CLAUDE.md, SKILL.md.
const CAPITAL_DOC = /^[A-Z][A-Z0-9_]*\.md$/;
const DOC_FILES = ['PRD.md', 'SPEC.md', 'DESIGN.md', 'PLAN.md'];
const STATUS_FILE = /^(todo|status|progress|notes?|memo|handoff)\.(md|txt)$/i;

// What a one-off probe or a kept-just-in-case copy is usually called.
const LEFTOVER_FOLDERS = new Set(
  'tmp temp scratch old backup backups bak archive junk wip probe probes'.split(' '),
);
const LEFTOVER_EXT = new Set(['.bak', '.orig', '.old', '.tmp', '.log', '.swp']);
const LEFTOVER_STEM = /^(tmp|temp|probe|scratch|try|untitled|foo|asdf|junk|wip)(?![a-z])/i;
// A spare copy by its name alone, and one that is only told by the file it copies lying beside it
// (`report-backup.md` beside `report.md`; `worktree-backup.mjs` alone is a tool's name).
const LEFTOVER_TAIL = /([-_ ](old|bak|orig|final)\d*|\scopy\d*|\s\(\d+\)|\s-\s복사본)$/i;
const COPY_TAIL = /^(.+)[-_ ](copy|backup)\d*$/i;
const LOOSE_TEST = /^test(\d*|[-_].*)$/i;

// Test files, and the file each one tests.
const TEST_NAMES = [
  {
    re: /^(.*)\.(?:test|spec)\.(ts|tsx|js|jsx|mjs|cjs)$/,
    subjects: (m) => ['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs'].map((x) => `${m[1]}.${x}`),
  },
  { re: /^test_(.*)\.py$/, subjects: (m) => [`${m[1]}.py`] },
  { re: /^(.*)_test\.(py|go)$/, subjects: (m) => [`${m[1]}.${m[2]}`] },
];

// Folder names other projects use for what the general folders hold.
const ALIASES = {
  tools: 'scripts',
  tool: 'scripts',
  bin: 'scripts',
  script: 'scripts',
  test: 'tests',
  doc: 'docs',
  documentation: 'docs',
};

// --- Names

const ext = (name) => path.posix.extname(name).toLowerCase();
const stemOf = (name) => name.replace(/^\./, '').split('.')[0];
const tailOf = (name) => name.replace(/^\./, '').split('.').slice(1);
const under = (file, folder) => file === folder || file.startsWith(folder + '/');
const dirOf = (file) => path.posix.dirname(file);
const baseOf = (file) => path.posix.basename(file);

/** A template file's name in the project it is for: `AGENTS.md.tmpl` becomes `AGENTS.md`. */
const liveName = (name) => name.replace(TEMPLATE_END, '');

/** A file known by a conventional name: a licence, a changelog, a readme. */
function isPaper(name) {
  return CONVENTIONAL.test(name) || (LICENCE.test(name) && LICENCE_TEXT.has(ext(name)));
}

/**
 * A font's licence named after the font, beside it: `Inter-OFL.txt` with `Inter.woff2` or
 * `Inter-Regular.woff2`. Without that font in the same folder the name is like any other.
 */
function isFontLicence(project, file) {
  const name = baseOf(file);
  if (!LICENCE_TEXT.has(ext(name))) return false;
  return project.files.some((font) => {
    if (!FONT_EXT.has(ext(font)) || dirOf(font) !== dirOf(file)) return false;
    // The font's whole name, or its family: the part before the style.
    const whole = baseOf(font).slice(0, -ext(font).length);
    return [whole, whole.split(/[-_.[]/)[0]].some(
      (of) =>
        /^[-_]/.test(name.slice(of.length)) &&
        name.startsWith(of) &&
        LICENCE.test(name.slice(of.length + 1)),
    );
  });
}

/** The folders of a path, from a part's root, that lead into a folder of licence texts. */
function licenceFolderAt(rel) {
  const folders = rel.split('/').slice(0, -1);
  const at = folders.findIndex((folder) => LICENCE_DIR.test(folder));
  return at < 0 ? null : folders.slice(0, at + 1).join('/');
}

/** The data folder a path lies in: one named `data`, or one the part states. */
function dataFolderAt(part, rel) {
  const folders = rel.split('/').slice(0, -1);
  const at = folders.indexOf(DATA_FOLDER);
  if (at >= 0) return folders.slice(0, at + 1).join('/');
  return (
    part.rules.dataFolders.find((folder) => rel.startsWith(folder.replace(/\/+$/, '') + '/')) ??
    null
  );
}

/** Whether a file is data: by an ending only data has, or by lying in a data folder. */
function isData(part, rel) {
  const name = baseOf(rel);
  if (DATA_EXT.has(ext(name)) || tailOf(name).some((p) => p.toLowerCase() === 'shp')) return true;
  return dataFolderAt(part, rel) !== null && !SOURCE_EXT.has(ext(name));
}

/** `fooBar_baz Qux` to `foo-bar-baz-qux`. Empty when the name has no Latin letter or digit. */
export function kebab(text) {
  return text
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
}

/** `date-picker` to `DatePicker`. */
export function pascal(text) {
  return kebab(text)
    .split('-')
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join('');
}

const withTail = (stem, name) =>
  [(name.startsWith('.') ? '.' : '') + stem, ...tailOf(name).map((p) => p.toLowerCase())].join('.');

/** A file's name by the rule for its kind, or null when it has no Latin letter or digit. */
export function fixedName(name) {
  const stem = kebab(stemOf(name));
  if (!stem) return null;
  return withTail(SNAKE_EXT.has(ext(liveName(name))) ? stem.replaceAll('-', '_') : stem, name);
}

function pascalName(name, stem = stemOf(name)) {
  const made = pascal(stem);
  return made ? withTail(made, name) : null;
}

/** Why a path looks like a one-off probe or a spare copy, or null. `has` knows the files. */
export function leftoverReason(file, has = () => false) {
  const parts = file.split('/');
  const name = parts.pop();
  if (parts[0]?.startsWith('.')) return null;
  for (let i = 0; i < parts.length; i += 1) {
    const folder = parts[i];
    if (folder === '__snapshots__') continue;
    const isPackage = has([...parts.slice(0, i + 1), '__init__.py'].join('/'));
    if ((folder.startsWith('_') && !isPackage) || LEFTOVER_FOLDERS.has(folder.toLowerCase()))
      return {
        key: parts.slice(0, i + 1).join('/') + '/',
        why: `the folder \`${folder}/\` is named like a place for one-off work`,
      };
  }
  const key = [...parts, name].join('/');
  if (LEFTOVER_EXT.has(ext(name)) || name.endsWith('~'))
    return { key, why: 'its ending is one a tool or a spare copy leaves behind' };
  const stem = stemOf(name);
  const whole = name.replace(/\.[^.]+$/, '');
  if (LEFTOVER_STEM.test(stem)) return { key, why: 'it is named like a one-off probe' };
  if (LEFTOVER_TAIL.test(whole) || LEFTOVER_TAIL.test(stem))
    return { key, why: 'it is named like a spare copy of another file' };
  const copied = COPY_TAIL.exec(whole);
  if (copied && has([...parts, copied[1] + name.slice(whole.length)].join('/')))
    return {
      key,
      why: `it is named like a spare copy of \`${copied[1] + name.slice(whole.length)}\` beside it`,
    };
  const isTest = TEST_NAMES.some((t) => t.re.test(name)) || parts.includes('tests');
  if (!isTest && parts[0] !== 'src' && LOOSE_TEST.test(stem))
    return { key, why: 'it is named like a one-off test' };
  return null;
}

/**
 * `leftoverReason` for a file of a project. Received data in a data folder is not taken for a
 * leftover by its name or by the folders it came in; a data folder inside `tmp/` still is one.
 */
export function leftoverOf(project, file) {
  const reason = leftoverReason(file, project.has);
  if (!reason) return null;
  const part = project.partOf(file);
  const rel = part.rel(file);
  const folder = dataFolderAt(part, rel);
  if (!folder || !isData(part, rel)) return reason;
  return reason.key.endsWith('/') && under(part.at(folder), reason.key.slice(0, -1))
    ? reason
    : null;
}

// --- Reading the project

function realCase(folder) {
  const real = fs.realpathSync.native(folder);
  return process.platform === 'win32' ? real.toLowerCase() : real;
}

function gitOut(root, args) {
  return execFileSync('git', ['-C', root, '-c', 'core.quotepath=off', ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    maxBuffer: 256 * 1024 * 1024,
  });
}

/** Whether `root` is the top folder of a git repository. */
export function isGitRoot(root) {
  try {
    return realCase(gitOut(root, ['rev-parse', '--show-toplevel']).trim()) === realCase(root);
  } catch {
    return false;
  }
}

function walk(root, folder = '') {
  return fs.readdirSync(path.join(root, folder), { withFileTypes: true }).flatMap((entry) => {
    if (SKIPPED.has(entry.name) || entry.name.endsWith('.egg-info')) return [];
    const relative = folder ? `${folder}/${entry.name}` : entry.name;
    return entry.isDirectory() ? walk(root, relative) : [relative];
  });
}

/**
 * The project's files, with `/`, sorted. In a git repository: what git tracks, and what it would
 * track (untracked and not ignored). Elsewhere: every file. Never what an install or a build
 * makes again, and never the scratch folder.
 */
export function listFiles(root) {
  if (!isGitRoot(root)) return walk(root).sort();
  const listed = gitOut(root, ['ls-files', '--cached', '--others', '--exclude-standard', '-z']);
  return [...new Set(listed.split('\0').filter(Boolean))]
    .filter((file) => !file.split('/').some((p) => SKIPPED.has(p) || p.endsWith('.egg-info')))
    .filter((file) => fs.statSync(path.join(root, file), { throwIfNoEntry: false })?.isFile())
    .sort();
}

export function hashFile(file) {
  return createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** Template rules by name: copies beside this file first, then the skill's own templates. */
export function loadTemplates() {
  const found = new Map();
  for (const entry of fs.readdirSync(HERE)) {
    const name = /^check-structure\.([a-z0-9-]+)\.json$/.exec(entry)?.[1];
    const rules = name && readJson(path.join(HERE, entry));
    if (rules) found.set(name, rules);
  }
  const shipped = path.join(HERE, '..', 'templates');
  if (fs.existsSync(shipped))
    for (const name of fs.readdirSync(shipped)) {
      const rules = !found.has(name) && readJson(path.join(shipped, name, 'rules.json'));
      if (rules) found.set(name, rules);
    }
  return found;
}

/** The rules of one part: the general ones, its languages', its template's, its own. */
function mergeRules(languages, sources) {
  const rules = {
    rootFiles: new Set([...ROOT_FILES, 'SLACK.md']), // Accept existing project files only.
    rootPatterns: [],
    rootFolders: new Set(ROOT_FOLDERS),
    strictRoot: false,
    folders: {},
    units: {},
    capitals: null,
    asPublished: [],
    places: {},
    loose: {},
    looseCode: [],
    dataFolders: [],
    mediaOutside: [],
    discouraged: [],
    sorted: [],
    aliases: { ...ALIASES },
    aliasRoots: [''],
    notes: [],
  };
  for (const source of [...languages.map((name) => LANGUAGES[name]), ...sources.filter(Boolean)]) {
    for (const file of source.rootFiles ?? []) rules.rootFiles.add(file);
    for (const folder of source.rootFolders ?? []) rules.rootFolders.add(folder);
    for (const pattern of source.rootPatterns ?? []) rules.rootPatterns.push(new RegExp(pattern));
    if (source.strictRoot !== undefined) rules.strictRoot = source.strictRoot;
    Object.assign(rules.folders, source.folders);
    Object.assign(rules.units, source.units);
    if (source.naming?.capitals) rules.capitals = source.naming.capitals;
    rules.asPublished.push(...(source.naming?.asPublished ?? []));
    Object.assign(rules.places, source.places);
    Object.assign(rules.loose, source.loose);
    rules.looseCode.push(...(source.looseCode ?? []));
    rules.dataFolders.push(...(source.dataFolders ?? []));
    rules.mediaOutside.push(...(source.mediaOutside ?? []));
    rules.discouraged.push(...(source.discouraged ?? []));
    rules.sorted.push(...(source.sorted ?? []));
    Object.assign(rules.aliases, source.aliases);
    rules.aliasRoots.push(...(source.aliasRoots ?? []));
    rules.notes.push(...(source.notes ?? []));
  }
  return rules;
}

/**
 * What the project is: its files, its parts with their rules, its exceptions, and the lines
 * saying what was stated and what was assumed.
 */
export function readProject(root) {
  const findings = [];
  const assumed = [];
  const all = listFiles(root);
  const known = new Set(all);
  const has = (file) => known.has(file);
  const config = known.has(CONFIG) ? readJson(path.join(root, CONFIG)) : null;
  if (known.has(CONFIG) && !config)
    findings.push({ level: 'error', rule: 'config', path: CONFIG, message: 'Not valid JSON.' });
  const templates = loadTemplates();
  const at = (partRoot, file) => (partRoot === '.' ? file : `${partRoot}/${file}`);
  const lying = new Map(); // a folder, and the names of the files directly in it
  for (const file of all) lying.set(dirOf(file), [...(lying.get(dirOf(file)) ?? []), baseOf(file)]);
  const isMarker = (language, name) =>
    language.markers.includes(name) ||
    (language.markerPatterns ?? []).some((pattern) => new RegExp(pattern).test(name));
  const languagesAt = (partRoot) =>
    Object.keys(LANGUAGES).filter((name) =>
      (lying.get(partRoot) ?? []).some((file) => isMarker(LANGUAGES[name], file)),
    );

  let stated = Array.isArray(config?.parts) ? config.parts : null;
  if (!stated) {
    // Detected: the root, and every folder up to two levels down that holds a language's marker.
    const roots = new Set(['.']);
    for (const file of all) {
      const parts = file.split('/');
      if (
        parts.length >= 2 &&
        parts.length <= 3 &&
        Object.values(LANGUAGES).some((language) => isMarker(language, parts.at(-1)))
      )
        roots.add(parts.slice(0, -1).join('/'));
    }
    // A solution's projects and a workspace's crates are of the part that holds them, not parts.
    const inside = (partRoot) =>
      languagesAt(partRoot).every(
        (name) =>
          LANGUAGES[name].within &&
          [...roots].some(
            (other) =>
              other !== partRoot &&
              (other === '.' || under(partRoot, other)) &&
              languagesAt(other).includes(name),
          ),
      );
    stated = [...roots]
      .sort()
      .filter((partRoot) => partRoot === '.' || !inside(partRoot))
      .map((partRoot) => ({ root: partRoot }));
  }

  const parts = [];
  for (const entry of stated) {
    const partRoot = String(entry?.root ?? '.').replace(/^\.\/|\/+$/g, '') || '.';
    const languages = languagesAt(partRoot);
    let template = entry.template ?? null;
    let how = 'stated in ' + CONFIG;
    if (template && !templates.has(template)) {
      findings.push({
        level: 'error',
        rule: 'config',
        path: CONFIG,
        message: `The rules of the template \`${template}\` are not here. They are \`scripts/check-structure.${template}.json\`, copied from the code-manager skill.`,
      });
      template = null;
    }
    if (!config) {
      how = 'detected';
      const pkg = readJson(path.join(root, at(partRoot, 'package.json')));
      const uses = { ...pkg?.dependencies, ...pkg?.devDependencies };
      for (const [name, rules] of templates) {
        const needs = rules.detect?.dependencies;
        if (needs?.length && needs.every((dep) => dep in uses)) {
          template = name;
          how = `detected from ${needs.join(' and ')} in package.json`;
        }
      }
    }
    const kind = [
      template ? `the \`${template}\` template` : null,
      languages.length ? languages.join(' and ') : null,
    ]
      .filter(Boolean)
      .join(', ');
    // The language the part is written in, as recorded: stated for the part, or by the template
    // it states. What the checker finds by a marker is detected, not recorded.
    const text = (value) => (typeof value === 'string' ? value.trim() : '');
    const commands = (Array.isArray(entry.check) ? entry.check : [entry.check ?? '']).map(text);
    if (
      (entry.language !== undefined && !text(entry.language)) ||
      (entry.check !== undefined && commands.some((command) => !command))
    )
      findings.push({
        level: 'error',
        rule: 'config',
        path: CONFIG,
        message: `The part \`${partRoot}\` states a \`language\` or a \`check\` that is not text: \`language\` is one name, \`check\` one command or a list of commands.`,
      });
    parts.push({
      root: partRoot,
      template,
      languages,
      language:
        text(entry.language).toLowerCase() ||
        (config && template && templates.get(template).language) ||
        null,
      why: text(entry.why),
      check: commands.filter(Boolean),
      rules: mergeRules(languages, [template && templates.get(template), entry.rules]),
      at: (file) => at(partRoot, file),
      rel: (file) => (partRoot === '.' ? file : file.slice(partRoot.length + 1)),
      says: `part \`${partRoot}\`: ${kind || 'no language found'} (${how})${template ? '' : '; no template, so the general rules' + (languages.length ? " and the language's usual files" : '')}`,
      // Only a part nobody stated is looked at for what it resembles.
      guessed: !config || !Array.isArray(config.parts),
    });
  }
  const described = [...parts];
  if (!parts.some((part) => part.root === '.'))
    parts.push({
      root: '.',
      template: null,
      languages: languagesAt('.'),
      rules: mergeRules(languagesAt('.'), []),
      at: (file) => file,
      rel: (file) => file,
    });
  // The deepest part that holds a file is the file's part.
  parts.sort((a, b) => b.root.length - a.root.length);
  const partOf = (file) => parts.find((part) => part.root === '.' || under(file, part.root));

  // A part without a language's marker can still be of a kind a template knows by its files (a
  // web page without a build). Say so: under the general rules alone its code has no place.
  for (const part of described) {
    assumed.push(part.says);
    if (!part.guessed || part.template || part.languages.length) continue;
    const endings = new Set(all.filter((file) => partOf(file) === part).map(ext));
    for (const [name, rules] of templates) {
      const like = rules.detect?.looksLike;
      if (!like?.all?.every((x) => endings.has(x)) || !like.any?.some((x) => endings.has(x)))
        continue;
      part.looksLike = name;
      // Its own code lying loose is then not a tool for `scripts/`, whatever its ending.
      part.rules.looseCode.push(
        ...(rules.looseCode ?? []).map((rule) => ({
          ...rule,
          say: `The part looks like a \`${name}\` part, so this is its own code and not a tool. With the template stated (see the first lines) \`plan\` says where it goes.`,
          choices: `State the \`${name}\` template in \`${CONFIG}\` and make the plan again. Or, to stay with the general rules, state the file under \`rules.rootFiles\` of its part.`,
        })),
      );
      assumed.push(
        `part \`${part.root}\`: looks like a \`${name}\` part without a build (${like.say}). The general rules have no place for its code. To have \`plan\` propose the move into the \`${name}\` template's tree, state the template: add { "root": "${part.root}", "template": "${name}" } to \`parts\` in \`${CONFIG}\``,
      );
      break;
    }
  }
  if (!config)
    assumed.push(`no \`${CONFIG}\`: write one to state the parts instead of having them detected`);

  // The language of a part is a choice that is written down (`languages.md`). An error, not a
  // warning: a warning does not fail the check, and a choice nobody has to write down is the
  // silent default this rule is there to stop. The fix is one line of `structure.json`.
  const withCode = described.filter(
    (part) => part.language || part.template || part.languages.length,
  );
  for (const part of described) {
    const where = part.root === '.' ? CONFIG : part.root + '/';
    const entry = `the entry of the part \`${part.root}\` under \`parts\` in \`${CONFIG}\``;
    const say = (message) =>
      findings.push({ level: 'error', rule: 'language', path: where, message });
    if (!part.language) {
      // One part alone may go unstated; a second part is where another language could have been
      // chosen, so from then on every part says its own.
      if (withCode.length < 2 || !withCode.includes(part)) continue;
      const names = Object.keys(PART_LANGUAGES);
      const found = part.languages.map((name) => names.find((n) => PART_LANGUAGES[n] === name));
      const line = part.template
        ? `"template": "${part.template}"`
        : `"language": "${found.length === 1 ? found[0] : 'the language it is written in'}"`;
      say(
        `The language of this part is not recorded${part.languages.length ? ` (the checker only found ${part.languages.join(' and ')} by a marker file)` : ''}. In a project with more than one part every part states its own, chosen by the table of the code-manager skill's \`references/languages.md\`: add ${line} to ${entry}.`,
      );
      continue;
    }
    if (!LANGUAGES_BY_KIND.includes(part.language) && !part.why)
      say(
        `\`${part.language}\` without its reason. ${REASON[part.language] ?? 'A language the table does not give for a kind of work is recorded with why it was chosen'}: add "why" to ${entry}.`,
      );
    if (
      part.language === 'typescript' &&
      !part.why &&
      !part.template &&
      !all.some((file) => partOf(file) === part && SCREEN_EXT.has(ext(file)))
    )
      findings.push({
        level: 'warning',
        rule: 'language',
        path: where,
        message: `\`typescript\` outside the browser without its reason. A new part there is Rust unless a host or a library requires TypeScript: add "why" with its name to ${entry}. A part from before 2026-12-26 is not rewritten: its "why" says that it is older.`,
      });
    const marker = PART_LANGUAGES[part.language];
    if (marker && part.languages.length && !part.languages.includes(marker))
      say(
        `Recorded as \`${part.language}\`, but the part holds the marker file of ${part.languages.join(' and ')} and none of ${marker}. Correct \`language\` in ${entry}.`,
      );
  }
  // The root command runs what the parts state: a part with code and no command is not checked.
  if (Array.isArray(config?.parts) && withCode.length > 1)
    for (const part of withCode)
      if (!part.check.length)
        findings.push({
          level: 'warning',
          rule: 'check',
          path: part.root === '.' ? CONFIG : part.root + '/',
          message: `No check is stated for this part, so the root command (\`--all\`) runs none of its tests. Add "check" to the entry of the part \`${part.root}\` under \`parts\` in \`${CONFIG}\`: the command that runs the part's own checks, or a list of them.`,
        });

  const allowed = [];
  for (const entry of Array.isArray(config?.allow) ? config.allow : []) {
    const where = typeof entry?.path === 'string' ? entry.path.replace(/\/+$/, '') : '';
    if (!where || !String(entry?.why ?? '').trim())
      findings.push({
        level: 'error',
        rule: 'config',
        path: CONFIG,
        message:
          'An entry of `allow` needs a `path` and a `why`: an exception without its reason is not accepted.',
      });
    else allowed.push(where);
  }
  const isAllowed = (file) => allowed.some((where) => under(file, where));

  return {
    root,
    all,
    files: all.filter((file) => !isAllowed(file)),
    has,
    parts,
    partOf,
    assumed,
    findings,
  };
}

// --- Names by the rule

/** Whether a file's own name follows the naming rule. */
function nameOk(project, file) {
  const part = project.partOf(file);
  // A template is judged by the name it gets where it is used.
  const isTemplate = TEMPLATE_END.test(baseOf(file));
  const rel = liveName(part.rel(file));
  const dir = path.posix.dirname(rel);
  const name = path.posix.basename(rel);
  if (CAPITAL_DOC.test(name) || isPaper(name) || TOOL_NAMED.has(name)) return true;
  if (dir === '.') return true; // the root rule decides about a part's root files
  // Received data is not renamed, and a licence text keeps the name its publisher gave it.
  if (isData(part, rel) || licenceFolderAt(rel) || isFontLicence(project, file)) return true;
  // A font keeps the name its publisher gave it; the font rule decides about its place.
  if (FONT_EXT.has(ext(name))) return /^[A-Za-z0-9._-]+$/.test(name);
  if (dir === 'docs' && DOC_FILES.includes(name)) return true;
  if (dir === 'docs/adr' || (isTemplate && dir.endsWith('/docs/adr'))) return ADR.test(name);
  // A file kept under the name its publisher gave it (a font and its licence).
  if (part.rules.asPublished.some((folder) => under(rel, folder)))
    return /^[A-Za-z0-9._-]+$/.test(name);
  if (PROJECT_FILE.test(name)) return true;
  const stem = stemOf(name);
  const tail = tailOf(name);
  const e = ext(name);
  if (!tail.every((p) => WORD.test(p) || p === 'R' || p === 'Rmd')) return false;
  if (WORD.test(stem.replace(/@[0-9]x$/, ''))) return true; // `logo@2x.png`: a picture's density
  if (SNAKE_EXT.has(e) && SNAKE.test(stem)) return true;
  if (CAPITAL_EXT.has(e) && /^[A-Za-z][A-Za-z0-9]*$/.test(stem)) return true;
  // A component file is named after its component, and so are the files that belong to it.
  const capitals = part.rules.capitals;
  if (capitals && PASCAL.test(stem) && under(rel, capitals.under)) {
    if (capitals.extensions.includes(e)) return true;
    return capitals.extensions.some((x) => project.has(`${path.posix.dirname(file)}/${stem}${x}`));
  }
  // The same for a template's component: which tree it will lie in is not known here.
  if (isTemplate && PASCAL.test(stem))
    return (
      COMPONENT_EXT.includes(e) ||
      COMPONENT_EXT.some((x) => project.has(`${dirOf(file)}/${stem}${x}.tmpl`))
    );
  return false;
}

/** How the folders on the way to source files may be named, by the language of those files. */
function folderCases(files) {
  const snake = new Set();
  const capital = new Set();
  for (const file of files) {
    const e = ext(liveName(file));
    const into = SNAKE_EXT.has(e) ? snake : CAPITAL_EXT.has(e) ? capital : null;
    if (!into) continue;
    const parts = file.split('/');
    for (let i = 1; i < parts.length; i += 1) into.add(parts.slice(0, i).join('/'));
  }
  return { snake, capital };
}

// --- Where a misplaced file belongs

/**
 * A licence, a readme or a changelog is never moved on its own: it goes where the files it lies
 * with go, under its own name, and stays when they stay or go different ways. A folder of licence
 * texts moves as one, with the folder it lies in.
 */
function paperPlace(project, file) {
  const part = project.partOf(file);
  const rel = part.rel(file);
  const anchor = dirOf(licenceFolderAt(rel) ?? rel);
  if (anchor === '.') return null; // at the part's root it is in its place
  const home = part.at(anchor);
  const tail = rel.slice(anchor.length + 1);
  const others = project.files.filter(
    (f) =>
      f.startsWith(home + '/') &&
      project.partOf(f) === part &&
      !isPaper(baseOf(f)) &&
      !isFontLicence(project, f) &&
      !licenceFolderAt(part.rel(f)),
  );
  const beside = others.filter((f) => dirOf(f) === home);
  const group = beside.length ? beside : others;
  // Where the folder's files go, each seen from the folder: fonts decide when they disagree.
  for (const set of [group, group.filter((f) => FONT_EXT.has(ext(f)))]) {
    if (!set.length) continue;
    const places = set.map((f) => {
      const place = suggestPlace(project, f);
      const depth = f.slice(home.length + 1).split('/').length;
      const folder = (place?.to ?? f).split('/').slice(0, -depth).join('/');
      return { folder, unsure: place?.unsure };
    });
    if (new Set(places.map((p) => p.folder)).size !== 1) continue;
    const { folder } = places[0];
    if (folder === home) return null;
    const unsure = places.find((p) => p.unsure)?.unsure;
    return {
      to: folder ? `${folder}/${tail}` : tail,
      why: 'it stays with the files it came with',
      ...(unsure ? { unsure } : {}),
    };
  }
  return null;
}

/**
 * The place for a file that is somewhere else, as `{ to, why }` with `to` from the project's
 * root, or null when the rules cannot tell (the person decides). A place that is a guess carries
 * `unsure`, the reason: it is proposed to the person and never moved on its own.
 */
export function suggestPlace(project, file) {
  const part = project.partOf(file);
  const rules = part.rules;
  const rel = part.rel(file);
  const parts = rel.split('/');
  const name = parts.at(-1);
  const e = ext(name);
  const stem = stemOf(name);
  // Received data keeps its name wherever it goes.
  const plain = isData(part, rel) ? name : (fixedName(name) ?? name);
  const to = (place, why) => ({ to: part.at(place), why });

  if (isPaper(name) || licenceFolderAt(rel) || isFontLicence(project, file))
    return paperPlace(project, file);
  if (FONT_EXT.has(e)) {
    const place = rules.places.fonts;
    if (!place || under(rel, place)) return null;
    // A family's folder stays: what follows a `fonts` folder, or the folder a licence shares.
    const folders = parts.slice(0, -1);
    const at = folders.findLastIndex((folder) => FONT_FOLDER.test(folder));
    const dir = dirOf(file);
    const family =
      at >= 0
        ? folders.slice(at + 1)
        : folders.length && project.files.some((f) => dirOf(f) === dir && isPaper(baseOf(f)))
          ? [folders.at(-1)]
          : [];
    return to([place, ...family, name].join('/'), `fonts live in one place, ${place}`);
  }
  // A component file is named in capitals, and so are the files named after it beside it; a
  // stylesheet or a script without one keeps its lowercase name.
  const unitFile = () => {
    const capitals = rules.capitals;
    const dir = dirOf(file);
    const bears =
      capitals &&
      project.files.some(
        (f) =>
          dirOf(f) === dir &&
          capitals.extensions.includes(ext(f)) &&
          kebab(stemOf(baseOf(f))) === kebab(stem),
      );
    return (bears && pascalName(name)) || plain;
  };
  const sorted = rules.sorted.find(
    (rule) => rule.extensions.includes(e) && new RegExp(rule.match, 'i').test(stem),
  );

  if (STATUS_FILE.test(name)) return null; // a task list is not moved, it is asked to go
  if (parts.length === 1) {
    if (rules.rootFiles.has(name) || rules.rootPatterns.some((p) => p.test(name))) return null;
    if (!fixedName(name)) return null;
    if (MEDIA_EXT.has(e))
      return rules.places.media
        ? to(`${rules.places.media}/${plain}`, `pictures and videos live in ${rules.places.media}`)
        : null;
    if (rules.loose[e])
      return to(`${rules.loose[e]}/${plain}`, `files of this kind live in ${rules.loose[e]}`);
    if (sorted) return to(`${sorted.to}/${plain}`, sorted.why);
    // The part's own code lying loose is not a tool: which place it gets is the person's call.
    if (rules.looseCode.some((rule) => rule.extensions.includes(e))) return null;
    if (/\.config\.[a-z]+$/.test(name) || /^\..*rc(\.[a-z]+)?$/.test(name)) return null; // a tool's settings
    if (SCRIPT_EXT.has(e))
      return to(`scripts/${plain}`, 'tools that are used again live in scripts');
    if (e === '.md') return to(`docs/${kebab(stem)}.md`, 'documents live in docs');
    return null;
  }

  if (
    MEDIA_EXT.has(e) &&
    rules.places.media &&
    rules.mediaOutside.some((folder) => under(rel, folder))
  )
    return to(
      `${rules.places.media}/${plain}`,
      `pictures and videos live in ${rules.places.media}`,
    );

  // A file lying directly in a folder of units (components) gets a folder of its own name.
  for (const folder of Object.keys(rules.units)) {
    if (path.posix.dirname(rel) !== folder || name === '.gitkeep' || !kebab(stem)) continue;
    return to(
      `${folder}/${kebab(stem)}/${unitFile()}`,
      `each one has its own folder under ${folder}`,
    );
  }

  // A folder under another name: at the part's root, or where the template says (`src`).
  for (const base of [...rules.aliasRoots].sort((a, b) => b.length - a.length)) {
    const depth = base ? base.split('/').length : 0;
    if (base && !under(rel, base)) continue;
    if (parts.length < depth + 2) continue;
    const folder = parts[depth];
    const isKnown = base
      ? rules.folders[base]?.folders?.includes(folder)
      : rules.rootFolders.has(folder);
    if (isKnown) return null;
    const target = rules.aliases[folder.toLowerCase()];
    const rest = parts.slice(depth + 1);
    const folders = rest.slice(0, -1).map((p) => kebab(p) || p);
    if (sorted) return to(`${sorted.to}/${plain}`, sorted.why);
    if (!target) return null;
    if (
      MEDIA_EXT.has(e) &&
      rules.places.media &&
      (under(rules.places.media, target) || rules.mediaOutside.some((f) => under(target, f)))
    )
      return to(
        [rules.places.media, ...folders, plain].join('/'),
        `pictures and videos live in ${rules.places.media}`,
      );
    const unit = rules.units[target];
    if (unit) {
      // One folder per unit. On the way down: a folder under another name for the same place
      // (`components/ui/`) is passed through; a folder with a file named after it is a unit; any
      // other folder is a guess, and a guess is proposed, never moved.
      const why = `each one has its own folder under ${target}`;
      const here = (count) => part.at([...parts.slice(0, depth + 1 + count)].join('/'));
      const filesIn = (dir) => project.files.filter((f) => dirOf(f) === dir);
      const groups = [];
      let unsure = null;
      let at = 0;
      for (; at < rest.length - 1; at += 1) {
        const folder = rest[at];
        if (rules.aliases[folder.toLowerCase()] === target) continue;
        const stems = filesIn(here(at + 1)).map((f) => kebab(stemOf(baseOf(f))));
        if (stems.includes(kebab(folder))) break;
        if (stems.includes('index')) {
          unsure = `no file in \`${folder}/\` is named after it, so it is not certain that it is one of them`;
          break;
        }
        groups.push(folder);
      }
      if (groups.length)
        unsure = `\`${groups.join('/')}/\` holds several of them and is not one itself: each would get its own folder, and the grouping would go`;
      const inside = rest.slice(at);
      let place;
      if (inside.length === 1) {
        // A flat file goes into a folder of its own name.
        if (!kebab(stem)) return null;
        place = to(`${target}/${kebab(stem)}/${unitFile()}`, why);
      } else {
        const own = kebab(inside[0]) || inside[0];
        const between = inside.slice(1, -1).map((p) => kebab(p) || p);
        const same = inside.length === 2 && kebab(stem) === own;
        place = to([target, own, ...between, same ? unitFile() : name].join('/'), why);
      }
      return unsure ? { ...place, unsure } : place;
    }
    const capitals = rules.capitals;
    if (capitals?.rename?.includes(target)) {
      const dir = path.posix.dirname(file);
      const isOne =
        capitals.extensions.includes(e) ||
        capitals.extensions.some(
          (x) => project.has(`${dir}/${stem}${x}`) || project.has(`${dir}/${pascal(stem)}${x}`),
        );
      return to(
        [target, ...folders, isOne ? (pascalName(name) ?? name) : plain].join('/'),
        `these live in ${target}`,
      );
    }
    return to([target, ...folders, plain].join('/'), `these live in ${target}`);
  }
  return null;
}

// --- The check

/**
 * Checks a project folder against the rules. Returns the project with `findings` (each
 * `{ level, rule, path, message }`, a few with `choices`: what the person can do about it), `notes`,
 * `duplicates` (groups of paths with one content) and `brought` (the files a design system brought).
 */
export function checkStructure(root) {
  const project = readProject(root);
  const { files, has } = project;
  const findings = project.findings;
  const notes = [];
  const add = (level, rule, where, message) => findings.push({ level, rule, path: where, message });
  const hint = (file) => {
    const place = suggestPlace(project, file);
    if (!place) return '';
    return place.unsure
      ? ` It may belong at \`${place.to}\` (${place.unsure}).`
      : ` It belongs at \`${place.to}\`: ${place.why}.`;
  };
  const seen = new Set();
  const once = (key) => (seen.has(key) ? false : Boolean(seen.add(key)));
  const cases = folderCases(files);
  const leftovers = new Set();
  const perFolder = new Map();
  for (const file of project.all) {
    const dir = path.posix.dirname(file);
    perFolder.set(dir, (perFolder.get(dir) ?? 0) + 1);
  }
  const partRoots = project.parts.map((part) => part.root).filter((r) => r !== '.');
  const fontHomes = new Set();
  // What a design system brought, as its part's `design-system.json` records it. The source's own
  // checks hold the form of those files, so the rules about a file's form (its name, where its
  // test lies, its kind, a component's own file) leave them alone; where they lie is still checked.
  const brought = new Set();
  for (const part of project.parts) {
    const manifest = has(part.at(DESIGN_SYSTEM))
      ? readJson(path.join(root, part.at(DESIGN_SYSTEM)))
      : null;
    const recorded = manifest?.files && typeof manifest.files === 'object' ? manifest.files : {};
    const inPart = Object.keys(recorded)
      .map((file) => part.at(file))
      .filter(has);
    for (const file of inPart) brought.add(file);
    if (inPart.length)
      notes.push(
        `${inPart.length} file(s) brought by a design system, as \`${part.at(DESIGN_SYSTEM)}\` records them: their names, tests and form are checked where they come from; where they lie is checked here.`,
      );
  }

  for (const file of files) {
    const part = project.partOf(file);
    const rules = part.rules;
    const rel = part.rel(file);
    const parts = rel.split('/');
    const name = parts.at(-1);
    const e = ext(name);

    // Leftovers first: a probe is not asked to move, it is asked to go.
    const leftover = brought.has(file) ? null : leftoverOf(project, file);
    if (leftover) {
      leftovers.add(file);
      if (once('leftover:' + leftover.key))
        add(
          'error',
          'leftover',
          leftover.key,
          `Looks like a leftover: ${leftover.why}. Delete it, or if it is a tool that is used again, move it to \`scripts/\` under a name that says what it does. Work in progress goes into \`${SCRATCH}/\`.`,
        );
      continue;
    }

    // The root and the tree.
    if (parts.length === 1) {
      if (
        !rules.rootFiles.has(name) &&
        !rules.rootPatterns.some((p) => p.test(name)) &&
        !isPaper(name)
      ) {
        const own = rules.looseCode.find((rule) => rule.extensions.includes(e));
        findings.push({
          level: 'error',
          rule: 'root',
          path: file,
          message: `A loose file at the root${part.root === '.' ? '' : ` of \`${part.root}\``}. The root holds only its listed files.${hint(file) || (own ? ` ${own.say}` : '')}`,
          // What the person can do about it, where the rule knows better than the general answer.
          ...(own?.choices && !hint(file) ? { choices: own.choices } : {}),
        });
      }
    } else {
      const top = parts[0];
      const holdsPart = partRoots.some((r) => under(r, part.at(top)));
      if (
        rules.strictRoot &&
        !rules.rootFolders.has(top) &&
        !LICENCE_DIR.test(top) &&
        !holdsPart &&
        once('tree:' + part.at(top))
      ) {
        const target = rules.aliases[top.toLowerCase()];
        add(
          'error',
          'tree',
          part.at(top) + '/',
          `A folder that is not part of the tree.${target ? ` Its files belong in \`${part.at(target)}/\`.` : ''}`,
        );
      }
      for (const [folder, only] of Object.entries(rules.folders)) {
        if (!under(rel, folder) || rel === folder) continue;
        const inside = rel.slice(folder.length + 1).split('/');
        if (inside.length === 1) {
          if (!(only.files ?? []).includes(inside[0]) && !isPaper(inside[0]))
            add(
              'error',
              'tree',
              file,
              `A loose file in \`${part.at(folder)}/\`. It holds only ${[...(only.files ?? []), ...(only.folders ?? []).map((f) => f + '/')].map((f) => `\`${f}\``).join(', ')}.`,
            );
        } else if (
          !(only.folders ?? []).includes(inside[0]) &&
          !LICENCE_DIR.test(inside[0]) &&
          once(`tree:${part.at(folder)}/${inside[0]}`)
        ) {
          const target = rules.aliases[inside[0].toLowerCase()];
          add(
            'error',
            'tree',
            `${part.at(folder)}/${inside[0]}/`,
            `A folder that is not part of \`${part.at(folder)}/\`.${target ? ` Its files belong in \`${part.at(target)}/\`.` : ''}`,
          );
        }
      }
    }

    // Fonts, pictures, discouraged kinds of file, heavy outputs.
    if (FONT_EXT.has(e)) {
      const place = rules.places.fonts;
      if (place && !under(rel, place))
        add(
          'error',
          'font',
          file,
          `A font outside \`${part.at(place)}/\`. Fonts live in that one place.`,
        );
      else if (!place) {
        // Without a stated place: one `fonts` folder with a folder per family is one place.
        const folders = file.split('/').slice(0, -1);
        const at = folders.findLastIndex((folder) => FONT_FOLDER.test(folder));
        fontHomes.add((at >= 0 ? folders.slice(0, at + 1) : folders).join('/') || '.');
      }
    }
    if (MEDIA_EXT.has(e) && rules.mediaOutside.some((folder) => under(rel, folder)))
      add('error', 'picture', file, `A picture or video inside the code.${hint(file)}`);
    for (const rule of brought.has(file) ? [] : rules.discouraged)
      if (under(rel, rule.under) && rule.extensions.includes(e))
        add('warning', 'kind', file, rule.say);
    const size = fs.statSync(path.join(root, file)).size;
    if (HEAVY_EXT.has(e) || size > HEAVY_BYTES)
      add(
        'error',
        'heavy',
        file,
        `A heavy output where git keeps it (${HEAVY_EXT.has(e) ? 'a model, drawing or archive' : `${Math.round(size / 1024 / 1024)} MB`}). Add it to \`.gitignore\`; it stays on disk, out of git.`,
      );

    // Names: every folder on the way once, then the file.
    const isNamed =
      !brought.has(file) && !file.split('/')[0].startsWith('.') && !parts.includes('__snapshots__');
    if (isNamed) {
      const whole = file.split('/');
      whole.slice(0, -1).forEach((folder, index) => {
        const key = whole.slice(0, index + 1).join('/');
        const partOfKey = project.partOf(key + '/x');
        if (
          partOfKey.rules.asPublished.some(
            (f) => under(partOfKey.rel(key), f) && partOfKey.rel(key) !== f,
          )
        )
          return;
        // Folders that came with received data or with licence texts keep their names too.
        const inside = partOfKey.rel(key + '/x');
        if (dataFolderAt(partOfKey, inside) && dataFolderAt(partOfKey, inside) !== dirOf(inside))
          return;
        if (licenceFolderAt(inside)) return;
        const ok =
          WORD.test(folder) ||
          folder.startsWith('.') ||
          (cases.snake.has(key) && SNAKE.test(folder)) ||
          (cases.capital.has(key) && /^[A-Za-z][A-Za-z0-9]*$/.test(folder));
        if (!ok && once('name:' + key))
          add(
            'error',
            'name',
            key + '/',
            `A folder name off the rule: lowercase letters, digits and hyphens${kebab(folder) ? `, such as \`${kebab(folder)}\`` : ''}.`,
          );
      });
      if (!nameOk(project, file)) {
        const capitals = rules.capitals;
        const want =
          PASCAL.test(stemOf(name)) && capitals
            ? `A name in capitals is only for a component file (${capitals.extensions.join(', ')}) under \`${part.at(capitals.under)}/\` and the files named after it.`
            : `Lowercase letters, digits and ${SNAKE_EXT.has(ext(liveName(name))) ? 'underscores' : 'hyphens'}${fixedName(name) ? `, such as \`${fixedName(name)}\`` : ''}.`;
        add('error', 'name', file, `A file name off the rule. ${want}`);
      }
    }

    // Tests: beside the file they test, or under `tests/`.
    const test = TEST_NAMES.map((t) => ({ t, m: t.re.exec(name) })).find((x) => x.m);
    if (test && !parts.includes('tests') && !brought.has(file)) {
      const dir = path.posix.dirname(file);
      if (
        !test.t.subjects(test.m).some((subject) => has(dir === '.' ? subject : `${dir}/${subject}`))
      )
        add(
          'error',
          'test',
          file,
          `A test that is neither beside the file it tests nor under \`${part.at('tests')}/\`.`,
        );
    }

    if (STATUS_FILE.test(name))
      add(
        'warning',
        'status',
        file,
        'Looks like a task or status list. Tasks belong to the issue tracker when the project has one; delete the file when it is only that.',
      );
    if (name === '.gitkeep' && perFolder.get(path.posix.dirname(file)) > 1)
      add('warning', 'leftover', file, 'The folder has files now: delete this placeholder.');
  }

  if (fontHomes.size > 1)
    add(
      'error',
      'font',
      [...fontHomes].sort().join('/, ') + '/',
      'Fonts in more than one folder. Fonts live in one place.',
    );

  // `scripts/` holds tools a person runs, never code the product runs. The one sign of it that
  // can be told dependably: the part's own source under `src/` imports a file from `scripts/`.
  for (const file of files) {
    const part = project.partOf(file);
    const e = ext(file);
    if (!under(part.rel(file), 'src') || !IMPORTING_EXT.has(e) || leftovers.has(file)) continue;
    if (fs.statSync(path.join(root, file)).size > 512 * 1024) continue;
    const text = fs.readFileSync(path.join(root, file), 'utf8');
    const imported = [];
    if (e === '.py')
      for (const match of text.matchAll(PY_IMPORT)) imported.push(part.at(`scripts/${match[1]}`));
    else
      for (const match of text.matchAll(JS_IMPORT))
        if (match[1].startsWith('.'))
          imported.push(path.posix.normalize(path.posix.join(dirOf(file), match[1])));
    for (const target of imported) {
      if (!target.split('/').includes('scripts')) continue;
      // The file as the import names it: with its ending, without it, or as a folder.
      const found =
        files.find((f) => f === target) ??
        files.find((f) => f.startsWith(target + '.') || f.startsWith(target + '/'));
      // Only the `scripts/` at a part's root is the place for tools.
      if (!found || !under(project.partOf(found).rel(found), 'scripts')) continue;
      if (once('scripts:' + found))
        add(
          'error',
          'scripts',
          found,
          `Imported by \`${file}\`, so the product runs it: it is not a tool. \`scripts/\` holds only tools a person or an agent runs by hand. Move it into the part's source, or into a part of its own when it is a server, a program or a library.`,
        );
    }
  }

  // Units (a template's one-folder-each rule, such as components).
  for (const part of project.parts)
    for (const [folder, unit] of Object.entries(part.rules.units)) {
      const base = part.at(folder) + '/';
      const units = new Set();
      for (const file of files) {
        if (
          !file.startsWith(base) ||
          leftovers.has(file) ||
          brought.has(file) ||
          project.partOf(file) !== part
        )
          continue;
        const rest = file.slice(base.length).split('/');
        if (rest.length > 1) {
          if (!LICENCE_DIR.test(rest[0])) units.add(rest[0]);
        } else if (rest[0] !== '.gitkeep' && !isPaper(rest[0]))
          add(
            'error',
            'unit',
            file,
            `A file without its own folder.${kebab(stemOf(rest[0])) ? ` It belongs in \`${base}${kebab(stemOf(rest[0]))}/\`.` : ''}`,
          );
      }
      for (const name of [...units].sort()) {
        const fill = (pattern) =>
          base + name + '/' + pattern.replace('{Pascal}', pascal(name)).replace('{kebab}', name);
        if (!pascal(name) || !has(fill(unit.main)))
          add(
            'error',
            'unit',
            base + name + '/',
            `A folder without its own file \`${path.posix.basename(fill(unit.main))}\`.`,
          );
        else if (unit.test && !has(fill(unit.test)))
          add(
            'warning',
            'unit',
            base + name + '/',
            `No test beside it: \`${path.posix.basename(fill(unit.test))}\`.`,
          );
      }
    }

  // The same content at two paths.
  const byHash = new Map();
  for (const file of files) {
    const full = path.join(root, file);
    if (fs.statSync(full).size < DUPLICATE_BYTES) continue;
    const hash = hashFile(full);
    byHash.set(hash, [...(byHash.get(hash) ?? []), file]);
  }
  const duplicates = [...byHash.values()].filter((group) => group.length > 1);
  for (const group of duplicates)
    add(
      'error',
      'duplicate',
      group.slice(1).join(', '),
      `The same content as \`${group[0]}\`. One file, one place: keep one and point the others' users at it.`,
    );

  if (isGitRoot(root)) {
    // The scratch folder is ignored by git, and nothing of it is tracked.
    let ignored = true;
    try {
      gitOut(root, ['check-ignore', '-q', `${SCRATCH}/probe`]);
    } catch {
      ignored = false;
    }
    if (!ignored)
      add(
        'error',
        'scratch',
        SCRATCH + '/',
        `git does not ignore the scratch folder. Add \`${SCRATCH}/\` to \`.gitignore\`.`,
      );
    const tracked = gitOut(root, ['ls-files', '--cached', '-z']).split('\0').filter(Boolean);
    if (tracked.some((file) => under(file, SCRATCH)))
      add(
        'error',
        'scratch',
        SCRATCH + '/',
        'Files of the scratch folder are tracked by git. Take them out of git (`git rm -r --cached`).',
      );
    // What an install or a build makes again is not in git.
    for (const file of tracked) {
      const parts = file.split('/');
      const index = parts.findIndex((p) => BUILT.has(p) || p.endsWith('.egg-info'));
      if (index >= 0 && once('built:' + parts.slice(0, index + 1).join('/')))
        add(
          'error',
          'built',
          parts.slice(0, index + 1).join('/') + '/',
          'A folder that an install or a build makes again is tracked by git. Add it to `.gitignore` and take it out of git (`git rm -r --cached`).',
        );
    }
  }

  // The documents an agent reads.
  if (!has('README.md')) add('warning', 'document', 'README.md', 'No README for people.');
  if (!has('CLAUDE.md') && !has('AGENTS.md'))
    add('warning', 'document', 'AGENTS.md', 'No working notes for agents (AGENTS.md, CLAUDE.md).');
  if (has('CLAUDE.md') && has('AGENTS.md')) {
    const claude = fs.readFileSync(path.join(root, 'CLAUDE.md'), 'utf8');
    if (!/^@AGENTS\.md\s*$/m.test(claude))
      add(
        'error',
        'document',
        'CLAUDE.md',
        'Two files of working notes that can drift apart. Keep the notes in `AGENTS.md` and let `CLAUDE.md` import them with a line `@AGENTS.md`.',
      );
  }
  for (const part of project.parts)
    for (const note of part.rules.notes) {
      const file = part.at(note.file);
      if (
        has(file) &&
        fs
          .readFileSync(path.join(root, file), 'utf8')
          .split(/\r?\n/)
          .some((line) => line.startsWith(note.match))
      )
        notes.push(`${note.say} (${file})`);
    }

  const order = { error: 0, warning: 1 };
  findings.sort(
    (a, b) =>
      order[a.level] - order[b.level] ||
      a.rule.localeCompare(b.rule) ||
      a.path.localeCompare(b.path),
  );
  return { ...project, findings, notes, duplicates, brought: [...brought].sort() };
}

/** The result as lines a person can read. */
export function report(result) {
  const errors = result.findings.filter((f) => f.level === 'error').length;
  const warnings = result.findings.length - errors;
  const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const lines = [
    `structure: ${count(errors, 'error')}, ${count(warnings, 'warning')}, ${count(result.files.length, 'file')} checked`,
    ...result.assumed.map((line) => `  ${line}`),
  ];
  for (const f of result.findings)
    lines.push(`${f.level.padEnd(7)} ${f.rule.padEnd(9)} ${f.path}\n        ${f.message}`);
  for (const note of result.notes) lines.push(`note    ${note}`);
  return lines.join('\n');
}

/**
 * Runs every part's own checks: the commands it states under `check`, in its folder, each to
 * the end so that one run shows everything. Returns whether one failed.
 */
function runPartChecks(result, print) {
  const failed = [];
  let ran = 0;
  const parts = result.parts.filter((part) => part.check?.length);
  for (const part of parts.sort((a, b) => a.root.localeCompare(b.root)))
    for (const command of part.check) {
      ran += 1;
      const run = spawnSync(command, {
        cwd: path.join(result.root, part.root),
        shell: true,
        encoding: 'utf8',
        maxBuffer: 256 * 1024 * 1024,
      });
      const ok = run.status === 0;
      if (!ok) failed.push(`part \`${part.root}\`: ${command}`);
      print(`\n${ok ? 'passed ' : 'FAILED '} part \`${part.root}\`: ${command}`);
      const said = `${run.stdout ?? ''}${run.stderr ?? ''}${run.error ? String(run.error) : ''}`;
      if (said.trim()) print(said.trimEnd());
    }
  print(
    `\nparts: ${ran} check${ran === 1 ? '' : 's'} run, ${failed.length} failed${failed.map((line) => `\n  ${line}`).join('')}`,
  );
  return failed.length > 0;
}

/** Runs the check as a command. Returns the exit code. */
export function runCheck(argv, print = console.log) {
  const json = argv.includes('--json');
  const all = argv.includes('--all');
  const unknown = argv.find((arg) => arg.startsWith('--') && arg !== '--json' && arg !== '--all');
  if (unknown) {
    console.error(`unknown argument: ${unknown}`);
    return 2;
  }
  if (json && all) {
    console.error("--all prints what each part's checks say, so it cannot be combined with --json");
    return 2;
  }
  const root = path.resolve(argv.find((arg) => !arg.startsWith('--')) ?? '.');
  if (!fs.statSync(root, { throwIfNoEntry: false })?.isDirectory()) {
    console.error(`not a folder: ${root}`);
    return 2;
  }
  const result = checkStructure(root);
  print(
    json
      ? JSON.stringify(
          {
            assumed: result.assumed,
            findings: result.findings,
            notes: result.notes,
            files: result.files.length,
          },
          null,
          2,
        )
      : report(result),
  );
  const wrong = result.findings.some((f) => f.level === 'error');
  return (all && runPartChecks(result, print)) || wrong ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href)
  process.exitCode = runCheck(process.argv.slice(2));
