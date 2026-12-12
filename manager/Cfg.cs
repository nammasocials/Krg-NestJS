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
    // ---------------------------------------------------------------- settings and paths
    static class Cfg
    {
        public static readonly string AppDir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
        // Next to the program when that folder can be written to; otherwise (for example installed under
        // Program Files) in the user's own application-data folder.
        public static readonly string DataDir = PickDataDir();
        public static readonly string ApiDir = Path.Combine(Path.Combine(AppDir, "app"), "api");
        public static readonly string WebDir = Path.Combine(Path.Combine(AppDir, "app"), "web");
        public static readonly string LogDir = Path.Combine(DataDir, "logs");
        public static readonly string LicenseFile = Path.Combine(DataDir, "license.lic");
        static readonly string IniFile = Path.Combine(DataDir, "settings.ini");
        static readonly Dictionary<string, string> Values = new Dictionary<string, string>();

        static string PickDataDir()
        {
            string beside = Path.Combine(AppDir, "data");
            try
            {
                Directory.CreateDirectory(beside);
                string probe = Path.Combine(beside, ".write-test");
                File.WriteAllText(probe, "x");
                File.Delete(probe);
                return beside;
            }
            catch (Exception)
            {
                return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "NSInvoiceManager\\data");
            }
        }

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
        // "local": the manager runs mongod.exe itself. "uri": use the connection string in MongoUri (local server or Atlas).
        public static bool ExternalMongo { get { return Get("MongoMode", "local") == "uri" && Get("MongoUri", "").Length > 0; } }
        public static string MongoUri
        {
            get { return ExternalMongo ? Get("MongoUri", "") : "mongodb://127.0.0.1:" + MongoPort + "/krg?replicaSet=rs0"; }
        }

        // The connection string with the password hidden, for screens and logs.
        public static string Mask(string uri)
        {
            return System.Text.RegularExpressions.Regex.Replace(uri, @"(://[^:/@]+):[^@]*@", "$1:***@");
        }
    }
}
