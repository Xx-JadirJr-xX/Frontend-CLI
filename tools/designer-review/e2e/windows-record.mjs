// What the user does in a program becomes steps. It needs the real mouse and keyboard, so it only runs where nobody is using them: on GitHub, or with MOUSE=1.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyOf, open } from './helpers.mjs';
import { endLoja, makeLoja, openLoja } from './loja.mjs';

if (!process.env.CI && !process.env.MOUSE) {
  console.log('pulado: usa o mouse de verdade');
  process.exit();
}
const exe = makeLoja('LojaGravada');
const loja = openLoja(exe, 'wpf');
const { page, errors, close, call, choosing, failed } = await open();
/** Clicks inside of the window, and types. Does nothing unless the sample program is what is there. */
const use = (x, y, keys = '') =>
  execFileSync('powershell', ['-NoProfile', '-Command', `
    $ErrorActionPreference = 'Stop'
    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -Namespace Win -Name Api -MemberDefinition @'
      [StructLayout(LayoutKind.Sequential)] public struct P { public int X, Y; }
      [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
      [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr h, ref P p);
      [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(P p);
      [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint id);
      [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
      [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
      [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
      [DllImport("user32.dll")] public static extern void mouse_event(uint f, int x, int y, uint d, IntPtr e);
'@
    [void][Win.Api]::SetProcessDPIAware()
    $window = (Get-Process -Id ${loja.pid}).MainWindowHandle
    [void][Win.Api]::SetForegroundWindow($window)
    $at = New-Object Win.Api+P
    $at.X = ${x}; $at.Y = ${y}
    [void][Win.Api]::ClientToScreen($window, [ref]$at)
    [uint32]$owner = 0
    [void][Win.Api]::GetWindowThreadProcessId([Win.Api]::WindowFromPoint($at), [ref]$owner)
    if ($owner -ne ${loja.pid}) { throw "Outra janela está na frente: $owner" }
    [void][Win.Api]::SetCursorPos($at.X, $at.Y)
    Start-Sleep -Milliseconds 100
    [Win.Api]::mouse_event(2, 0, 0, 0, [IntPtr]::Zero); Start-Sleep -Milliseconds 50; [Win.Api]::mouse_event(4, 0, 0, 0, [IntPtr]::Zero)
    Start-Sleep -Milliseconds 400
    if ('${keys}') {
      [void][Win.Api]::GetWindowThreadProcessId([Win.Api]::GetForegroundWindow(), [ref]$owner)
      if ($owner -ne ${loja.pid}) { throw 'O teclado iria para outra janela.' }
      [System.Windows.Forms.SendKeys]::SendWait('${keys}')
      Start-Sleep -Milliseconds 400
    }`], { encoding: 'utf8' });
try {
  await choosing(copyOf('windows/prototype'));
  const { id: choice } = await call('chooseReference', 'folder');
  let window;
  for (let left = 60; left > 0 && !window; left -= 1) window = (await call('listWindows')).find(({ program }) => program === 'LojaGravada.exe') ?? (await new Promise((done) => setTimeout(done, 250)));
  await call('createProject', { name: 'Loja', reference: { choice }, target: { choice: window.id } });
  await page.reload();
  await page.getByRole('button', { name: /^Loja/ }).click();
  await page.getByRole('tab', { name: 'Passos' }).click();
  await page.getByRole('button', { name: 'Gravar navegando' }).click();
  await page.getByRole('heading', { name: 'Gravando' }).waitFor();
  use(200, 144, 'x');
  use(600, 28);
  await page.locator('.steps li').nth(1).waitFor();
  await page.getByRole('button', { name: 'Concluir' }).click();
  await page.getByRole('heading', { name: 'Gravando' }).waitFor({ state: 'detached' });
  const steps = await page.locator('.steps li > span:first-child').allInnerTexts();
  assert.match(steps[0], /^Digitar “.*x.*” em “/);
  assert.equal(steps.at(-1), 'Clicar em “Novo pedido”');
  assert.equal(steps.length, 2, steps.join('\n'));
  assert.deepEqual(errors, []);
  console.log('ok o que foi digitado e clicado no programa virou passos');
} catch (error) {
  await failed(error, 'windows-record');
} finally {
  endLoja(exe);
  await close();
}
