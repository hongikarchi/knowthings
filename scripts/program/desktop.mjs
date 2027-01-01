// The desktop of Windows for a check: one PowerShell that stays open, since it takes seconds to start with desktop.cs.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';

const LOOP = `
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
function Read-All { Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $PID } }
function Find-Own($texts) { Read-All | Where-Object { $one = $_; $texts | Where-Object { "$($one.ExecutablePath) $($one.CommandLine)".Contains($_) } } | Where-Object Name -ne 'node.exe' }
while ($null -ne ($line = [Console]::In.ReadLine())) {
  try {
    $result = @{ ok = @(& ([ScriptBlock]::Create([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($line))))) }
  } catch { $result = @{ error = "$_" } }
  [Console]::Out.WriteLine([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes((ConvertTo-Json -Compress -Depth 6 $result))))
}`;

const quote = value => typeof value === 'number' ? value : `'${String(value).replaceAll("'", "''")}'`;

export async function desktop() {
  const shell = spawn('powershell', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', LOOP],
    { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true });
  const lines = createInterface({ input: shell.stdout })[Symbol.asyncIterator]();
  let last = Promise.resolve();
  /** One after another. Gives a list of what the script gives. */
  const run = script => last = last.catch(() => {}).then(async () => {
    shell.stdin.write(Buffer.from(script).toString('base64') + '\n');
    const { ok, error } = JSON.parse(Buffer.from((await lines.next()).value, 'base64'));
    if (error) throw Error(`${error}\n${script}`);
    return ok;
  });
  const call = (name, ...given) => run(`[Desktop]::${name}(${given.map(quote).join()})`);
  await run(`Add-Type -TypeDefinition (Get-Content -Raw -Encoding UTF8 ${quote(join(import.meta.dirname, 'desktop.cs'))}) ` +
    '-ReferencedAssemblies Accessibility, System.Windows.Forms, System.Drawing');
  const RUN = "'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run'";
  return {
    run,
    build: (source, to) => run(`Add-Type -TypeDefinition ${quote(source)} -OutputType ConsoleApplication -OutputAssembly ${quote(to)}`),
    look: async (pid, title) => (await call('Look', pid, title))[0],
    send: (pid, title, message, wide) => call('Send', pid, title, message, wide),
    move: (pid, title, rect) => call('Move', pid, title, ...rect),
    shutDown: async (pid, title) => (await call('ShutDown', pid, title))[0],
    icons: pid => call('Icons', pid),
    click: pid => call('Click', pid),
    menu: (pid, press = '') => call('OpenMenu', pid, press),
    picture(pid, title, file) {
      mkdirSync(dirname(file), { recursive: true });
      return call('Picture', pid, title, file);
    },
    /** What starts with Windows and names this program. */
    startup: exe => run(`(Get-ItemProperty ${RUN}).PSObject.Properties | Where-Object { "$($_.Value)".Contains(${quote(exe)}) } | ForEach-Object { $_.Value }`),
    running: (...texts) => run(`Find-Own @(${texts.map(quote)}) | ForEach-Object { $_.Name }`),
    runs: async pid => (await run(`Get-Process -Id ${pid} -ErrorAction SilentlyContinue | ForEach-Object { $_.Name }`)).length > 0,
    /** For an administrator, as in Windows Sandbox, WebView2 takes its arguments from here and not from the environment. */
    browserArguments: given => run(`
      $key = 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Edge\\WebView2\\AdditionalBrowserArguments'
      if (([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole('Administrators')) {
        if (${quote(given)}) { [void](New-Item -Force $key); Set-ItemProperty $key KnowThings.exe ${quote(given)} } else { Remove-Item $key }
      }`),
    kill: pid => run(`Stop-Process -Force -Id ${pid}`),
    killServer: pid => run(`Get-CimInstance Win32_Process -Filter "ParentProcessId=${pid} AND Name='server.exe'" | ForEach-Object { Stop-Process -Force -Id $_.ProcessId }`),
    /** Ends what a case left, and takes its entries out of what starts with Windows. */
    clear: app => run(`
      Find-Own @(${quote(app)}) | ForEach-Object { Stop-Process -Force -Id $_.ProcessId -ErrorAction SilentlyContinue }
      (Get-ItemProperty ${RUN}).PSObject.Properties | Where-Object { "$($_.Value)".Contains(${quote(app)}) } | ForEach-Object { Remove-ItemProperty ${RUN} $_.Name }`),
    end: () => new Promise(done => { shell.on('exit', done); shell.stdin.end(); }),
  };
}
