using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Security.Principal;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace NSInvoiceSetup
{
    static class Program
    {
        [STAThread]
        static int Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            // Silent install for scripted roll-outs:
            //   NSInvoice-Setup.exe /silent /dir=D:\NSInvoice [/mongozip=C:\x\mongodb.zip | /uri=mongodb://...]
            // Result code 0 = installed; details in %TEMP%\ns-setup.log.
            foreach (string a in args)
                if (a.ToLowerInvariant() == "/silent") return new SetupForm().Silent(args);
            Application.Run(new SetupForm());
            return 0;
        }
    }

    // Keeps the program files (app\) hidden and read-only, and lifts that again for an update.
    // The deny rule (no write, no new files, no attribute changes; reading is untouched) plus read-only files stop edits by
    // accident; the Windows user who installed can still undo it. Do not deny DELETE: Node then cannot open the files.
    static class Guard
    {
        static string Sid { get { return "*" + WindowsIdentity.GetCurrent().User.Value; } }

        public static void Run(string file, string args)
        {
            ProcessStartInfo psi = new ProcessStartInfo(file, args);
            psi.CreateNoWindow = true;
            psi.UseShellExecute = false;
            using (Process p = Process.Start(psi)) p.WaitForExit();
        }

        public static void Lock(string app)
        {
            foreach (string f in Directory.GetFiles(Setup.Long(app), "*", SearchOption.AllDirectories))
            {
                FileAttributes a = File.GetAttributes(f);
                if ((a & FileAttributes.ReadOnly) == 0) File.SetAttributes(f, a | FileAttributes.ReadOnly);
            }
            // Next.js keeps an image cache inside its folder at run time: that one folder stays writable.
            string cache = Path.Combine(app, "web\\web\\.next\\cache");
            Directory.CreateDirectory(Setup.Long(cache));
            File.SetAttributes(Setup.Long(app), FileAttributes.Directory | FileAttributes.Hidden | FileAttributes.System);
            Run("icacls.exe", "\"" + app + "\" /deny " + Sid + ":(OI)(CI)(WD,AD,DC,WA,WEA) /C /Q");
            Run("icacls.exe", "\"" + cache + "\" /inheritance:d /C /Q");
            Run("icacls.exe", "\"" + cache + "\" /remove:d " + Sid + " /C /Q");
        }

        public static void Unlock(string app)
        {
            if (!Directory.Exists(app)) return;
            Run("icacls.exe", "\"" + app + "\" /remove:d " + Sid + " /T /C /Q");
            Run("cmd.exe", "/c attrib -r -s -h \"" + app + "\\*\" /s /d");
            Run("cmd.exe", "/c attrib -s -h \"" + app + "\"");
        }
    }

    static class Setup
    {
        public const string MutexName = "NSInvoiceManager.SingleInstance";

        public static string Long(string p) { return p.StartsWith(@"\\?\") ? p : @"\\?\" + p; }

        // Reads and writes data\settings.ini in the same simple key=value form the manager uses.
        public static Dictionary<string, string> ReadIni(string file)
        {
            Dictionary<string, string> d = new Dictionary<string, string>();
            if (File.Exists(file))
                foreach (string line in File.ReadAllLines(file))
                {
                    int i = line.IndexOf('=');
                    if (i > 0) d[line.Substring(0, i).Trim()] = line.Substring(i + 1).Trim();
                }
            return d;
        }

        public static void WriteIni(string file, Dictionary<string, string> d)
        {
            List<string> lines = new List<string>();
            lines.Add("; NS Invoice Manager settings. JwtSecret signs sign-in tokens and the connection string may hold a password: keep this file private.");
            foreach (KeyValuePair<string, string> kv in d) lines.Add(kv.Key + "=" + kv.Value);
            File.WriteAllLines(file, lines.ToArray());
        }

        public static bool ManagerRunning()
        {
            Mutex m;
            if (Mutex.TryOpenExisting(MutexName, out m)) { m.Dispose(); return true; }
            return false;
        }

        // Extracts every entry whose path starts with prefix ("" = all) below root; reports progress as 0..1.
        public static void Extract(ZipArchive z, string root, Action<double> progress)
        {
            string rootFull = Path.GetFullPath(root).TrimEnd('\\') + "\\";
            int n = z.Entries.Count, i = 0;
            foreach (ZipArchiveEntry e in z.Entries)
            {
                i++;
                if (e.FullName.EndsWith("/") || e.FullName.EndsWith("\\")) continue;
                string dest = Path.GetFullPath(Path.Combine(root, e.FullName.Replace('/', '\\')));
                if (!dest.StartsWith(rootFull, StringComparison.OrdinalIgnoreCase)) continue; // never write outside the folder
                Directory.CreateDirectory(Long(Path.GetDirectoryName(dest)));
                e.ExtractToFile(Long(dest), true);
                if (i % 100 == 0) progress((double)i / n);
            }
            progress(1.0);
        }

        public static string FindMongod(string folder)
        {
            string[] hits = Directory.GetFiles(Long(folder), "mongod.exe", SearchOption.AllDirectories);
            if (hits.Length == 0) return null;
            Array.Sort(hits, StringComparer.OrdinalIgnoreCase);
            string h = hits[hits.Length - 1];
            return h.StartsWith(@"\\?\") ? h.Substring(4) : h;
        }

        public static bool ZipHasMongod(string zipPath)
        {
            using (ZipArchive z = ZipFile.OpenRead(zipPath))
                foreach (ZipArchiveEntry e in z.Entries)
                    if (e.Name.Equals("mongod.exe", StringComparison.OrdinalIgnoreCase)) return true;
            return false;
        }

        public static void Shortcut(string lnk, string target, string workDir)
        {
            Type t = Type.GetTypeFromProgID("WScript.Shell");
            object shell = Activator.CreateInstance(t);
            object sc = t.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { lnk });
            Type st = sc.GetType();
            st.InvokeMember("TargetPath", BindingFlags.SetProperty, null, sc, new object[] { target });
            st.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, sc, new object[] { workDir });
            st.InvokeMember("IconLocation", BindingFlags.SetProperty, null, sc, new object[] { target + ",0" });
            st.InvokeMember("Description", BindingFlags.SetProperty, null, sc, new object[] { "NS Invoice Manager" });
            st.InvokeMember("Save", BindingFlags.InvokeMethod, null, sc, null);
        }
    }

    class SetupForm : Form
    {
        readonly Panel[] pages = new Panel[4];
        int page;
        Button btnBack, btnNext, btnCancel;
        Label header, lblStatus, lblDone;
        TextBox txtDir, txtZip, txtUri, txtUser, txtPass;
        RadioButton rbZip, rbUri, rbLater;
        ProgressBar bar;
        CheckBox chkStart;
        bool installing;
        string installedExe;

        public SetupForm()
        {
            Text = "NS Invoice Manager - Setup";
            ClientSize = new Size(660, 470);
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            Font = new Font("Segoe UI", 9f);

            header = new Label();
            header.Left = 20; header.Top = 14; header.Width = 620; header.Height = 30;
            header.Font = new Font("Segoe UI", 14f, FontStyle.Bold);
            Controls.Add(header);

            pages[0] = BuildFolderPage();
            pages[1] = BuildDatabasePage();
            pages[2] = BuildInstallPage();
            pages[3] = BuildDonePage();
            foreach (Panel p in pages) { p.Left = 20; p.Top = 56; p.Width = 620; p.Height = 350; Controls.Add(p); }

            btnBack = Btn("< Back", 330, delegate { Go(page - 1); });
            btnNext = Btn("Next >", 435, delegate { Next(); });
            btnCancel = Btn("Cancel", 540, delegate { Close(); });
            Go(0);
            FormClosing += delegate(object s, FormClosingEventArgs e)
            {
                if (installing) { e.Cancel = true; MessageBox.Show("Please wait until the installation has finished.", Text); }
            };
        }

        Button Btn(string text, int x, EventHandler click)
        {
            Button b = new Button();
            b.Text = text; b.Left = x; b.Top = 420; b.Width = 100; b.Height = 32;
            b.Click += click;
            Controls.Add(b);
            return b;
        }

        static Label Lbl(Control parent, string text, int x, int y, int w, int h)
        {
            Label l = new Label();
            l.Text = text; l.Left = x; l.Top = y; l.Width = w; l.Height = h;
            parent.Controls.Add(l);
            return l;
        }

        // ------------------------------------------------------------ pages
        Panel BuildFolderPage()
        {
            Panel p = new Panel();
            Lbl(p, "Choose where to install. Any drive works, for example D:\\NSInvoice. The setup creates the folder and puts the program (app) and your information (data) in separate sub folders.", 0, 8, 610, 44);
            Lbl(p, "Install folder", 0, 70, 120, 20);
            txtDir = new TextBox(); txtDir.Left = 0; txtDir.Top = 92; txtDir.Width = 500; txtDir.Text = "C:\\NSInvoice"; p.Controls.Add(txtDir);
            Button b = new Button(); b.Text = "Browse..."; b.Left = 510; b.Top = 90; b.Width = 100; b.Height = 27;
            b.Click += delegate
            {
                using (FolderBrowserDialog f = new FolderBrowserDialog())
                {
                    f.Description = "Pick the drive or folder that will contain the NSInvoice folder";
                    if (f.ShowDialog(this) == DialogResult.OK)
                        txtDir.Text = Path.Combine(f.SelectedPath, "NSInvoice");
                }
            };
            p.Controls.Add(b);
            Lbl(p, "Install an update over an earlier version: choose the same folder. Your data folder is kept.", 0, 130, 610, 20);
            Lbl(p, "Needs Node.js 24 or newer on this PC (the manager checks it and shows the download link).", 0, 156, 610, 20);
            return p;
        }

        Panel BuildDatabasePage()
        {
            Panel p = new Panel();
            Lbl(p, "How should the site reach MongoDB?", 0, 4, 610, 20);

            rbZip = new RadioButton(); rbZip.Text = "I have a MongoDB ZIP: extract it into the install folder"; rbZip.Left = 0; rbZip.Top = 34; rbZip.Width = 600; p.Controls.Add(rbZip);
            txtZip = new TextBox(); txtZip.Left = 24; txtZip.Top = 60; txtZip.Width = 476; p.Controls.Add(txtZip);
            Button bz = new Button(); bz.Text = "Browse..."; bz.Left = 510; bz.Top = 58; bz.Width = 100; bz.Height = 27;
            bz.Click += delegate
            {
                using (OpenFileDialog d = new OpenFileDialog())
                {
                    d.Filter = "MongoDB ZIP|*.zip";
                    if (d.ShowDialog(this) == DialogResult.OK) { txtZip.Text = d.FileName; rbZip.Checked = true; }
                }
            };
            p.Controls.Add(bz);

            rbUri = new RadioButton(); rbUri.Text = "Use a connection string (a MongoDB on your network, or Atlas)"; rbUri.Left = 0; rbUri.Top = 100; rbUri.Width = 600; p.Controls.Add(rbUri);
            txtUri = new TextBox(); txtUri.Left = 24; txtUri.Top = 126; txtUri.Width = 586; p.Controls.Add(txtUri);
            Lbl(p, "User name (optional)", 24, 158, 130, 20);
            txtUser = new TextBox(); txtUser.Left = 160; txtUser.Top = 155; txtUser.Width = 150; p.Controls.Add(txtUser);
            Lbl(p, "Password", 325, 158, 70, 20);
            txtPass = new TextBox(); txtPass.Left = 400; txtPass.Top = 155; txtPass.Width = 150; txtPass.UseSystemPasswordChar = true; p.Controls.Add(txtPass);
            Lbl(p, "Atlas: Connect > Drivers, copy the mongodb+srv:// string. It must be a replica set.", 24, 182, 590, 20);

            rbLater = new RadioButton(); rbLater.Text = "Decide later (set it in the manager's Setup tab)"; rbLater.Left = 0; rbLater.Top = 222; rbLater.Width = 600; p.Controls.Add(rbLater);
            rbZip.Checked = true;
            return p;
        }

        Panel BuildInstallPage()
        {
            Panel p = new Panel();
            lblStatus = Lbl(p, "Ready to install.", 0, 20, 610, 24);
            bar = new ProgressBar(); bar.Left = 0; bar.Top = 56; bar.Width = 610; bar.Height = 24; bar.Maximum = 1000; p.Controls.Add(bar);
            Lbl(p, "This takes a minute or two: the web apps are about 17,000 small files.", 0, 100, 610, 20);
            return p;
        }

        Panel BuildDonePage()
        {
            Panel p = new Panel();
            lblDone = Lbl(p, "", 0, 10, 610, 150);
            chkStart = new CheckBox(); chkStart.Text = "Start NS Invoice Manager now"; chkStart.Checked = true; chkStart.Left = 0; chkStart.Top = 180; chkStart.Width = 400; p.Controls.Add(chkStart);
            return p;
        }

        // ------------------------------------------------------------ navigation
        void Go(int n)
        {
            page = n;
            for (int i = 0; i < pages.Length; i++) pages[i].Visible = i == n;
            string[] titles = { "Where to install", "MongoDB", "Installing", "Finished" };
            header.Text = titles[n];
            btnBack.Visible = n == 1;
            btnNext.Text = n == 1 ? "Install" : (n == 3 ? "Finish" : "Next >");
            btnNext.Visible = n != 2;
            btnCancel.Visible = n < 2;
        }

        void Next()
        {
            if (page == 0) { if (ValidateFolder()) Go(1); }
            else if (page == 1) { if (ValidateDatabase()) { Go(2); StartInstall(); } }
            else if (page == 3)
            {
                if (chkStart.Checked && installedExe != null && File.Exists(installedExe))
                    Process.Start(new ProcessStartInfo(installedExe) { WorkingDirectory = Path.GetDirectoryName(installedExe) });
                Close();
            }
        }

        string Dir { get { return txtDir.Text.Trim().Trim('"').TrimEnd('\\'); } }

        bool ValidateFolder()
        {
            string d = Dir;
            if (d.Length < 4 || !Path.IsPathRooted(d) || d.StartsWith("\\\\"))
            {
                MessageBox.Show("Enter a full path that starts with a drive letter, for example D:\\NSInvoice.", Text);
                return false;
            }
            try
            {
                if (!Directory.Exists(Path.GetPathRoot(d))) { MessageBox.Show("That drive was not found.", Text); return false; }
                Directory.CreateDirectory(d);
                string probe = Path.Combine(d, ".write-test");
                File.WriteAllText(probe, "x");
                File.Delete(probe);
            }
            catch (Exception ex)
            {
                MessageBox.Show("This folder cannot be used (needs write permission):\n" + ex.Message, Text);
                return false;
            }
            if (d.Length > 60 && MessageBox.Show("This path is long. The web app has deep folders and Windows may struggle.\nContinue anyway?", Text, MessageBoxButtons.YesNo) != DialogResult.Yes) return false;
            return true;
        }

        // Builds the final connection string from the box and the optional user name and password.
        string BuildUri(out string problem)
        {
            problem = null;
            Match m = Regex.Match(txtUri.Text.Trim(), @"^(mongodb(?:\+srv)?://)([^/?]*)(?:/([^?]*))?(\?.*)?$");
            if (!m.Success) { problem = "The connection string must start with mongodb:// or mongodb+srv://"; return null; }
            string host = m.Groups[2].Value;
            string user = txtUser.Text.Trim();
            if (user.Length > 0)
            {
                if (host.IndexOf('@') >= 0) { problem = "The connection string already has a user name; clear the User name box."; return null; }
                host = Uri.EscapeDataString(user) + ":" + Uri.EscapeDataString(txtPass.Text) + "@" + host;
            }
            if (host.Length == 0 || host.EndsWith("@")) { problem = "The connection string has no server address."; return null; }
            string db = m.Groups[3].Value.Length > 0 ? m.Groups[3].Value : "krg";
            return m.Groups[1].Value + host + "/" + db + m.Groups[4].Value;
        }

        string uriToSave;

        bool ValidateDatabase()
        {
            uriToSave = null;
            if (rbZip.Checked)
            {
                string z = txtZip.Text.Trim().Trim('"');
                if (!File.Exists(z) || !z.EndsWith(".zip", StringComparison.OrdinalIgnoreCase)) { MessageBox.Show("Choose the MongoDB .zip file.", Text); return false; }
                try { if (!Setup.ZipHasMongod(z)) { MessageBox.Show("That ZIP does not contain mongod.exe. Use the MongoDB Community Server ZIP for Windows.", Text); return false; } }
                catch (Exception ex) { MessageBox.Show("Cannot read that ZIP:\n" + ex.Message, Text); return false; }
            }
            else if (rbUri.Checked)
            {
                string problem;
                uriToSave = BuildUri(out problem);
                if (uriToSave == null) { MessageBox.Show(problem, Text); return false; }
            }
            if (Setup.ManagerRunning())
            {
                MessageBox.Show("NS Invoice Manager is open. Close it (it stops the site) and press Install again.", Text);
                return false;
            }
            return true;
        }

        static string Arg(string[] args, string name)
        {
            foreach (string a in args)
                if (a.StartsWith("/" + name + "=", StringComparison.OrdinalIgnoreCase)) return a.Substring(name.Length + 2).Trim('"');
            return null;
        }

        public int Silent(string[] args)
        {
            string log = Path.Combine(Path.GetTempPath(), "ns-setup.log");
            try
            {
                string dir = (Arg(args, "dir") ?? "C:\\NSInvoice").TrimEnd('\\');
                string zip = Arg(args, "mongozip");
                string uri = Arg(args, "uri");
                if (zip != null && !Setup.ZipHasMongod(zip)) throw new InvalidOperationException("The ZIP has no mongod.exe.");
                if (uri != null) { txtUri.Text = uri; string problem; uri = BuildUri(out problem); if (uri == null) throw new InvalidOperationException(problem); }
                if (Setup.ManagerRunning()) throw new InvalidOperationException("NS Invoice Manager is open: close it first.");
                silent = true;
                DoInstall(dir, zip, uri);
                File.WriteAllText(log, "OK " + dir);
                return 0;
            }
            catch (Exception ex) { File.WriteAllText(log, "FAILED: " + ex.Message); return 1; }
        }

        bool silent;

        // ------------------------------------------------------------ the installation
        void Status(string text, double fraction)
        {
            if (silent) return;
            BeginInvoke((MethodInvoker)delegate { lblStatus.Text = text; if (fraction >= 0) bar.Value = (int)Math.Max(0, Math.Min(1000, fraction * 1000)); });
        }

        void StartInstall()
        {
            installing = true;
            bool useZip = rbZip.Checked;
            string zip = txtZip.Text.Trim().Trim('"');
            string dir = Dir;
            string uri = uriToSave;
            ThreadPool.QueueUserWorkItem(delegate
            {
                string error = null;
                try { DoInstall(dir, useZip ? zip : null, uri); }
                catch (Exception ex) { error = ex.Message; }
                BeginInvoke((MethodInvoker)delegate
                {
                    installing = false;
                    if (error != null)
                    {
                        MessageBox.Show("The installation failed:\n\n" + error, Text, MessageBoxButtons.OK, MessageBoxIcon.Error);
                        Go(1);
                        return;
                    }
                    lblDone.Text = "NS Invoice Manager is installed in:\n" + dir + "\n\n" +
                        "  app     the program (hidden and locked against edits)\n" +
                        "  data    your database, license, settings and uploads\n\n" +
                        "Shortcuts were added to the Start menu and the Desktop.\n" +
                        "Next, in the manager: License tab (create the license), then Run > Start site. First sign-in: admin / admin.";
                    Go(3);
                });
            });
        }

        void DoInstall(string root, string mongoZip, string uri)
        {
            string app = Path.Combine(root, "app");
            string data = Path.Combine(root, "data");
            Status("Preparing the folder ...", 0);
            Directory.CreateDirectory(root);
            Directory.CreateDirectory(data);

            if (Directory.Exists(app))
            {
                Status("Removing the old program files ...", 0);
                Guard.Unlock(app);
                Directory.Delete(Setup.Long(app), true);
            }

            Status("Copying the program and the web apps ...", 0);
            using (Stream rs = Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip"))
            using (ZipArchive z = new ZipArchive(rs, ZipArchiveMode.Read))
                Setup.Extract(z, root, delegate(double f) { Status("Copying the program and the web apps ...", f * (mongoZip != null ? 0.7 : 0.95)); });
            installedExe = Path.Combine(root, "NSInvoiceManager.exe");
            if (!File.Exists(installedExe)) throw new InvalidOperationException("The installer package is damaged (NSInvoiceManager.exe is missing).");

            string ini = Path.Combine(data, "settings.ini");
            Dictionary<string, string> cfg = Setup.ReadIni(ini);

            if (mongoZip != null)
            {
                string mongoDir = Path.Combine(root, "mongodb");
                if (Directory.Exists(mongoDir)) Directory.Delete(Setup.Long(mongoDir), true);
                Status("Extracting MongoDB ...", 0.7);
                using (ZipArchive z = ZipFile.OpenRead(mongoZip))
                    Setup.Extract(z, mongoDir, delegate(double f) { Status("Extracting MongoDB ...", 0.7 + f * 0.25); });
                string mongod = Setup.FindMongod(mongoDir);
                if (mongod == null) throw new InvalidOperationException("mongod.exe was not found in the ZIP.");
                cfg["MongodPath"] = mongod;
                cfg["MongoMode"] = "local";
            }
            else if (uri != null)
            {
                cfg["MongoUri"] = uri;
                cfg["MongoMode"] = "uri";
            }
            if (mongoZip != null || uri != null) Setup.WriteIni(ini, cfg);

            Status("Protecting the program files ...", 0.95);
            Guard.Lock(app);

            Status("Creating shortcuts ...", 0.98);
            string menuDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "NS Invoice Manager");
            Directory.CreateDirectory(menuDir);
            Setup.Shortcut(Path.Combine(menuDir, "NS Invoice Manager.lnk"), installedExe, root);
            Setup.Shortcut(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "NS Invoice Manager.lnk"), installedExe, root);

            using (RegistryKey k = Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\NSInvoiceManager"))
            {
                k.SetValue("DisplayName", "NS Invoice Manager");
                k.SetValue("DisplayVersion", "1.0.0");
                k.SetValue("Publisher", "Namma Socials");
                k.SetValue("InstallLocation", root);
                k.SetValue("DisplayIcon", installedExe);
                k.SetValue("UninstallString", "\"" + installedExe + "\" /uninstall");
                k.SetValue("NoModify", 1, RegistryValueKind.DWord);
                k.SetValue("NoRepair", 1, RegistryValueKind.DWord);
            }
            Status("Done.", 1.0);
        }
    }
}
