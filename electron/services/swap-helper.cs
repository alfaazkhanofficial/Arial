using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using Microsoft.Win32;

[assembly: AssemblyTitle("ARIAL Update Swap Helper")]
[assembly: AssemblyProduct("ARIAL")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

namespace ARIAL.Update
{
    internal sealed class Plan
    {
        public string InstallDir;
        public string StagingDir;
        public string Executable;
        public string NewVersion;
        public string OldVersion;
        public string CacheDir;
        public int AppPid;
        public List<string> Preserved = new List<string>();
    }

    internal static class Native
    {
        public const int PROCESS_QUERY_LIMITED_INFORMATION = 4096;

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern IntPtr OpenProcess(int desiredAccess, bool inheritHandle, int processId);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, EntryPoint = "QueryFullProcessImageNameW", SetLastError = true)]
        public static extern bool QueryFullProcessImageName(IntPtr process, int flags, StringBuilder exeName, ref int size);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool CloseHandle(IntPtr handle);
    }

    internal static class Program
    {
        private const string RunOnceKeyPath = "Software\\Microsoft\\Windows\\CurrentVersion\\RunOnce";
        private const string RunOnceName = "ARIALUpdateSwapRepair";
        private const string UninstallKeyPath = "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall";
        private const string ReadyMarker = ".stonic-staged.json";
        private const string MutexName = "Local\\ARIALUpdateSwapHelper";
        private const int AppExitTimeoutSeconds = 90;

        private static string logPath;
        private static readonly UTF8Encoding Utf8NoBom = new UTF8Encoding(encoderShouldEmitUTF8Identifier: false);

        private static void Log(string message)
        {
            Log("INFO", message);
        }

        private static void Log(string level, string message)
        {
            if (logPath == null) return;
            string text = string.Format(CultureInfo.InvariantCulture, "{0:yyyy-MM-dd HH:mm:ss.fff} [{1}] {2}", DateTime.Now, level, message);
            try
            {
                File.AppendAllText(logPath, text + Environment.NewLine, Utf8NoBom);
            }
            catch
            {
            }
        }

        private static string F(string format, params object[] args)
        {
            return string.Format(CultureInfo.InvariantCulture, format, args);
        }

        private static int Main(string[] args)
        {
            try
            {
                Directory.SetCurrentDirectory(Path.GetTempPath());
            }
            catch
            {
            }

            string planArg = null;
            bool repair = false;
            bool noRelaunch = false;
            for (int i = 0; i < args.Length; i++)
            {
                string a = args[i];
                if (string.Equals(a, "--plan", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                {
                    planArg = args[++i];
                }
                else if (string.Equals(a, "--repair", StringComparison.OrdinalIgnoreCase))
                {
                    repair = true;
                }
                else if (string.Equals(a, "--no-relaunch", StringComparison.OrdinalIgnoreCase))
                {
                    noRelaunch = true;
                }
            }

            if (string.IsNullOrEmpty(planArg) || !File.Exists(planArg))
            {
                return 2;
            }

            logPath = Path.Combine(Path.GetDirectoryName(Path.GetFullPath(planArg)), "swap.log");
            bool owned = false;
            Mutex mutex = null;
            try
            {
                mutex = new Mutex(false, MutexName);
                try
                {
                    owned = mutex.WaitOne(0);
                }
                catch (AbandonedMutexException)
                {
                    owned = true;
                }
                if (!owned)
                {
                    Log("WARN", "Another swap helper is already running; leaving it to finish.");
                    return 8;
                }
                return Run(planArg, repair, noRelaunch);
            }
            catch (Exception ex)
            {
                Log("ERROR", "Unhandled failure: " + ex.Message);
                Log("ERROR", ex.ToString());
                return 99;
            }
            finally
            {
                if (mutex != null)
                {
                    if (owned)
                    {
                        try { mutex.ReleaseMutex(); } catch { }
                    }
                    mutex.Close();
                }
            }
        }

        private static int Run(string planPath, bool repair, bool noRelaunch)
        {
            Plan plan = ReadPlan(planPath);
            if (string.IsNullOrEmpty(plan.CacheDir))
            {
                plan.CacheDir = Path.GetDirectoryName(Path.GetFullPath(planPath));
            }
            if (!Directory.Exists(plan.CacheDir))
            {
                Directory.CreateDirectory(plan.CacheDir);
            }
            logPath = Path.Combine(plan.CacheDir, "swap.log");
            string parent = Path.GetDirectoryName(plan.InstallDir);
            string baseName = Path.GetFileName(plan.InstallDir);
            Log("----------------------------------------------");
            Log(F("Swap helper started (mode={0}, helper={1}).", repair ? "repair" : "normal", HelperVersion()));
            Log("  install : " + plan.InstallDir);
            Log("  staging : " + plan.StagingDir);
            Log(F("  version : {0} -> {1}", plan.OldVersion, plan.NewVersion));
            Log("  cwd     : " + SafeCurrentDirectory());
            if (repair)
            {
                return Repair(plan, parent, baseName);
            }
            return Swap(plan, planPath, parent, baseName, noRelaunch);
        }

        private static int Swap(Plan plan, string planPath, string parent, string baseName, bool noRelaunch)
        {
            if (!StagedTreeIsReady(plan.StagingDir, plan.Executable, plan.NewVersion))
            {
                Log("ERROR", "Refusing to swap: the staged tree did not pass its checks. Nothing was touched.");
                return 3;
            }
            if (!File.Exists(Path.Combine(plan.InstallDir, plan.Executable)))
            {
                Log("ERROR", "Refusing to swap: the current installation does not contain expected executable.");
                return 4;
            }
            WaitForAppExit(plan.AppPid, plan.InstallDir, AppExitTimeoutSeconds);
            RemoveOldDirectories(parent, baseName);
            string backupDir = Path.Combine(parent, baseName + ".old-" + DateTime.Now.ToString("yyyyMMddHHmmss", CultureInfo.InvariantCulture));
            SetRepairGuard(planPath);
            if (!RenameWithRetry(plan.InstallDir, backupDir))
            {
                Log("ERROR", "Could not move the current installation aside; nothing was changed.");
                ClearRepairGuard();
                StartApp(plan.InstallDir, plan.Executable);
                return 5;
            }
            Log("Moved the current installation to " + Path.GetFileName(backupDir));
            if (!RenameWithRetry(plan.StagingDir, plan.InstallDir))
            {
                Log("ERROR", "Could not move the staged version into place -- rolling back.");
                if (RenameWithRetry(backupDir, plan.InstallDir))
                {
                    Log("WARN", "Rollback succeeded; the previous version is installed and unchanged.");
                    ClearRepairGuard();
                    StartApp(plan.InstallDir, plan.Executable);
                    return 7;
                }
                Log("ERROR", "Rollback FAILED. The repair guard will finish this at the next logon.");
                return 6;
            }
            Log(F("Swap complete: {0} is now installed.", plan.NewVersion));
            ClearRepairGuard();
            CopyPreservedFiles(backupDir, plan.InstallDir, plan.Preserved);
            UpdateUninstallEntry(plan.InstallDir, plan.OldVersion, plan.NewVersion);
            if (noRelaunch)
            {
                Log("Not relaunching: the swap ran because the app was closed.");
            }
            else
            {
                StartApp(plan.InstallDir, plan.Executable);
            }
            RemoveOldDirectories(parent, baseName);
            Log("Swap helper finished.");
            return 0;
        }

        private static int Repair(Plan plan, string parent, string baseName)
        {
            if (File.Exists(Path.Combine(plan.InstallDir, plan.Executable)))
            {
                Log("Installation is intact; nothing to repair.");
                RemoveOldDirectories(parent, baseName);
                ClearRepairGuard();
                return 0;
            }
            Log("WARN", "Installation directory is not usable -- repairing.");
            if (StagedTreeIsReady(plan.StagingDir, plan.Executable, plan.NewVersion))
            {
                if (Directory.Exists(plan.InstallDir))
                {
                    string backup = Path.Combine(parent, baseName + ".old-" + DateTime.Now.ToString("yyyyMMddHHmmss", CultureInfo.InvariantCulture));
                    RenameWithRetry(plan.InstallDir, backup);
                }
                if (RenameWithRetry(plan.StagingDir, plan.InstallDir))
                {
                    Log("Repair completed the interrupted swap.");
                    List<string> olds = OldDirectories(parent, baseName);
                    if (olds.Count > 0)
                    {
                        CopyPreservedFiles(olds[0], plan.InstallDir, plan.Preserved);
                    }
                    UpdateUninstallEntry(plan.InstallDir, plan.OldVersion, plan.NewVersion);
                    ClearRepairGuard();
                    RemoveOldDirectories(parent, baseName);
                    return 0;
                }
            }
            foreach (string oldDir in OldDirectories(parent, baseName))
            {
                if (File.Exists(Path.Combine(oldDir, plan.Executable)))
                {
                    if (Directory.Exists(plan.InstallDir))
                    {
                        DeleteTree(plan.InstallDir);
                    }
                    if (RenameWithRetry(oldDir, plan.InstallDir))
                    {
                        Log("WARN", "Repair restored the previous version from " + Path.GetFileName(oldDir));
                        ClearRepairGuard();
                        return 0;
                    }
                }
            }
            Log("ERROR", "Repair found nothing usable to restore.");
            ClearRepairGuard();
            return 1;
        }

        private static Plan ReadPlan(string planPath)
        {
            string input = File.ReadAllText(planPath, Encoding.UTF8);
            JavaScriptSerializer serializer = new JavaScriptSerializer();
            serializer.MaxJsonLength = 16777216;
            Dictionary<string, object> dict = serializer.Deserialize<Dictionary<string, object>>(input);
            if (dict == null) throw new InvalidDataException("the swap plan is not a JSON object");
            Plan plan = new Plan();
            plan.InstallDir = Str(dict, "installDir");
            plan.StagingDir = Str(dict, "stagingDir");
            plan.Executable = Str(dict, "executable");
            plan.NewVersion = Str(dict, "version");
            plan.OldVersion = Str(dict, "fromVersion");
            plan.CacheDir = Str(dict, "cacheDir");
            object pidVal;
            if (dict.TryGetValue("pid", out pidVal) && pidVal != null)
            {
                try { plan.AppPid = Convert.ToInt32(pidVal, CultureInfo.InvariantCulture); }
                catch { plan.AppPid = 0; }
            }
            object preservedVal;
            if (dict.TryGetValue("preserved", out preservedVal) && preservedVal is IEnumerable && !(preservedVal is string))
            {
                foreach (object item in (IEnumerable)preservedVal)
                {
                    if (item != null) plan.Preserved.Add(item.ToString());
                }
            }
            if (string.IsNullOrEmpty(plan.InstallDir) || string.IsNullOrEmpty(plan.StagingDir) || string.IsNullOrEmpty(plan.Executable))
            {
                throw new InvalidDataException("the swap plan is missing installDir, stagingDir or executable");
            }
            plan.InstallDir = Path.GetFullPath(plan.InstallDir).TrimEnd('\\');
            plan.StagingDir = Path.GetFullPath(plan.StagingDir).TrimEnd('\\');
            if (plan.Executable.IndexOfAny(new char[3] { '\\', '/', ':' }) >= 0)
            {
                throw new InvalidDataException("the swap plan's executable must be a bare file name");
            }
            return plan;
        }

        private static string Str(Dictionary<string, object> raw, string key)
        {
            object value;
            return (raw.TryGetValue(key, out value) && value != null) ? value.ToString() : "";
        }

        private static void SetRepairGuard(string planPath)
        {
            try
            {
                using (RegistryKey key = Registry.CurrentUser.CreateSubKey(RunOnceKeyPath))
                {
                    string cmd = F("\"{0}\" --plan \"{1}\" --repair", HelperPath(), planPath);
                    key.SetValue(RunOnceName, cmd, RegistryValueKind.String);
                }
                Log("Repair guard armed (RunOnce).");
            }
            catch (Exception ex)
            {
                Log("WARN", "Could not arm the repair guard: " + ex.Message);
            }
        }

        private static void ClearRepairGuard()
        {
            try
            {
                using (RegistryKey key = Registry.CurrentUser.OpenSubKey(RunOnceKeyPath, true))
                {
                    if (key != null) key.DeleteValue(RunOnceName, false);
                }
                Log("Repair guard cleared.");
            }
            catch (Exception ex)
            {
                Log("WARN", "Could not clear the repair guard: " + ex.Message);
            }
        }

        private static string SafeCurrentDirectory()
        {
            try { return Directory.GetCurrentDirectory(); }
            catch { return "?"; }
        }

        private static string HelperPath()
        {
            return Assembly.GetExecutingAssembly().Location;
        }

        private static string HelperVersion()
        {
            try { return FileVersionInfo.GetVersionInfo(HelperPath()).FileVersion; }
            catch { return "?"; }
        }

        private static void WaitForAppExit(int appPid, string installDir, int timeoutSeconds)
        {
            if (appPid > 0)
            {
                try
                {
                    using (Process process = Process.GetProcessById(appPid))
                    {
                        Log(F("Waiting for ARIAL (pid {0}) to exit...", appPid));
                        process.WaitForExit(timeoutSeconds * 1000);
                    }
                }
                catch (ArgumentException) { }
                catch (Exception ex)
                {
                    Log("WARN", F("Could not wait on pid {0}: {1}", appPid, ex.Message));
                }
            }
            string prefix = installDir.TrimEnd('\\') + "\\";
            DateTime deadline = DateTime.UtcNow.AddSeconds(timeoutSeconds);
            List<int> pids;
            while (true)
            {
                pids = ProcessesRunningUnder(prefix);
                if (pids.Count == 0) return;
                if (DateTime.UtcNow > deadline) break;
                Thread.Sleep(400);
            }
            Log("WARN", F("{0} process(es) still running from the installation; stopping them.", pids.Count));
            foreach (int pid in pids)
            {
                try
                {
                    using (Process proc = Process.GetProcessById(pid))
                    {
                        string pname = proc.ProcessName;
                        proc.Kill();
                        Log(F("  stopped pid {0} ({1})", pid, pname));
                    }
                }
                catch { }
            }
            Thread.Sleep(1500);
        }

        private static List<int> ProcessesRunningUnder(string prefix)
        {
            var list = new List<int>();
            int selfPid = Process.GetCurrentProcess().Id;
            Process[] processes;
            try
            {
                processes = Process.GetProcesses();
            }
            catch (Exception ex)
            {
                Log("WARN", "Process scan failed: " + ex.Message);
                return list;
            }
            foreach (Process p in processes)
            {
                try
                {
                    if (p.Id != selfPid)
                    {
                        string img = ImagePath(p.Id);
                        if (img != null && img.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
                        {
                            list.Add(p.Id);
                        }
                    }
                }
                catch { }
                finally { p.Dispose(); }
            }
            return list;
        }

        private static string ImagePath(int pid)
        {
            IntPtr h = Native.OpenProcess(Native.PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
            if (h == IntPtr.Zero) return null;
            try
            {
                var sb = new StringBuilder(1024);
                int size = sb.Capacity;
                return Native.QueryFullProcessImageName(h, 0, sb, ref size) ? sb.ToString() : null;
            }
            finally
            {
                Native.CloseHandle(h);
            }
        }

        private static bool RenameWithRetry(string from, string to)
        {
            for (int i = 1; i <= 40; i++)
            {
                try
                {
                    Directory.Move(from, to);
                    return true;
                }
                catch (Exception ex)
                {
                    if (i == 40)
                    {
                        int errCode = Marshal.GetHRForException(ex) & 0xFFFF;
                        Log("ERROR", F("Rename failed after {0} attempts: {1} -> {2}: {3} (win32 error {4})", 40, from, to, ex.Message, errCode));
                        if (errCode == 32 || errCode == 5)
                        {
                            List<int> pids = ProcessesRunningUnder(from.TrimEnd('\\') + "\\");
                            Log("ERROR", F("  processes running from it now: {0}; this helper's cwd: {1}", pids.Count, SafeCurrentDirectory()));
                            Log("ERROR", "  if none: an Explorer window, a terminal, or a scanner is holding it.");
                        }
                        return false;
                    }
                    Thread.Sleep(400);
                }
            }
            return false;
        }

        private static bool StagedTreeIsReady(string stagingDir, string executable, string expectedVersion)
        {
            if (!Directory.Exists(stagingDir))
            {
                Log("ERROR", "Staged tree is missing.");
                return false;
            }
            string markerPath = Path.Combine(stagingDir, ReadyMarker);
            if (!File.Exists(markerPath))
            {
                Log("ERROR", "Staged tree has no ready marker -- it was never finished.");
                return false;
            }
            try
            {
                var dict = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(File.ReadAllText(markerPath, Encoding.UTF8));
                string foundVersion = dict == null ? "" : Str(dict, "version");
                if (!string.IsNullOrEmpty(expectedVersion) && !string.Equals(foundVersion, expectedVersion, StringComparison.Ordinal))
                {
                    Log("ERROR", F("Staged tree is armed for {0}, but the plan is for {1}.", foundVersion, expectedVersion));
                    return false;
                }
            }
            catch (Exception ex)
            {
                Log("ERROR", "Staged tree's ready marker is unreadable: " + ex.Message);
                return false;
            }
            string exePath = Path.Combine(stagingDir, executable);
            if (!File.Exists(exePath))
            {
                Log("ERROR", "Staged tree has no executable at " + exePath);
                return false;
            }
            return true;
        }

        private static void CopyPreservedFiles(string fromDir, string toDir, List<string> names)
        {
            if (names == null) return;
            foreach (string name in names)
            {
                try
                {
                    if (name.IndexOfAny(new char[3] { '\\', '/', ':' }) < 0)
                    {
                        string src = Path.Combine(fromDir, name);
                        string dst = Path.Combine(toDir, name);
                        if (File.Exists(src) && !File.Exists(dst))
                        {
                            File.Copy(src, dst, false);
                            Log("Carried across: " + name);
                        }
                    }
                }
                catch (Exception ex)
                {
                    Log("WARN", F("Could not carry across {0}: {1}", name, ex.Message));
                }
            }
        }

        private static List<string> OldDirectories(string parent, string baseName)
        {
            var list = new List<string>();
            try { list.AddRange(Directory.GetDirectories(parent, baseName + ".old-*")); }
            catch (Exception ex) { Log("WARN", "Old-directory listing failed: " + ex.Message); }
            list.Sort(StringComparer.OrdinalIgnoreCase);
            list.Reverse();
            return list;
        }

        private static void RemoveOldDirectories(string parent, string baseName)
        {
            foreach (string dir in OldDirectories(parent, baseName))
            {
                try
                {
                    DeleteTree(dir);
                    Log("Removed " + Path.GetFileName(dir));
                }
                catch (Exception ex)
                {
                    Log("WARN", F("Left {0} for the app to clean up later: {1}", Path.GetFileName(dir), ex.Message));
                }
            }
        }

        private static void DeleteTree(string dir)
        {
            int attempt = 1;
            while (true)
            {
                try
                {
                    ClearReadOnly(dir);
                    Directory.Delete(dir, recursive: true);
                    break;
                }
                catch
                {
                    if (attempt >= 3) throw;
                    Thread.Sleep(700);
                }
                attempt++;
            }
        }

        private static void ClearReadOnly(string dir)
        {
            try
            {
                foreach (string file in Directory.GetFiles(dir, "*", SearchOption.AllDirectories))
                {
                    try
                    {
                        FileAttributes attrs = File.GetAttributes(file);
                        if ((attrs & FileAttributes.ReadOnly) != 0)
                        {
                            File.SetAttributes(file, attrs & ~FileAttributes.ReadOnly);
                        }
                    }
                    catch { }
                }
            }
            catch { }
        }

        private static void UpdateUninstallEntry(string installDir, string oldVersion, string newVersion)
        {
            try
            {
                using (RegistryKey uninstallRoot = Registry.CurrentUser.OpenSubKey(UninstallKeyPath, false))
                {
                    if (uninstallRoot == null) return;
                    string normInstall = installDir.TrimEnd('\\');
                    foreach (string sub in uninstallRoot.GetSubKeyNames())
                    {
                        using (RegistryKey entry = uninstallRoot.OpenSubKey(sub, true))
                        {
                            if (entry == null) continue;
                            string uninstallStr = entry.GetValue("UninstallString") as string;
                            if (string.IsNullOrEmpty(uninstallStr) || uninstallStr.IndexOf(normInstall, StringComparison.OrdinalIgnoreCase) < 0) continue;
                            entry.SetValue("DisplayVersion", newVersion, RegistryValueKind.String);
                            string displayName = entry.GetValue("DisplayName") as string;
                            if (!string.IsNullOrEmpty(displayName) && !string.IsNullOrEmpty(oldVersion) && displayName.EndsWith(oldVersion, StringComparison.OrdinalIgnoreCase))
                            {
                                string nextName = displayName.Substring(0, displayName.Length - oldVersion.Length) + newVersion;
                                entry.SetValue("DisplayName", nextName, RegistryValueKind.String);
                                Log(F("Apps & features entry updated to \"{0}\".", nextName));
                            }
                            else
                            {
                                Log(F("Apps & features version updated to {0}.", newVersion));
                            }
                            return;
                        }
                    }
                }
                Log("WARN", "No Apps & features entry pointed at this installation; nothing to update.");
            }
            catch (Exception ex)
            {
                Log("WARN", "Could not update the Apps & features entry: " + ex.Message);
            }
        }

        private static bool StartApp(string installDir, string executable)
        {
            try
            {
                string fullExe = Path.Combine(installDir, executable);
                if (!File.Exists(fullExe))
                {
                    Log("ERROR", "Cannot relaunch -- not found: " + fullExe);
                    return false;
                }
                var psi = new ProcessStartInfo(fullExe)
                {
                    UseShellExecute = true,
                    WorkingDirectory = installDir,
                };
                using (Process proc = Process.Start(psi))
                {
                    Log(F("Relaunched {0} (pid {1})", fullExe, proc != null ? proc.Id : 0));
                }
                return true;
            }
            catch (Exception ex)
            {
                Log("ERROR", "Relaunch failed: " + ex.Message);
                return false;
            }
        }
    }
}
