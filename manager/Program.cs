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
    static class Program
    {
        [STAThread]
        static void Main(string[] args)
        {
            bool created;
            using (Mutex m = new Mutex(true, "NSInvoiceManager.SingleInstance", out created))
            {
                if (!created) { MessageBox.Show("NS Invoice Manager is already open.", "NS Invoice Manager"); return; }
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                try { Cfg.Load(); }
                catch (Exception ex) { MessageBox.Show("Cannot write to " + Cfg.DataDir + ":\n" + ex.Message + "\n\nMove the folder somewhere you can write to.", "NS Invoice Manager"); return; }
                if (args.Length > 0 && args[0].ToLowerInvariant() == "/uninstall") { Uninstaller.Run(args); return; }
                Application.Run(new MainForm());
            }
        }
    }
}
