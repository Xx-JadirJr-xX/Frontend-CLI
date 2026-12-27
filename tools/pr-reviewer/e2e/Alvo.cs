// A small program for `windows-driver.mjs` to use, with what may go wrong in a real one.
using System;
using System.Drawing;
using System.IO;
using System.Windows.Forms;

class Alvo : Form {
  Alvo() {
    Text = "Alvo do motorista";
    ClientSize = new Size(520, 320);
    BackColor = Color.White;
    var name = new TextBox { Left = 20, Top = 20, Width = 300, AccessibleName = "Nome" };
    var told = new Label { Left = 20, Top = 100, Width = 460, Height = 30, Text = "Esperando" };
    var pale = new Label { Left = 20, Top = 150, Width = 200, Height = 30, Text = "Texto claro", ForeColor = Color.FromArgb(200, 200, 200) };
    var save = new Button { Left = 20, Top = 55, Width = 120, Height = 32, Text = "Salvar" };
    var crash = new Button { Left = 160, Top = 55, Width = 120, Height = 32, Text = "Quebrar" };
    var off = new Button { Left = 300, Top = 55, Width = 120, Height = 32, Text = "Desligado", Enabled = false };
    save.Click += (s, e) => {
      told.Text = "Salvo: " + name.Text;
      var folder = Path.Combine(Environment.GetEnvironmentVariable("APPDATA"), "Alvo");
      Directory.CreateDirectory(folder);
      File.WriteAllText(Path.Combine(folder, "nome.txt"), name.Text);
    };
    crash.Click += (s, e) => { Console.Error.WriteLine("Unhandled Exception: falha planejada"); Environment.Exit(7); };
    KeyPreview = true;
    KeyDown += (s, e) => { if (e.KeyCode == Keys.F5) told.Text = "Recarregado"; };
    Controls.AddRange(new Control[] { name, save, crash, off, told, pale });
  }
  /// <summary>Tells what it has and draws nothing, as WPF does with the screen off.</summary>
  class Mudo : Button { protected override void OnPaint(PaintEventArgs e) { e.Graphics.Clear(Color.White); } }
  [STAThread]
  static void Main(string[] args) {
    Application.EnableVisualStyles();
    if (args.Length == 0) { Application.Run(new Alvo()); return; }
    var blank = new Form { Text = "Alvo apagado", ClientSize = new Size(400, 200), BackColor = Color.White };
    blank.Controls.AddRange(new Control[] { new Mudo { Left = 20, Top = 20, Width = 120, Text = "Salvar" }, new Mudo { Left = 20, Top = 80, Width = 120, Text = "Cancelar" } });
    Application.Run(blank);
  }
}
