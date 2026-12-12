using System;
using System.Diagnostics;
using System.IO;
using System.Security.Principal;
using System.Text;
using System.Windows.Forms;

namespace NSInvoiceManager
{
    // Started by "NSInvoiceManager.exe /uninstall" (the entry in Windows' installed apps list).
    // A program cannot delete itself while it runs, so a small script does the removal after this process exits.
    static class Uninstaller
    {
        public static void Run(string[] args)
        {
            const string title = "NS Invoice Manager";
            // Scripted removal: /uninstall /silent [/wipe]  (/wipe also deletes data and the extracted MongoDB)
            bool silent = Array.IndexOf(args, "/silent") >= 0;
            if (!silent && MessageBox.Show("Remove NS Invoice Manager from this PC?", title, MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return;
            bool wipe = silent ? Array.IndexOf(args, "/wipe") >= 0 : MessageBox.Show("Also delete the data folder (database, license, uploads, settings) and the extracted MongoDB?\n\nChoose No to keep them.",
                title, MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) == DialogResult.Yes;

            string root = Cfg.AppDir;
            string sid = "*" + WindowsIdentity.GetCurrent().User.Value;
            string desktop = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "NS Invoice Manager.lnk");
            string menuDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "NS Invoice Manager");

            StringBuilder b = new StringBuilder();
            b.AppendLine("@echo off");
            b.AppendLine("ping 127.0.0.1 -n 4 >nul");
            b.AppendLine("icacls \"" + root + "\\app\" /remove:d " + sid + " /T /C /Q >nul 2>&1");
            b.AppendLine("attrib -r -s -h \"" + root + "\\app\\*\" /s /d >nul 2>&1");
            b.AppendLine("attrib -s -h \"" + root + "\\app\" >nul 2>&1");
            b.AppendLine("rd /s /q \"" + root + "\\app\"");
            if (wipe)
            {
                b.AppendLine("rd /s /q \"" + root + "\\data\"");
                b.AppendLine("rd /s /q \"" + root + "\\mongodb\"");
            }
            b.AppendLine("del /f /q \"" + root + "\\NSInvoiceManager.exe\" \"" + root + "\\NSInvoiceManager.exe.config\" \"" + root + "\\README-deployment.md\"");
            b.AppendLine("del /f /q \"" + desktop + "\"");
            b.AppendLine("rd /s /q \"" + menuDir + "\"");
            b.AppendLine("reg delete \"HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\NSInvoiceManager\" /f >nul 2>&1");
            b.AppendLine("rd \"" + root + "\" 2>nul");
            b.AppendLine("del /f /q \"%~f0\"");

            string bat = Path.Combine(Path.GetTempPath(), "ns-uninstall-" + Guid.NewGuid().ToString("N") + ".cmd");
            File.WriteAllText(bat, b.ToString(), Encoding.Default);
            ProcessStartInfo psi = new ProcessStartInfo("cmd.exe", "/c \"" + bat + "\"");
            psi.CreateNoWindow = true;
            psi.UseShellExecute = false;
            Process.Start(psi);
        }
    }
}
