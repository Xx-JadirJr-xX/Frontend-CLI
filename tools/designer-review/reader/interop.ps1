# Writes the types of the accessibility of Windows, read from Windows itself, for the compiler to use.
param([string]$Out)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Reflection;
using System.Reflection.Emit;
using System.Runtime.InteropServices;
public class Importer : ITypeLibImporterNotifySink {
  [DllImport("oleaut32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
  static extern void LoadTypeLibEx(string file, int kind, [MarshalAs(UnmanagedType.Interface)] out object library);
  public void ReportEvent(ImporterEventKind kind, int code, string message) { }
  public Assembly ResolveRef(object library) { return null; }
  public static void Write(string file) {
    object library;
    LoadTypeLibEx("UIAutomationCore.dll", 2, out library);
    var made = new TypeLibConverter().ConvertTypeLibToAssembly(library, file, TypeLibImporterFlags.None, new Importer(), null, null, "UIA", null);
    made.Save(System.IO.Path.GetFileName(file));
  }
}
'@
Set-Location (Split-Path $Out)
[Environment]::CurrentDirectory = Split-Path $Out
[Importer]::Write((Split-Path $Out -Leaf))
