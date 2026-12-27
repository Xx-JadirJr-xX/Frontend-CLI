// The prototype of this folder made as a program of Windows, right or with defects: Loja.exe wpf|forms [defeitos]
using System;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using Forms = System.Windows.Forms;
using Draw = System.Drawing;

static class Loja {
  static bool wrong;
  static Brush Ink(string color) { return (Brush)new BrushConverter().ConvertFromString(color); }

  [STAThread]
  static void Main(string[] args) {
    wrong = Array.IndexOf(args, "defeitos") >= 0;
    if (Array.IndexOf(args, "apagada") >= 0) Forms.Application.Run(new Apagada());
    else if (Array.IndexOf(args, "forms") >= 0) {
      Forms.Application.EnableVisualStyles();
      Forms.Application.Run(new Janela(wrong));
    } else new Application().Run(Wpf());
  }

  static T At<T>(Canvas canvas, double x, double y, T element) where T : UIElement {
    Canvas.SetLeft(element, x);
    Canvas.SetTop(element, y);
    canvas.Children.Add(element);
    return element;
  }
  static TextBlock Text(string text, double size = 14, string color = "#1C2029", int weight = 400) {
    return new TextBlock { Text = text, FontSize = size, Foreground = Ink(color), FontWeight = FontWeight.FromOpenTypeWeight(weight) };
  }
  static Border Line(double width) { return new Border { Width = width, Height = 1, Background = Ink("#D9DCE4") }; }

  /// <summary>A button with nothing of what Windows would draw by itself.</summary>
  static Button Plain(string text, string background, double width, double height) {
    var border = new FrameworkElementFactory(typeof(Border));
    border.SetValue(Border.BackgroundProperty, Ink(background));
    var content = new FrameworkElementFactory(typeof(ContentPresenter));
    content.SetValue(FrameworkElement.HorizontalAlignmentProperty, HorizontalAlignment.Center);
    content.SetValue(FrameworkElement.VerticalAlignmentProperty, VerticalAlignment.Center);
    border.AppendChild(content);
    return new Button { Content = text, Width = width, Height = height, Foreground = Brushes.White, FontSize = 14, FontWeight = FontWeights.SemiBold, Template = new ControlTemplate(typeof(Button)) { VisualTree = border } };
  }

  static Window Wpf() {
    var page = new Canvas { Background = Ink("#F3F4F7"), UseLayoutRounding = true, SnapsToDevicePixels = true };
    TextOptions.SetTextFormattingMode(page, TextFormattingMode.Ideal);
    At(page, 0, 0, new Border { Width = 3000, Height = 56, Background = Brushes.White, BorderBrush = Ink("#D9DCE4"), BorderThickness = new Thickness(0, 0, 0, 1) });
    At(page, 24, 14, Text("Pedidos", wrong ? 24 : 20, "#1C2029", 600));
    var add = At(page, 556, 10, Plain("Novo pedido", wrong ? "#2563EB" : "#4F46E5", 140, 36));
    At(page, 24, wrong ? 92 : 80, new Border { Width = 672, Height = 320, Background = Brushes.White, BorderBrush = Ink("#D9DCE4"), BorderThickness = new Thickness(1), CornerRadius = new CornerRadius(8) });
    var down = wrong ? 92 : 80;
    At(page, 48, down + 20, Text("Buscar cliente"));
    At(page, 48, down + 48, new TextBox { Name = "Busca", Text = "Maria", Width = 260, Height = 32, FontSize = 14, Foreground = Ink("#1C2029"), BorderBrush = Ink("#8A91A3"), Padding = new Thickness(5, 0, 5, 0), VerticalContentAlignment = VerticalAlignment.Center });
    At(page, 48, down + 112, Text("Ana e filhos"));
    At(page, 584, down + 112, Text("R$ 120,00", 14, "#1C2029", wrong ? 400 : 700));
    At(page, 48, down + 148, Line(624));
    At(page, 48, down + 164, Text("Bruno Lima"));
    At(page, 584, down + 164, Text("R$ 80,00", 14, "#1C2029", 700));
    if (!wrong) At(page, 48, down + 200, Line(624));
    At(page, 48, down + 216, Text(wrong ? "2 pedidos neste mês" : "2 pedidos nesta semana", 14, "#596073"));
    var mark = new Canvas { Width = 24, Height = 24, Background = Ink("#4F46E5") };
    At(mark, 6, 10, new Border { Width = 12, Height = 4, Background = Brushes.White });
    if (!wrong) At(page, 24, 440, mark);

    var window = new Window { Title = "Loja de exemplo", Content = page, Width = 800, Height = 600, ShowActivated = false, WindowStartupLocation = WindowStartupLocation.CenterScreen, FontFamily = new FontFamily("Segoe UI") };
    add.Click += delegate {
      var form = new Canvas { Background = Brushes.White };
      At(form, 16, 16, Text("Nome do cliente"));
      At(form, 16, 40, new TextBox { Width = 200, Height = 28 });
      At(form, 16, 76, new CheckBox { Content = "Entregar em casa" });
      At(form, 16, 104, new PasswordBox { Name = "Senha", Width = 200, Height = 28 });
      var close = At(form, 16, 144, Plain("Fechar", "#4F46E5", 100, 32));
      var dialog = new Window { Title = "Novo pedido", Content = form, Owner = window, Width = 260, Height = 230, WindowStartupLocation = WindowStartupLocation.CenterOwner, ShowInTaskbar = false, ResizeMode = ResizeMode.NoResize };
      close.Click += delegate { dialog.Close(); };
      dialog.ShowDialog();
    };
    return window;
  }
}

/// <summary>Tells what it has and draws nothing, as WPF does with the screen off.</summary>
class Apagada : Forms.Form {
  class Mudo : Forms.Button { protected override void OnPaint(Forms.PaintEventArgs e) { e.Graphics.Clear(Draw.Color.White); } }
  public Apagada() {
    Text = "Loja de exemplo";
    ClientSize = new Draw.Size(720, 480);
    BackColor = Draw.Color.White;
    Controls.AddRange(new Forms.Control[] { new Mudo { Text = "Novo pedido", Left = 556, Top = 10, Width = 140, Height = 36 }, new Mudo { Text = "Buscar cliente", Left = 48, Top = 100, Width = 140, Height = 36 } });
  }
  protected override bool ShowWithoutActivation { get { return true; } }
}

class Janela : Forms.Form {
  public Janela(bool wrong) {
    Text = "Loja de exemplo";
    ClientSize = new Draw.Size(720, 480);
    BackColor = Draw.ColorTranslator.FromHtml("#F3F4F7");
    ForeColor = Draw.ColorTranslator.FromHtml("#1C2029");
    Font = new Draw.Font("Segoe UI", 14, Draw.GraphicsUnit.Pixel);
    StartPosition = Forms.FormStartPosition.CenterScreen;
    var field = new Forms.TextBox { Text = "Maria", Left = 48, Top = 128, Width = 260, AccessibleName = "Buscar cliente" };
    var add = new Forms.Button { Text = "Novo pedido", Left = 556, Top = 10, Width = 140, Height = 36, FlatStyle = Forms.FlatStyle.Flat, BackColor = Draw.ColorTranslator.FromHtml(wrong ? "#2563EB" : "#4F46E5"), ForeColor = Draw.Color.White };
    add.FlatAppearance.BorderSize = 0;
    var said = new Forms.Label { Text = "Nenhum pedido novo", Left = 48, Top = 296, AutoSize = true };
    var list = new Forms.ComboBox { Left = 48, Top = 176, Width = 160, DropDownStyle = Forms.ComboBoxStyle.DropDownList, AccessibleName = "Situação" };
    list.Items.AddRange(new object[] { "Todos", "Abertos", "Entregues" });
    list.SelectedIndex = 0;
    // Its way of asking keeps whoever pressed the button waiting.
    add.Click += delegate { using (var dialog = new Forms.Form { Text = "Novo pedido", ClientSize = new Draw.Size(240, 120), StartPosition = Forms.FormStartPosition.CenterParent, ShowInTaskbar = false }) {
      var close = new Forms.Button { Text = "Confirmar", Left = 20, Top = 60, Width = 100, Height = 30, DialogResult = Forms.DialogResult.OK };
      dialog.Controls.Add(new Forms.Label { Text = "Criar o pedido?", Left = 20, Top = 20, AutoSize = true });
      dialog.Controls.Add(close);
      if (dialog.ShowDialog(this) == Forms.DialogResult.OK) said.Text = "Pedido criado";
    } };
    Controls.AddRange(new Forms.Control[] { new Forms.Label { Text = "Pedidos", Left = 21, Top = 14, AutoSize = true, Font = new Draw.Font("Segoe UI Semibold", 20, Draw.GraphicsUnit.Pixel) }, add, new Forms.Label { Text = "Buscar cliente", Left = 45, Top = 100, AutoSize = true }, field, list, said });
  }
  protected override bool ShowWithoutActivation { get { return true; } }
}
