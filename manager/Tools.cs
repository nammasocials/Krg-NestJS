using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net.Sockets;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

namespace NSInvoiceManager
{
    class ExecResult { public int Code; public string Output; }

    static class Tools
    {
        public static string FindNode()
        {
            string saved = Cfg.Get("NodePath", "");
            if (saved.Length > 0 && File.Exists(saved)) return saved;
            foreach (string dir in (Environment.GetEnvironmentVariable("PATH") ?? "").Split(';'))
            {
                try
                {
                    string p = Path.Combine(dir.Trim().Trim('"'), "node.exe");
                    if (File.Exists(p)) return p;
                }
                catch (ArgumentException) { }
            }
            foreach (string root in new string[] { Environment.GetEnvironmentVariable("ProgramFiles"), Environment.GetEnvironmentVariable("ProgramFiles(x86)") })
            {
                if (string.IsNullOrEmpty(root)) continue;
                string p = Path.Combine(Path.Combine(root, "nodejs"), "node.exe");
                if (File.Exists(p)) return p;
            }
            return null;
        }

        public static string FindMongod()
        {
            string saved = Cfg.Get("MongodPath", "");
            if (saved.Length > 0 && File.Exists(saved)) return saved;
            // The setup wizard extracts a chosen MongoDB ZIP into <install folder>\mongodb.
            string extracted = MongodIn(Path.Combine(Cfg.AppDir, "mongodb"));
            if (extracted != null) return extracted;
            string root = Path.Combine(Environment.GetEnvironmentVariable("ProgramFiles") ?? "C:\\Program Files", "MongoDB\\Server");
            if (!Directory.Exists(root)) return null;
            List<string> found = new List<string>();
            foreach (string d in Directory.GetDirectories(root))
            {
                string p = Path.Combine(Path.Combine(d, "bin"), "mongod.exe");
                if (File.Exists(p)) found.Add(p);
            }
            found.Sort(StringComparer.OrdinalIgnoreCase);
            return found.Count > 0 ? found[found.Count - 1] : null;
        }

        public static string NodeVersion(string node)
        {
            try { return Exec(node, "-v", Cfg.AppDir, null, null).Output.Trim(); }
            catch (Exception) { return ""; }
        }

        // Accepts mongod.exe itself or a folder (for example an extracted ZIP) and finds mongod.exe inside it.
        public static string MongodIn(string path)
        {
            try
            {
                if (File.Exists(path)) return Path.GetFileName(path).ToLowerInvariant() == "mongod.exe" ? path : null;
                if (!Directory.Exists(path)) return null;
                string[] hits = Directory.GetFiles(path, "mongod.exe", SearchOption.AllDirectories);
                Array.Sort(hits, StringComparer.OrdinalIgnoreCase);
                return hits.Length > 0 ? hits[hits.Length - 1] : null;
            }
            catch (Exception) { return null; }
        }

        public static int NodeMajor(string node)
        {
            try
            {
                ExecResult r = Exec(node, "-v", Cfg.AppDir, null, null);
                Match m = Regex.Match(r.Output, @"v(\d+)\.");
                return m.Success ? int.Parse(m.Groups[1].Value) : 0;
            }
            catch (Exception) { return 0; }
        }

        public static ExecResult Exec(string file, string args, string cwd, Dictionary<string, string> env, Action<string> live)
        {
            ProcessStartInfo psi = new ProcessStartInfo(file, args);
            psi.WorkingDirectory = cwd;
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            psi.RedirectStandardOutput = true;
            psi.RedirectStandardError = true;
            psi.RedirectStandardInput = true;
            psi.StandardOutputEncoding = Encoding.UTF8;
            psi.StandardErrorEncoding = Encoding.UTF8;
            if (env != null) foreach (KeyValuePair<string, string> kv in env) psi.EnvironmentVariables[kv.Key] = kv.Value;
            StringBuilder sb = new StringBuilder();
            using (Process p = new Process())
            {
                p.StartInfo = psi;
                DataReceivedEventHandler h = delegate(object s, DataReceivedEventArgs e)
                {
                    if (e.Data == null) return;
                    lock (sb) sb.AppendLine(e.Data);
                    if (live != null) live(e.Data);
                };
                p.OutputDataReceived += h;
                p.ErrorDataReceived += h;
                p.Start();
                p.StandardInput.Close(); // a script that would ask a question gets end-of-input instead of hanging
                p.BeginOutputReadLine();
                p.BeginErrorReadLine();
                p.WaitForExit();
                ExecResult r = new ExecResult();
                r.Code = p.ExitCode;
                lock (sb) r.Output = sb.ToString();
                return r;
            }
        }

        public static bool PortOpen(int port)
        {
            try
            {
                using (TcpClient c = new TcpClient())
                {
                    IAsyncResult ar = c.BeginConnect("127.0.0.1", port, null, null);
                    return ar.AsyncWaitHandle.WaitOne(400) && c.Connected;
                }
            }
            catch (Exception) { return false; }
        }

        public static bool WaitPort(int port, int seconds, Func<bool> stillWanted)
        {
            DateTime end = DateTime.UtcNow.AddSeconds(seconds);
            while (DateTime.UtcNow < end)
            {
                if (PortOpen(port)) return true;
                if (stillWanted != null && !stillWanted()) return false;
                Thread.Sleep(500);
            }
            return false;
        }

        public static void KillTree(Process p)
        {
            try
            {
                if (p == null || p.HasExited) return;
                ProcessStartInfo k = new ProcessStartInfo("taskkill", "/PID " + p.Id + " /T /F");
                k.CreateNoWindow = true;
                k.UseShellExecute = false;
                Process.Start(k).WaitForExit(8000);
            }
            catch (Exception) { }
        }
    }
}
