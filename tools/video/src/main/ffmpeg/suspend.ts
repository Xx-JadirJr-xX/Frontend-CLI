import { createRequire } from 'node:module';

/** The part of koffi that is used here. It is loaded as it is, with no JavaScript of its own around it. */
interface Koffi {
  load(library: string): { func(convention: string, name: string, result: string, args: string[]): (...args: unknown[]) => unknown };
}

const PROCESS_SUSPEND_RESUME = 0x0800;

function connect(): (pid: number, suspended: boolean) => boolean {
  const koffi = createRequire(__filename)('@koromix/koffi-win32-x64') as Koffi;
  const kernel = koffi.load('kernel32.dll');
  const nt = koffi.load('ntdll.dll');
  const open = kernel.func('__stdcall', 'OpenProcess', 'void *', ['uint32', 'bool', 'uint32']);
  const close = kernel.func('__stdcall', 'CloseHandle', 'bool', ['void *']);
  const suspend = nt.func('__stdcall', 'NtSuspendProcess', 'int32', ['void *']);
  const resume = nt.func('__stdcall', 'NtResumeProcess', 'int32', ['void *']);
  return (pid, suspended) => {
    const handle = open(PROCESS_SUSPEND_RESUME, false, pid);
    if (!handle) return false;
    try {
      return (suspended ? suspend : resume)(handle) === 0;
    } finally {
      close(handle);
    }
  };
}

let connected: ReturnType<typeof connect> | null | undefined;

/** Stops a process where it is, or lets it go on. Windows has no signal for it. false when it did not work. */
export function setSuspended(pid: number, suspended: boolean): boolean {
  if (process.platform !== 'win32') {
    try {
      return process.kill(pid, suspended ? 'SIGSTOP' : 'SIGCONT');
    } catch {
      return false;
    }
  }
  try {
    connected ??= connect();
    return connected(pid, suspended);
  } catch (error) {
    // Without it, a pause still holds back what has not started.
    console.error('Suspending processes is not available.', error);
    connected = () => false;
    return false;
  }
}
