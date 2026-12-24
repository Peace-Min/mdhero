# Installs the app and drives it with the mouse and keyboard. The e2e suite runs
# in a browser with a fake backend, so it cannot cover the native parts.
#   pwsh tests/smoke/windows.ps1 <setup.exe> <output dir>
param([string]$Setup, [string]$Out)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing, UIAutomationClient, UIAutomationTypes
Add-Type -Namespace Win -Name Mouse -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
[DllImport("user32.dll")] public static extern void mouse_event(uint flags, int x, int y, uint data, UIntPtr extra);
[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string cls, string title);
[DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr window, uint msg, IntPtr w, IntPtr l);
[DllImport("user32.dll")] public static extern int GetMenuItemCount(IntPtr menu);
'@
$UIA = [System.Windows.Automation.AutomationElement]
$Descendants = [System.Windows.Automation.TreeScope]::Descendants
$All = [System.Windows.Automation.Condition]::TrueCondition

$Out = (New-Item -ItemType Directory -Force $Out).FullName
$file = Join-Path $Out 'notes.md'
# Windows line endings, which a save has to keep.
$rest = ("`n`n**굵은 글자** 확인`n`n달성률은 **100%**로`n`n| 표 |`n| --- |`n" + ((1..60 | ForEach-Object { "| $_ |" }) -join "`n") + "`n").Replace("`n", "`r`n")
[IO.File]::WriteAllText($file, "회의록$rest")

function Save-Screen($name) {
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $i = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  [System.Drawing.Graphics]::FromImage($i).CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
  $i.Save((Join-Path $Out $name))
}

function Find-Element($root, [string]$pattern, [string]$type = '*') {
  for ($n = 0; $n -lt 40; $n++) {
    foreach ($e in $root.FindAll($Descendants, $All)) {
      try {
        $c = $e.Current
        if ($c.Name -like $pattern -and $c.ControlType.ProgrammaticName -like "ControlType.$type" -and $c.BoundingRectangle.Width -gt 0) { return $e }
      } catch {}
    }
    Start-Sleep -Milliseconds 500
  }
  throw "not on screen: $pattern ($type)"
}

# The ARM runner opens a WSL update prompt over the app at some point.
function Close-Prompt {
  if ($env:CI) { Stop-Process -Name wsl -Force -ErrorAction SilentlyContinue }
}

function Invoke-Click($element, [switch]$Right) {
  Close-Prompt
  $r = $element.Current.BoundingRectangle
  [void][Win.Mouse]::SetCursorPos($r.X + [Math]::Min(40, $r.Width / 2), $r.Y + $r.Height / 2)
  Start-Sleep -Milliseconds 200
  $down, $up = if ($Right) { 8, 16 } else { 2, 4 }
  [Win.Mouse]::mouse_event($down, 0, 0, 0, [UIntPtr]::Zero)
  [Win.Mouse]::mouse_event($up, 0, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 800
}

function Send-Keys($keys) {
  Close-Prompt
  [System.Windows.Forms.SendKeys]::SendWait($keys)
  Start-Sleep -Milliseconds 800
}

$app = $null
try {
  # The ARM runner is left on the first-run privacy screen, which covers everything.
  # Closing it opens the Start menu.
  if ($env:CI -and (Get-Process WWAHost -ErrorAction SilentlyContinue)) {
    Stop-Process -Name WWAHost -Force
    Start-Sleep -Seconds 10
    Send-Keys '{ESC}'
  }
  Start-Process $Setup -ArgumentList '/S' -Wait
  $app = Start-Process "$env:LOCALAPPDATA\MDHero\mdhero.exe" -ArgumentList "`"$file`"" -PassThru
  while ($app.MainWindowHandle -eq [IntPtr]::Zero) { Start-Sleep -Milliseconds 500; $app.Refresh() }
  $window = $UIA::FromHandle($app.MainWindowHandle)

  Invoke-Click (Find-Element $window '한국어*')
  Invoke-Click (Find-Element $window '분할' 'Button')
  Invoke-Click (Find-Element $window '*' 'Edit')
  Send-Keys '^{HOME}'
  Invoke-Click (Find-Element $window '제목 1' 'Button')
  [void](Find-Element $window '100%' 'Text') # bold, so a text of its own without the asterisks
  Save-Screen 'split.png'
  Send-Keys '^s'
  $saved = [IO.File]::ReadAllText($file)
  if ($saved -ne "# 회의록$rest") { throw "saved text is wrong: $saved" }

  # Other windows pop up over the app on the ARM runner, and would close the menu.
  if ($env:RUNNER_ARCH -ne 'ARM64') {
    Invoke-Click (Find-Element $window '보기' 'Button')
    Invoke-Click (Find-Element $window '굵은 글자' 'Text') -Right
    Save-Screen 'context-menu.png'
    # The lookup menu is off by default, so only cut, copy and paste are left.
    $menu = [Win.Mouse]::SendMessage([Win.Mouse]::FindWindow('#32768', [NullString]::Value), 0x1E1, [IntPtr]::Zero, [IntPtr]::Zero) # MN_GETHMENU
    $count = [Win.Mouse]::GetMenuItemCount($menu)
    if ($count -ne 3) { throw "context menu has $count items" }
    Send-Keys '{ESC}'

    # Scrolling the editor down must never move the preview back up.
    Invoke-Click (Find-Element $window '분할' 'Button')
    $table = Find-Element $window '*' 'Table'
    $r = (Find-Element $window '*' 'Edit').Current.BoundingRectangle
    [void][Win.Mouse]::SetCursorPos($r.X + $r.Width / 2, $r.Y + $r.Height / 2)
    $ys = foreach ($n in 1..50) {
      [Win.Mouse]::mouse_event(0x800, 0, 0, [uint32]4294967276, [UIntPtr]::Zero) # wheel, -20
      Start-Sleep -Milliseconds 120
      $table.Current.BoundingRectangle.Y
    }
    Save-Screen 'scrolled.png'
    Write-Host "preview position: $($ys -join ' ')"
    $back = 1..49 | Where-Object { $ys[$_] -gt $ys[$_ - 1] + 1 }
    if ($back) { throw "the preview jumped back $(@($back).Count) times" }
    if ($ys[0] - $ys[-1] -lt 100) { throw 'the preview did not follow the editor' }

    # What is typed at the end has to show in the preview.
    Invoke-Click (Find-Element $window '*' 'Edit')
    Send-Keys '^{END}'
    Send-Keys '{ENTER}the last words'
    $typed = (Find-Element $window 'the last words' 'Text').Current.BoundingRectangle
    Save-Screen 'typed-at-end.png'
    $w = $window.Current.BoundingRectangle
    if ($typed.Bottom -gt $w.Bottom -or $typed.Top -lt $r.Top) { throw "the typed text is out of view: $typed in $w" }

    # For the eye: the same rows before and after a mode switch.
    Invoke-Click (Find-Element $window '보기' 'Button')
    [void][Win.Mouse]::SetCursorPos($w.X + $w.Width / 2, $w.Y + $w.Height / 2)
    foreach ($n in 1..10) { [Win.Mouse]::mouse_event(0x800, 0, 0, [uint32]4294967196, [UIntPtr]::Zero); Start-Sleep -Milliseconds 100 } # -100
    Start-Sleep -Seconds 1
    Save-Screen 'view.png'
    Invoke-Click (Find-Element $window '편집' 'Button')
    Save-Screen 'edit.png'
  }
  Write-Host 'smoke test passed'
} catch {
  Save-Screen 'failure.png'
  if ($window) {
    $window.FindAll($Descendants, $All) | ForEach-Object { "$($_.Current.ControlType.ProgrammaticName) | $($_.Current.Name)" } |
      Set-Content (Join-Path $Out 'elements.txt')
  }
  throw
} finally {
  if ($app) { Stop-Process -Id $app.Id -Force -ErrorAction SilentlyContinue }
}
