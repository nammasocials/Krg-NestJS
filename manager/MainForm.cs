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
    enum LicState { Unknown, Missing, Active, Expired, Bad }

    // ---------------------------------------------------------------- main window
    class MainForm : Form
    {
        readonly TabControl tabs = new TabControl();
        readonly TextBox log = new TextBox();
        readonly object logLock = new object();
        StreamWriter logFile;

        Label lblNode, lblData;                   // setup tab
        RadioButton rbLocal, rbUri;
        TextBox txtMongod, txtUri, txtDbUser, txtDbPass;
        LinkLabel lnkNode;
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
            ClientSize = new Size(780, 740);
            MinimumSize = new Size(800, 780);
            StartPosition = FormStartPosition.CenterScreen;
            Font = new Font("Segoe UI", 9f);

            logFile = new StreamWriter(Path.Combine(Cfg.LogDir, "manager.log"), true, Encoding.UTF8);
            logFile.AutoFlush = true;

            tabs.Dock = DockStyle.Top;
            tabs.Height = 470;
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
            Lbl(t, "Nothing is bundled: this manager uses the Node.js on this PC and the MongoDB you choose below.", 20, 12, 740, 20);

            Lbl(t, "Node.js 24+", 20, 42, 100, 20); lblNode = Lbl(t, "", 130, 42, 620, 20);
            lnkNode = new LinkLabel(); lnkNode.Text = "Download Node.js: https://nodejs.org/en/download"; lnkNode.Left = 130; lnkNode.Top = 64; lnkNode.Width = 420; lnkNode.Height = 20;
            lnkNode.LinkClicked += delegate { Process.Start("https://nodejs.org/en/download"); };
            t.Controls.Add(lnkNode);
            Btn(t, "Check again", 560, 58, 100, delegate { RefreshSetup(); });
            Btn(t, "Browse node.exe...", 20, 62, 100, delegate { BrowseNode(); });

            GroupBox g = new GroupBox(); g.Text = "MongoDB"; g.Left = 14; g.Top = 98; g.Width = 750; g.Height = 280; t.Controls.Add(g);
            rbLocal = new RadioButton(); rbLocal.Text = "Run MongoDB from this PC (mongod.exe)"; rbLocal.Left = 14; rbLocal.Top = 24; rbLocal.Width = 400; g.Controls.Add(rbLocal);
            Lbl(g, "mongod.exe or the folder you extracted the ZIP to", 34, 50, 400, 20);
            txtMongod = new TextBox(); txtMongod.Left = 34; txtMongod.Top = 72; txtMongod.Width = 560; g.Controls.Add(txtMongod);
            Btn(g, "Browse...", 604, 68, 100, delegate { BrowseMongod(); });
            LinkLabel lm = new LinkLabel(); lm.Text = "Download MongoDB Community Server (ZIP or MSI): https://www.mongodb.com/try/download/community"; lm.Left = 34; lm.Top = 104; lm.Width = 680; lm.Height = 20;
            lm.LinkClicked += delegate { Process.Start("https://www.mongodb.com/try/download/community"); };
            g.Controls.Add(lm);

            rbUri = new RadioButton(); rbUri.Text = "Use a connection string (a MongoDB server on your network, or Atlas)"; rbUri.Left = 14; rbUri.Top = 138; rbUri.Width = 560; g.Controls.Add(rbUri);
            Lbl(g, "Connection string", 34, 164, 150, 20);
            txtUri = new TextBox(); txtUri.Left = 34; txtUri.Top = 186; txtUri.Width = 670; g.Controls.Add(txtUri);
            Lbl(g, "User name (optional)", 34, 218, 130, 20);
            txtDbUser = new TextBox(); txtDbUser.Left = 170; txtDbUser.Top = 215; txtDbUser.Width = 150; g.Controls.Add(txtDbUser);
            Lbl(g, "Password", 335, 218, 70, 20);
            txtDbPass = new TextBox(); txtDbPass.Left = 410; txtDbPass.Top = 215; txtDbPass.Width = 150; txtDbPass.UseSystemPasswordChar = true; g.Controls.Add(txtDbPass);
            Btn(g, "Test connection", 574, 210, 130, delegate { TestConnectionClick(); });
            Lbl(g, "Atlas: Connect > Drivers, copy the mongodb+srv:// string. Leave user and password empty if they are already inside it.", 34, 248, 700, 20);

            Btn(t, "Save", 20, 392, 100, delegate { SaveMongoClick(); });
            Btn(t, "First-time setup", 130, 392, 160, delegate { FirstSetup(); });
            lblData = Lbl(t, "Data folder: " + Cfg.DataDir, 20, 432, 740, 20);
            LoadMongoFields();
            return t;
        }

        void LoadMongoFields()
        {
            txtMongod.Text = Cfg.Get("MongodPath", "");
            txtUri.Text = Cfg.Get("MongoUri", "");
            if (Cfg.Get("MongoMode", "local") == "uri") rbUri.Checked = true; else rbLocal.Checked = true;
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
                Log("WARNING: the app folder is missing (" + Path.Combine(Cfg.AppDir, "app") + "). Install it with NSInvoice-Setup.exe, or run scripts\\prepare-app.ps1 and build the project again.");
            if (!File.Exists(Cfg.LicenseFile))
            {
                lic = LicState.Missing;
                tabs.SelectedIndex = 2;
                Log("No license file yet: create one on the License tab.");
            }
            else if (Tools.FindNode() == null || (Tools.FindMongod() == null && !Cfg.ExternalMongo)) tabs.SelectedIndex = 1;
            RefreshStatus();
        }

        void RefreshSetup()
        {
            string node = Tools.FindNode();
            if (node == null) { lblNode.Text = "NOT FOUND - install Node.js 24 or newer from the link below, then press Check again"; lnkNode.Visible = true; }
            else
            {
                string v = Tools.NodeVersion(node);
                bool ok = Tools.NodeMajor(node) >= 24;
                lblNode.Text = (ok ? "OK  " : "TOO OLD, need 24 or newer  ") + v + "   (" + node + ")";
                lnkNode.Visible = !ok;
            }
        }

        void RefreshStatus()
        {
            if (stMongo == null) return;
            stMongo.Text = Cfg.ExternalMongo ? "connection string: " + Cfg.Mask(Cfg.MongoUri) : (Alive(mongoProc) ? "running on port " + Cfg.MongoPort : "stopped");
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
                d.Title = "Pick mongod.exe (or cancel and choose the extracted folder)";
                d.Filter = "mongod.exe|mongod.exe";
                if (d.ShowDialog(this) == DialogResult.OK) { txtMongod.Text = d.FileName; rbLocal.Checked = true; return; }
            }
            using (FolderBrowserDialog f = new FolderBrowserDialog())
            {
                f.Description = "Folder that contains (or whose subfolders contain) mongod.exe, for example the extracted ZIP";
                if (f.ShowDialog(this) == DialogResult.OK) { txtMongod.Text = f.SelectedPath; rbLocal.Checked = true; }
            }
        }

        void BrowseNode()
        {
            using (OpenFileDialog d = new OpenFileDialog())
            {
                d.Filter = "node.exe|node.exe";
                if (d.ShowDialog(this) == DialogResult.OK) { Cfg.Set("NodePath", d.FileName); RefreshSetup(); }
            }
        }

        // Builds the final connection string from the text box and the optional user name and password.
        string BuildUri(out string problem)
        {
            problem = null;
            string uri = txtUri.Text.Trim();
            Match m = Regex.Match(uri, @"^(mongodb(?:\+srv)?://)([^/?]*)(?:/([^?]*))?(\?.*)?$");
            if (!m.Success) { problem = "The connection string must start with mongodb:// or mongodb+srv://"; return null; }
            string host = m.Groups[2].Value;
            string user = txtDbUser.Text.Trim();
            if (user.Length > 0)
            {
                if (host.IndexOf('@') >= 0) { problem = "The connection string already contains a user name; clear the User name box."; return null; }
                host = Uri.EscapeDataString(user) + ":" + Uri.EscapeDataString(txtDbPass.Text) + "@" + host;
            }
            if (host.Length == 0 || host.EndsWith("@")) { problem = "The connection string has no server address."; return null; }
            string db = m.Groups[3].Value.Length > 0 ? m.Groups[3].Value : "krg";
            return m.Groups[1].Value + host + "/" + db + m.Groups[4].Value;
        }

        bool SaveMongo()
        {
            if (rbUri.Checked)
            {
                string problem;
                string uri = BuildUri(out problem);
                if (uri == null) { MessageBox.Show(problem, Text); return false; }
                Cfg.Set("MongoUri", uri);
                Cfg.Set("MongoMode", "uri");
                txtUri.Text = Cfg.Mask(uri); txtDbUser.Text = ""; txtDbPass.Text = "";
            }
            else
            {
                string p = txtMongod.Text.Trim();
                if (p.Length > 0)
                {
                    string found = Tools.MongodIn(p);
                    if (found == null) { MessageBox.Show("mongod.exe was not found in:\n" + p, Text); return false; }
                    Cfg.Set("MongodPath", found);
                    txtMongod.Text = found;
                }
                Cfg.Set("MongoMode", "local");
            }
            RefreshSetup();
            RefreshStatus();
            return true;
        }

        void SaveMongoClick()
        {
            if (SaveMongo()) Log("MongoDB settings saved (" + (Cfg.ExternalMongo ? "connection string " + Cfg.Mask(Cfg.MongoUri) : "local mongod.exe") + ").");
        }

        void TestConnectionClick()
        {
            // The box may already hold a saved (masked) string: test the saved one in that case.
            string uri;
            if (txtUri.Text.Contains(":***@") && Cfg.Get("MongoUri", "").Length > 0) uri = Cfg.Get("MongoUri", "");
            else { string problem; uri = BuildUri(out problem); if (uri == null) { MessageBox.Show(problem, Text); return; } }
            Bg("Test connection", delegate
            {
                RequireApp();
                Log("Testing " + Cfg.Mask(uri) + " ...");
                Dictionary<string, string> extra = new Dictionary<string, string>();
                extra["MONGODB_URI"] = uri;
                ExecResult r = Node("check-mongo.cjs", Cfg.ApiDir, extra);
                string msg = r.Output.Trim();
                Log(msg);
                UI(delegate { MessageBox.Show(msg, Text, MessageBoxButtons.OK, r.Code == 0 ? MessageBoxIcon.Information : MessageBoxIcon.Warning); });
            });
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
                throw Fail("The app folder is missing next to this program. Install it with NSInvoice-Setup.exe, or run scripts\\prepare-app.ps1 and build the project again.");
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
            if (mongod == null) throw Fail("mongod.exe was not found. On the Setup tab choose mongod.exe (or the extracted ZIP folder), or switch to a connection string, then press Save.");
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
}
