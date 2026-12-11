// NS Invoice Manager: a small Windows control panel for the invoice system.
// It does not bundle Node or MongoDB. It uses the ones installed on this PC, writes the settings,
// manages the license file, resets super admin passwords, and starts or stops the site.
// Written in C# 5 so the compiler that ships with Windows (csc.exe) can build it.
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

[assembly: AssemblyTitle("NS Invoice Manager")]
[assembly: AssemblyProduct("NS Invoice Manager")]
[assembly: AssemblyVersion("1.0.0.0")]

namespace NSInvoiceManager
{
    // ---------------------------------------------------------------- settings and paths
    static class Cfg
    {
        public static readonly string AppDir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
        public static readonly string DataDir = Path.Combine(AppDir, "data");
        public static readonly string ApiDir = Path.Combine(Path.Combine(AppDir, "app"), "api");
        public static readonly string WebDir = Path.Combine(Path.Combine(AppDir, "app"), "web");
        public static readonly string LogDir = Path.Combine(DataDir, "logs");
        public static readonly string LicenseFile = Path.Combine(DataDir, "license.lic");
        static readonly string IniFile = Path.Combine(DataDir, "settings.ini");
        static readonly Dictionary<string, string> Values = new Dictionary<string, string>();

        public const int ApiPort = 5000;

        public static void Load()
        {
            Directory.CreateDirectory(DataDir);
            Directory.CreateDirectory(LogDir);
            Values.Clear();
            if (File.Exists(IniFile))
                foreach (string line in File.ReadAllLines(IniFile))
                {
                    int i = line.IndexOf('=');
                    if (i > 0) Values[line.Substring(0, i).Trim()] = line.Substring(i + 1).Trim();
                }
            if (Get("JwtSecret", "").Length < 32)
            {
                byte[] b = new byte[48];
                using (RandomNumberGenerator rng = RandomNumberGenerator.Create()) rng.GetBytes(b);
                Set("JwtSecret", Convert.ToBase64String(b));
            }
        }

        public static string Get(string key, string def)
        {
            string v;
            return Values.TryGetValue(key, out v) && v.Length > 0 ? v : def;
        }

        public static void Set(string key, string value)
        {
            Values[key] = value;
            List<string> lines = new List<string>();
            lines.Add("; NS Invoice Manager settings. JwtSecret signs sign-in tokens: keep this file private.");
            foreach (KeyValuePair<string, string> kv in Values) lines.Add(kv.Key + "=" + kv.Value);
            File.WriteAllLines(IniFile, lines.ToArray());
        }

        public static int WebPort { get { int p; return int.TryParse(Get("WebPort", "4000"), out p) ? p : 4000; } }
        public static int MongoPort { get { int p; return int.TryParse(Get("MongoPort", "27018"), out p) ? p : 27018; } }
        public static string SiteUrl { get { return "http://localhost:" + WebPort; } }
        // Set MongoUri in settings.ini to use a MongoDB you run yourself (it must be a replica set).
        public static bool ExternalMongo { get { return Get("MongoUri", "").Length > 0; } }
        public static string MongoUri
        {
            get { return Get("MongoUri", "mongodb://127.0.0.1:" + MongoPort + "/krg?replicaSet=rs0"); }
        }
    }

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

    enum LicState { Unknown, Missing, Active, Expired, Bad }

    // ---------------------------------------------------------------- main window
    class MainForm : Form
    {
        readonly TabControl tabs = new TabControl();
        readonly TextBox log = new TextBox();
        readonly object logLock = new object();
        StreamWriter logFile;

        Label lblNode, lblMongo, lblData;                   // setup tab
        TextBox txtPass, txtPass2;                          // license tab
        DateTimePicker dtExpiry;
        Label lblLic;
        Button btnLicCheck, btnLicCreate, btnLicRenew;
        Button btnResetAll, btnResetOne;                    // admin tab
        TextBox txtResetUser;
        Label stMongo, stApi, stWeb, stLic;                 // run tab
        Button btnStart, btnStop;
        LinkLabel link;

        string passphrase;          // held in memory only, never written to disk
        LicState lic = LicState.Unknown;
        bool busy;
        bool running;
        Process mongoProc, apiProc, webProc;
        readonly System.Windows.Forms.Timer poll = new System.Windows.Forms.Timer();

        public MainForm()
        {
            Text = "NS Invoice Manager";
            ClientSize = new Size(780, 620);
            MinimumSize = new Size(800, 660);
            StartPosition = FormStartPosition.CenterScreen;
            Font = new Font("Segoe UI", 9f);

            logFile = new StreamWriter(Path.Combine(Cfg.LogDir, "manager.log"), true, Encoding.UTF8);
            logFile.AutoFlush = true;

            tabs.Dock = DockStyle.Top;
            tabs.Height = 360;
            tabs.Controls.Add(BuildRunTab());
            tabs.Controls.Add(BuildSetupTab());
            tabs.Controls.Add(BuildLicenseTab());
            tabs.Controls.Add(BuildAdminTab());

            log.Multiline = true;
            log.ReadOnly = true;
            log.ScrollBars = ScrollBars.Vertical;
            log.Font = new Font("Consolas", 9f);
            log.BackColor = Color.White;
            log.Dock = DockStyle.Fill;
            Panel logPanel = new Panel();
            logPanel.Dock = DockStyle.Fill;
            logPanel.Padding = new Padding(8);
            logPanel.Controls.Add(log);
            Controls.Add(logPanel);
            Controls.Add(tabs);

            poll.Interval = 1500;
            poll.Tick += delegate { RefreshStatus(); };
            poll.Start();

            Shown += delegate { OnShown(); };
            FormClosing += OnClosing;
        }

        // ------------------------------------------------------------ small UI helpers
        static Label Lbl(Control parent, string text, int x, int y, int w, int h)
        {
            Label l = new Label();
            l.Text = text; l.Left = x; l.Top = y; l.Width = w; l.Height = h;
            parent.Controls.Add(l);
            return l;
        }

        static Button Btn(Control parent, string text, int x, int y, int w, EventHandler click)
        {
            Button b = new Button();
            b.Text = text; b.Left = x; b.Top = y; b.Width = w; b.Height = 30;
            b.Click += click;
            parent.Controls.Add(b);
            return b;
        }

        void Log(string line)
        {
            string stamped = DateTime.Now.ToString("HH:mm:ss") + "  " + line;
            lock (logLock) { try { logFile.WriteLine(stamped); } catch (Exception) { } }
            if (IsDisposed || !IsHandleCreated) return;
            try
            {
                BeginInvoke((MethodInvoker)delegate
                {
                    if (log.TextLength > 60000) log.Text = log.Text.Substring(30000);
                    log.AppendText(stamped + Environment.NewLine);
                });
            }
            catch (Exception) { }
        }

        void UI(MethodInvoker m)
        {
            if (IsDisposed) return;
            try { if (InvokeRequired) Invoke(m); else m(); } catch (Exception) { }
        }

        // Runs work on a background thread with the buttons disabled; shows any failure in the log and a message.
        void Bg(string what, MethodInvoker work)
        {
            if (busy) { MessageBox.Show("Please wait: another action is still running.", Text); return; }
            busy = true;
            RefreshStatus();
            ThreadPool.QueueUserWorkItem(delegate
            {
                try { work(); }
                catch (Exception ex)
                {
                    Log("ERROR (" + what + "): " + ex.Message);
                    UI(delegate { MessageBox.Show(ex.Message, what, MessageBoxButtons.OK, MessageBoxIcon.Warning); });
                }
                finally { busy = false; UI(delegate { RefreshStatus(); }); }
            });
        }

        static Exception Fail(string m) { return new InvalidOperationException(m); }

        // ------------------------------------------------------------ tabs
        TabPage BuildRunTab()
        {
            TabPage t = new TabPage("Run");
            Lbl(t, "MongoDB", 20, 22, 90, 20); stMongo = Lbl(t, "", 120, 22, 400, 20);
            Lbl(t, "API", 20, 46, 90, 20); stApi = Lbl(t, "", 120, 46, 400, 20);
            Lbl(t, "Web site", 20, 70, 90, 20); stWeb = Lbl(t, "", 120, 70, 400, 20);
            Lbl(t, "License", 20, 94, 90, 20); stLic = Lbl(t, "", 120, 94, 620, 20);

            btnStart = Btn(t, "Start site", 20, 135, 120, delegate { StartSite(); });
            btnStop = Btn(t, "Stop", 150, 135, 100, delegate { Bg("Stop", delegate { StopAll(); }); });

            Lbl(t, "Site link", 20, 190, 90, 24);
            link = new LinkLabel();
            link.Text = Cfg.SiteUrl; link.Left = 120; link.Top = 188; link.Width = 300; link.Height = 26;
            link.Font = new Font("Segoe UI", 11f, FontStyle.Bold);
            link.LinkClicked += delegate { OpenSite(); };
            t.Controls.Add(link);
            Btn(t, "Open in browser", 20, 225, 140, delegate { OpenSite(); });
            Btn(t, "Copy link", 170, 225, 100, delegate { Clipboard.SetText(Cfg.SiteUrl); Log("Link copied: " + Cfg.SiteUrl); });
            Lbl(t, "First sign-in on a new install: user name admin, password admin (you must change it straight away).", 20, 275, 740, 20);
            Lbl(t, "Keep this window open while people use the site. Closing it stops the site and MongoDB.", 20, 298, 740, 20);
            return t;
        }

        TabPage BuildSetupTab()
        {
            TabPage t = new TabPage("Setup");
            Lbl(t, "This manager uses the Node.js and MongoDB installed on this PC. Nothing is bundled.", 20, 14, 740, 20);
            Lbl(t, "Node.js 24+", 20, 50, 100, 20); lblNode = Lbl(t, "", 130, 50, 620, 20);
            Lbl(t, "MongoDB", 20, 78, 100, 20); lblMongo = Lbl(t, "", 130, 78, 620, 20);
            Lbl(t, "Data folder", 20, 106, 100, 20); lblData = Lbl(t, Cfg.DataDir, 130, 106, 620, 20);

            Btn(t, "Check again", 20, 145, 110, delegate { RefreshSetup(); });
            Btn(t, "Get Node.js", 140, 145, 110, delegate { Process.Start("https://nodejs.org/en/download"); });
            Btn(t, "Get MongoDB", 260, 145, 120, delegate { Process.Start("https://www.mongodb.com/try/download/community"); });
            Btn(t, "Browse mongod.exe...", 390, 145, 160, delegate { BrowseMongod(); });
            Btn(t, "First-time setup", 20, 195, 160, delegate { FirstSetup(); });
            Lbl(t, "First-time setup starts MongoDB as a one-node replica set (needed for invoices), creates the tables and the first super admin (admin / admin).", 20, 235, 750, 20);
            Lbl(t, "It needs no administrator rights. Install MongoDB Community Server first (the MSI is fine; the Windows service is not used).", 20, 258, 750, 20);
            Lbl(t, "MongoDB runs on port " + Cfg.MongoPort + " with its data in the data folder, so it never clashes with another MongoDB.", 20, 281, 750, 20);
            return t;
        }

        TabPage BuildLicenseTab()
        {
            TabPage t = new TabPage("License");
            Lbl(t, "The license file holds the created and expiry dates. A passphrase that only you know opens it; it is kept in memory only.", 20, 14, 750, 20);
            Lbl(t, "Passphrase", 20, 50, 130, 20);
            txtPass = new TextBox(); txtPass.Left = 160; txtPass.Top = 47; txtPass.Width = 260; txtPass.UseSystemPasswordChar = true; t.Controls.Add(txtPass);
            CheckBox show = new CheckBox(); show.Text = "Show"; show.Left = 430; show.Top = 48; show.Width = 70;
            show.CheckedChanged += delegate { txtPass.UseSystemPasswordChar = !show.Checked; txtPass2.UseSystemPasswordChar = !show.Checked; };
            t.Controls.Add(show);
            Lbl(t, "Repeat (new license)", 20, 80, 140, 20);
            txtPass2 = new TextBox(); txtPass2.Left = 160; txtPass2.Top = 77; txtPass2.Width = 260; txtPass2.UseSystemPasswordChar = true; t.Controls.Add(txtPass2);
            Lbl(t, "Expiry date", 20, 110, 130, 20);
            dtExpiry = new DateTimePicker(); dtExpiry.Left = 160; dtExpiry.Top = 107; dtExpiry.Width = 140;
            dtExpiry.Format = DateTimePickerFormat.Custom; dtExpiry.CustomFormat = "yyyy-MM-dd";
            dtExpiry.Value = DateTime.Today.AddYears(1); t.Controls.Add(dtExpiry);

            btnLicCheck = Btn(t, "Check license", 20, 150, 130, delegate { CheckLicenseClick(); });
            btnLicCreate = Btn(t, "Create license", 160, 150, 130, delegate { CreateLicenseClick(); });
            btnLicRenew = Btn(t, "Change expiry", 300, 150, 130, delegate { RenewLicenseClick(); });

            lblLic = Lbl(t, "", 20, 195, 740, 90);
            lblLic.Font = new Font("Segoe UI", 10f, FontStyle.Bold);
            Lbl(t, "An expired license makes the site read-only (people can look and export, not change). Renew it here, then restart the site.", 20, 300, 750, 20);
            return t;
        }

        TabPage BuildAdminTab()
        {
            TabPage t = new TabPage("Admin");
            Lbl(t, "Forgotten passwords. This needs the license opened with your passphrase (License tab), so only the license holder can do it.", 20, 14, 750, 20);
            btnResetAll = Btn(t, "Reset ALL super admin passwords to admin", 20, 50, 320, delegate { ResetAll(); });
            Lbl(t, "Reset one user (any type)", 20, 110, 170, 20);
            txtResetUser = new TextBox(); txtResetUser.Left = 200; txtResetUser.Top = 107; txtResetUser.Width = 200; t.Controls.Add(txtResetUser);
            btnResetOne = Btn(t, "Reset to admin", 410, 104, 140, delegate { ResetOne(); });
            Lbl(t, "After a reset the person signs in with the password admin and must choose a new one straight away; they are signed out everywhere.", 20, 160, 750, 20);
            return t;
        }

        // ------------------------------------------------------------ status
        void OnShown()
        {
            Log("NS Invoice Manager " + Assembly.GetExecutingAssembly().GetName().Version.ToString(2) + " - folder " + Cfg.AppDir);
            RefreshSetup();
            if (!Directory.Exists(Cfg.ApiDir) || !Directory.Exists(Cfg.WebDir))
                Log("WARNING: the app folder is missing (" + Path.Combine(Cfg.AppDir, "app") + "). Use the release folder made by scripts\\build-release.ps1.");
            if (!File.Exists(Cfg.LicenseFile))
            {
                lic = LicState.Missing;
                tabs.SelectedIndex = 2;
                Log("No license file yet: create one on the License tab.");
            }
            else if (Tools.FindMongod() == null && !Cfg.ExternalMongo) tabs.SelectedIndex = 1;
            RefreshStatus();
        }

        void RefreshSetup()
        {
            string node = Tools.FindNode();
            if (node == null) lblNode.Text = "NOT FOUND - install Node.js 24 or newer, then press Check again";
            else lblNode.Text = (Tools.NodeMajor(node) >= 24 ? "OK  " : "TOO OLD (need 24+)  ") + node;
            string mongod = Tools.FindMongod();
            lblMongo.Text = mongod == null
                ? (Cfg.ExternalMongo ? "Using the MongoDB at " + Cfg.MongoUri : "NOT FOUND - install MongoDB Community Server, or use Browse")
                : "OK  " + mongod;
        }

        void RefreshStatus()
        {
            if (stMongo == null) return;
            stMongo.Text = Cfg.ExternalMongo ? "external (settings.ini)" : (Alive(mongoProc) ? "running on port " + Cfg.MongoPort : "stopped");
            stApi.Text = Alive(apiProc) ? "running on port " + Cfg.ApiPort : "stopped";
            stWeb.Text = Alive(webProc) ? "running on port " + Cfg.WebPort : "stopped";
            stLic.Text = LicenseText();
            bool opened = lic == LicState.Active || lic == LicState.Expired;
            if (running && !Alive(apiProc) && !Alive(webProc)) running = false;
            btnStart.Enabled = !busy && !running;
            btnStop.Enabled = !busy && (running || Alive(mongoProc));
            btnResetAll.Enabled = !busy && opened;
            btnResetOne.Enabled = !busy && opened;
            btnLicCheck.Enabled = !busy;
            btnLicCreate.Enabled = !busy && lic == LicState.Missing;
            btnLicRenew.Enabled = !busy && opened;
            lblLic.ForeColor = lic == LicState.Active ? Color.DarkGreen : (lic == LicState.Expired || lic == LicState.Bad ? Color.Firebrick : Color.Black);
        }

        static bool Alive(Process p)
        {
            try { return p != null && !p.HasExited; } catch (Exception) { return false; }
        }

        string LicenseText()
        {
            switch (lic)
            {
                case LicState.Missing: return "no license file - create one on the License tab";
                case LicState.Active: return "valid";
                case LicState.Expired: return "EXPIRED - the site will be read-only until renewed";
                case LicState.Bad: return "could not be opened (wrong passphrase or damaged file)";
                default: return "not checked yet - enter the passphrase on the License tab";
            }
        }

        void BrowseMongod()
        {
            using (OpenFileDialog d = new OpenFileDialog())
            {
                d.Filter = "mongod.exe|mongod.exe";
                if (d.ShowDialog(this) == DialogResult.OK) { Cfg.Set("MongodPath", d.FileName); RefreshSetup(); }
            }
        }

        // ------------------------------------------------------------ environment for the node programs
        Dictionary<string, string> Env()
        {
            Dictionary<string, string> e = new Dictionary<string, string>();
            e["NODE_ENV"] = "production";
            e["DB_MODE"] = "real";
            e["MONGODB_URI"] = Cfg.MongoUri;
            e["MONGO_PORT"] = Cfg.MongoPort.ToString();
            e["JWT_ACCESS_SECRET"] = Cfg.Get("JwtSecret", "");
            e["CORS_ORIGIN"] = Cfg.SiteUrl;
            e["UPLOAD_DIR"] = Path.Combine(Cfg.DataDir, "uploads");
            e["LICENSE_FILE"] = Cfg.LicenseFile;
            e["PORT"] = Cfg.ApiPort.ToString();
            e["SEED_ADMIN_USERNAME"] = "admin";
            e["SEED_ADMIN_FULL_NAME"] = "Administrator";
            if (passphrase != null) e["LICENSE_PASSPHRASE"] = passphrase;
            return e;
        }

        ExecResult Node(string args, string cwd, Dictionary<string, string> extra)
        {
            string node = Tools.FindNode();
            if (node == null) throw Fail("Node.js was not found. Install Node.js 24 or newer (Setup tab).");
            Dictionary<string, string> env = Env();
            if (extra != null) foreach (KeyValuePair<string, string> kv in extra) env[kv.Key] = kv.Value;
            return Tools.Exec(node, args, cwd, env, null);
        }

        void RequireApp()
        {
            if (!Directory.Exists(Cfg.ApiDir) || !Directory.Exists(Cfg.WebDir))
                throw Fail("The app folder is missing next to this program. Use the release folder made by scripts\\build-release.ps1.");
            string node = Tools.FindNode();
            if (node == null) throw Fail("Node.js was not found. Install Node.js 24 or newer.");
            if (Tools.NodeMajor(node) < 24) throw Fail("Node.js is too old. Install version 24 or newer.");
        }

        // ------------------------------------------------------------ MongoDB
        void EnsureMongo()
        {
            if (Cfg.ExternalMongo) return;
            if (Alive(mongoProc) && Tools.PortOpen(Cfg.MongoPort)) return;
            string mongod = Tools.FindMongod();
            if (mongod == null) throw Fail("MongoDB was not found. Install MongoDB Community Server (Setup tab) and press Check again.");
            if (!Alive(mongoProc) && Tools.PortOpen(Cfg.MongoPort))
                throw Fail("Port " + Cfg.MongoPort + " is already used by another program (maybe a MongoDB that is still running). Close it first.");
            string dbpath = Path.Combine(Cfg.DataDir, "mongo");
            Directory.CreateDirectory(dbpath);
            ProcessStartInfo psi = new ProcessStartInfo(mongod,
                "--dbpath \"" + dbpath + "\" --replSet rs0 --bind_ip 127.0.0.1 --port " + Cfg.MongoPort +
                " --logpath \"" + Path.Combine(Cfg.LogDir, "mongod.log") + "\" --logappend");
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            Log("Starting MongoDB on port " + Cfg.MongoPort + " ...");
            mongoProc = Process.Start(psi);
            if (!Tools.WaitPort(Cfg.MongoPort, 60, delegate { return Alive(mongoProc); }))
                throw Fail("MongoDB did not start. See " + Path.Combine(Cfg.LogDir, "mongod.log"));
            ExecResult r = Node("init-replset.cjs", Cfg.ApiDir, null);
            Log(r.Output.Trim());
            if (r.Code != 0) throw Fail("The replica set could not be set up:\n" + r.Output.Trim());
        }

        void MigrateAndSeed()
        {
            Log("Updating the database tables ...");
            ExecResult r = Node("node_modules\\migrate-mongo\\bin\\migrate-mongo.js up -f migrate-mongo-config.mjs", Cfg.ApiDir, null);
            Log(r.Output.Trim());
            if (r.Code != 0) throw Fail("Database migration failed:\n" + r.Output.Trim());
            r = Node("dist\\seed.js", Cfg.ApiDir, null);
            if (r.Code != 0) throw Fail("Creating the first super admin failed:\n" + r.Output.Trim());
            Log("Database ready.");
        }

        void FirstSetup()
        {
            Bg("First-time setup", delegate
            {
                RequireApp();
                EnsureMongo();
                MigrateAndSeed();
                Log("Setup finished. Next: License tab (create or check the license), then Run > Start site. First sign-in: admin / admin.");
                UI(delegate { MessageBox.Show("Setup finished.\n\nNext: open the License tab, then Run > Start site.\nFirst sign-in: admin / admin (you must change the password at once).", Text); });
            });
        }

        // ------------------------------------------------------------ license
        static string FormatDate(DateTime d) { return d.ToString("yyyy-MM-dd"); }

        bool ReadPassphrase(bool confirm)
        {
            string p = txtPass.Text;
            if (p.Length < 8) { MessageBox.Show("The passphrase must have at least 8 characters.", Text); return false; }
            if (confirm && p != txtPass2.Text) { MessageBox.Show("The two passphrases are not the same.", Text); return false; }
            passphrase = p;
            return true;
        }

        void CheckLicenseClick()
        {
            if (!ReadPassphrase(false)) return;
            Bg("Check license", delegate { DoCheckLicense(); });
        }

        void DoCheckLicense()
        {
            RequireApp();
            if (!File.Exists(Cfg.LicenseFile))
            {
                lic = LicState.Missing;
                UI(delegate { lblLic.Text = "There is no license file yet. Repeat the passphrase and press Create license."; });
                return;
            }
            ExecResult r = Node("dist\\license-cli.js show", Cfg.ApiDir, null);
            string text = r.Output.Trim();
            if (r.Code == 0) lic = LicState.Active;
            else if (r.Code == 3) lic = LicState.Expired;
            else { lic = LicState.Bad; passphrase = null; text = "The license could not be opened: wrong passphrase, or the file is damaged."; }
            Log("License: " + (lic == LicState.Active ? "valid" : lic == LicState.Expired ? "EXPIRED" : "not opened"));
            UI(delegate { lblLic.Text = text; });
        }

        void CreateLicenseClick()
        {
            if (!ReadPassphrase(true)) return;
            DateTime exp = dtExpiry.Value.Date;
            if (exp <= DateTime.Today) { MessageBox.Show("The expiry date must be after today.", Text); return; }
            Bg("Create license", delegate
            {
                RequireApp();
                ExecResult r = Node("dist\\license-cli.js create --expires " + FormatDate(exp), Cfg.ApiDir, null);
                if (r.Code != 0) throw Fail("The license was not created:\n" + r.Output.Trim());
                Log(r.Output.Trim());
                DoCheckLicense();
            });
        }

        void RenewLicenseClick()
        {
            if (!ReadPassphrase(false)) return;
            DateTime exp = dtExpiry.Value.Date;
            if (exp <= DateTime.Today) { MessageBox.Show("The new expiry date must be after today.", Text); return; }
            if (MessageBox.Show("Change the expiry date to " + FormatDate(exp) + "?\nThe site must be restarted to use it.", Text, MessageBoxButtons.YesNo) != DialogResult.Yes) return;
            Bg("Change expiry", delegate
            {
                RequireApp();
                ExecResult r = Node("dist\\license-cli.js renew --expires " + FormatDate(exp), Cfg.ApiDir, null);
                if (r.Code != 0) throw Fail("The expiry was not changed (wrong passphrase?):\n" + r.Output.Trim());
                Log(r.Output.Trim());
                DoCheckLicense();
            });
        }

        // ------------------------------------------------------------ admin reset
        void ResetAll()
        {
            if (MessageBox.Show("Set the password of EVERY super admin to \"admin\"?\nEach must choose a new one at the next sign-in.", Text, MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return;
            DoReset(null);
        }

        void ResetOne()
        {
            string user = txtResetUser.Text.Trim();
            if (user.Length == 0) { MessageBox.Show("Type the user name first.", Text); return; }
            if (MessageBox.Show("Set the password of \"" + user + "\" to \"admin\"?", Text, MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return;
            DoReset(user);
        }

        void DoReset(string user)
        {
            Bg("Reset password", delegate
            {
                RequireApp();
                EnsureMongo();
                Dictionary<string, string> extra = new Dictionary<string, string>();
                if (user == null) extra["RESET_ALL_SUPER_ADMINS"] = "1"; else extra["RESET_USER"] = user;
                ExecResult r = Node("reset-admin.cjs", Cfg.ApiDir, extra);
                string msg = r.Output.Trim();
                Log(msg);
                if (r.Code != 0) throw Fail(msg);
                UI(delegate { MessageBox.Show(msg, Text); });
            });
        }

        // ------------------------------------------------------------ run / stop
        void StartSite()
        {
            if (lic != LicState.Active && lic != LicState.Expired)
            {
                MessageBox.Show("Open the license first: enter the passphrase on the License tab and press Check license.", Text);
                tabs.SelectedIndex = 2;
                return;
            }
            if (lic == LicState.Expired &&
                MessageBox.Show("The license has expired. The site will start in read-only mode. Continue?", Text, MessageBoxButtons.YesNo, MessageBoxIcon.Warning) != DialogResult.Yes) return;
            Bg("Start site", delegate
            {
                RequireApp();
                if (Tools.PortOpen(Cfg.ApiPort)) throw Fail("Port " + Cfg.ApiPort + " is already used by another program. Close it and try again.");
                if (Tools.PortOpen(Cfg.WebPort)) throw Fail("Port " + Cfg.WebPort + " is already used by another program. Close it, or set WebPort in " + Path.Combine(Cfg.DataDir, "settings.ini") + ".");
                EnsureMongo();
                MigrateAndSeed();

                Log("Starting the API ...");
                apiProc = StartNode("dist\\main.js", Cfg.ApiDir, Env(), "api");
                if (!Tools.WaitPort(Cfg.ApiPort, 90, delegate { return Alive(apiProc); }))
                {
                    StopAll();
                    throw Fail("The API did not start. Read the lines in the log, or " + Path.Combine(Cfg.LogDir, "api.log") + ".");
                }

                Log("Starting the web site ...");
                Dictionary<string, string> w = new Dictionary<string, string>();
                w["NODE_ENV"] = "production";
                w["PORT"] = Cfg.WebPort.ToString();
                w["HOSTNAME"] = "127.0.0.1";
                w["API_BASE_URL"] = "http://localhost:" + Cfg.ApiPort;
                w["NEXT_TELEMETRY_DISABLED"] = "1";
                webProc = StartNode("web\\server.js", Cfg.WebDir, w, "web");
                if (!Tools.WaitPort(Cfg.WebPort, 60, delegate { return Alive(webProc); }))
                {
                    StopAll();
                    throw Fail("The web site did not start. See " + Path.Combine(Cfg.LogDir, "web.log") + ".");
                }
                running = true;
                Log("The site is ready: " + Cfg.SiteUrl);
                UI(delegate { OpenSite(); });
            });
        }

        Process StartNode(string script, string cwd, Dictionary<string, string> env, string name)
        {
            string node = Tools.FindNode();
            ProcessStartInfo psi = new ProcessStartInfo(node, script);
            psi.WorkingDirectory = cwd;
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            psi.RedirectStandardOutput = true;
            psi.RedirectStandardError = true;
            foreach (KeyValuePair<string, string> kv in env) psi.EnvironmentVariables[kv.Key] = kv.Value;
            Process p = new Process();
            p.StartInfo = psi;
            StreamWriter file = new StreamWriter(Path.Combine(Cfg.LogDir, name + ".log"), true, Encoding.UTF8);
            file.AutoFlush = true;
            DataReceivedEventHandler h = delegate(object s, DataReceivedEventArgs e)
            {
                if (e.Data == null) return;
                lock (file) { try { file.WriteLine(e.Data); } catch (Exception) { } }
                Log("[" + name + "] " + Regex.Replace(e.Data, "\u001b\\[[0-9;]*m", ""));
            };
            p.OutputDataReceived += h;
            p.ErrorDataReceived += h;
            p.Start();
            p.BeginOutputReadLine();
            p.BeginErrorReadLine();
            return p;
        }

        void StopAll()
        {
            Log("Stopping ...");
            running = false;
            Tools.KillTree(webProc); webProc = null;
            Tools.KillTree(apiProc); apiProc = null;
            if (!Cfg.ExternalMongo && Alive(mongoProc)) { Tools.KillTree(mongoProc); mongoProc = null; }
            Log("Stopped.");
        }

        void OpenSite()
        {
            try { Process.Start(Cfg.SiteUrl); } catch (Exception ex) { Log("Could not open the browser: " + ex.Message); }
        }

        void OnClosing(object sender, FormClosingEventArgs e)
        {
            if (Alive(webProc) || Alive(apiProc) || Alive(mongoProc))
            {
                if (MessageBox.Show("Closing stops the site and MongoDB. Continue?", Text, MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) { e.Cancel = true; return; }
                StopAll();
            }
            poll.Stop();
        }
    }

    static class Program
    {
        [STAThread]
        static void Main()
        {
            bool created;
            using (Mutex m = new Mutex(true, "NSInvoiceManager.SingleInstance", out created))
            {
                if (!created) { MessageBox.Show("NS Invoice Manager is already open.", "NS Invoice Manager"); return; }
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                try { Cfg.Load(); }
                catch (Exception ex) { MessageBox.Show("Cannot write to " + Cfg.DataDir + ":\n" + ex.Message + "\n\nMove the folder somewhere you can write to.", "NS Invoice Manager"); return; }
                Application.Run(new MainForm());
            }
        }
    }
}
