/**
 * Runs the command inside a Windows job. `taskkill /T` follows parents to children and loses a process
 * whose parent has already left, such as a server that a test started. A job holds everything that was
 * born in it, and this one ends its members when its only handle closes: with this PowerShell, however
 * it ends. Node also puts its own children in a job, so the same happens if this program crashes.
 *
 * Where PowerShell may not define types, the command runs all the same, and stopping it is left to `taskkill`.
 */
const SCRIPT = `
$ProgressPreference = 'SilentlyContinue'
$command = $env:DEV_WORKSTATION_COMMAND
Remove-Item Env:DEV_WORKSTATION_COMMAND
try { [Console]::OutputEncoding = New-Object Text.UTF8Encoding $false } catch {}
try {
  Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class Job {
  [StructLayout(LayoutKind.Sequential)] struct Limits {
    public long ProcessTime, JobTime; public uint Flags; public UIntPtr MinimumSet, MaximumSet; public uint Processes; public UIntPtr Affinity; public uint Priority, Scheduling;
    public ulong Io1, Io2, Io3, Io4, Io5, Io6; public UIntPtr ProcessMemory, JobMemory, PeakProcess, PeakJob;
  }
  [DllImport("kernel32", SetLastError = true)] static extern IntPtr CreateJobObject(IntPtr attributes, string name);
  [DllImport("kernel32", SetLastError = true)] static extern bool SetInformationJobObject(IntPtr job, int kind, ref Limits limits, int size);
  [DllImport("kernel32", SetLastError = true)] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
  [DllImport("kernel32")] static extern IntPtr GetCurrentProcess();
  public static void Enter() {
    IntPtr job = CreateJobObject(IntPtr.Zero, null);
    Limits limits = new Limits();
    limits.Flags = 0x2000;
    if (SetInformationJobObject(job, 9, ref limits, Marshal.SizeOf(limits))) AssignProcessToJobObject(job, GetCurrentProcess());
  }
}
'@
  [Job]::Enter()
} catch {}
$start = New-Object Diagnostics.ProcessStartInfo $env:ComSpec, ('/d /s /c "' + $command + '"')
$start.UseShellExecute = $false
$process = [Diagnostics.Process]::Start($start)
$process.WaitForExit()
exit $process.ExitCode
`;

export const COMMAND_VARIABLE = 'DEV_WORKSTATION_COMMAND';

export const WRAPPER_ARGS = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-OutputFormat', 'Text', '-EncodedCommand', Buffer.from(SCRIPT, 'utf16le').toString('base64')];
