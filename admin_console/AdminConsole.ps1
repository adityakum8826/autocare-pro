# ==============================================================================
# AutoCare Pro — External 5-Tab UAC Master Admin Console (Single-Admin Edition)
# SRS FR-11:
#   Tab 1: Business, Bank & UPI QR Editor
#   Tab 2: Gmail, Invoicing & Sync Config
#   Tab 3: Master Admin Password Override & Lock Reset (PBKDF2-SHA256 200k)
#   Tab 4: 1-Click Local + Google Drive Backup / Restore / Wipe
#   Tab 5: Clean App Restart, backend.log Viewer & Port 8000 Health Check
# ==============================================================================

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

$AppName      = "AutoCarePro"
$ApiBase      = "http://127.0.0.1:8000"
$AppBaseDir   = Join-Path $env:APPDATA $AppName
$DataDir      = Join-Path $AppBaseDir "data"
$DbPath       = Join-Path $DataDir "autocare_pro.db"
$SecJsonPath  = Join-Path $DataDir "app_security.json"
$CloudPath    = Join-Path $DataDir "app_cloud_update_config.json"
$BackupsDir   = Join-Path $DataDir "backups"
$LogPath      = Join-Path $AppBaseDir "backend.log"

foreach ($d in @($AppBaseDir, $DataDir, $BackupsDir)) {
    if (-not (Test-Path $d)) { New-Item -ItemType Directory -Force -Path $d | Out-Null }
}

function New-Pbkdf2Hash {
    param([string]$Secret)
    $salt = New-Object byte[] 16
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($salt)
    $secretBytes = [System.Text.Encoding]::UTF8.GetBytes($Secret)
    $kdf = New-Object System.Security.Cryptography.Rfc2898DeriveBytes(
        $secretBytes,
        $salt,
        200000,
        [System.Security.Cryptography.HashAlgorithmName]::SHA256
    )
    $hashBytes = $kdf.GetBytes(32)
    $saltHex = ([System.BitConverter]::ToString($salt) -replace "-", "").ToLowerInvariant()
    $hashHex = ([System.BitConverter]::ToString($hashBytes) -replace "-", "").ToLowerInvariant()
    return "pbkdf2_sha256`$200000`$$saltHex`$$hashHex"
}

function New-RecoveryKey {
    $chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789".ToCharArray()
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $bytes = New-Object byte[] 16
    $rng.GetBytes($bytes)
    $raw = -join ($bytes | ForEach-Object { $chars[$_ % $chars.Length] })
    return "$($raw.Substring(0,4))-$($raw.Substring(4,4))-$($raw.Substring(8,4))-$($raw.Substring(12,4))"
}

function Detect-GoogleDriveBackups {
    foreach ($code in 68..90) {
        $drive = [char]$code
        $candidate = "${drive}:\My Drive"
        if (Test-Path $candidate) {
            return (Join-Path $candidate "$AppName Backups")
        }
    }
    return ""
}

function Get-CloudConfig {
    if (Test-Path $CloudPath) {
        try { return (Get-Content $CloudPath -Raw | ConvertFrom-Json) } catch {}
    }
    return [PSCustomObject]@{
        github_repo          = ""
        last_update_check    = $null
        google_drive_enabled = $false
        google_drive_folder  = ""
        auto_mirror_backups  = $false
        max_cloud_snapshots  = 20
    }
}

function Save-CloudConfig($cfg) {
    $utf8NoBom = [System.Text.UTF8Encoding]::new($false)
    [System.IO.File]::WriteAllText($CloudPath, ($cfg | ConvertTo-Json -Depth 4), $utf8NoBom)
}

function Invoke-LocalApi {
    param([string]$Method, [string]$Path, $Body = $null)
    $uri = "$ApiBase$Path"
    $params = @{ Method = $Method; Uri = $uri; TimeoutSec = 5 }
    if ($null -ne $Body) {
        $params["Body"] = ($Body | ConvertTo-Json -Depth 5)
        $params["ContentType"] = "application/json"
    }
    return Invoke-RestMethod @params
}

# --- Main Window ---
$form = New-Object System.Windows.Forms.Form
$form.Text = "AutoCare Pro — Master Admin Control Console (UAC Elevated)"
$form.Size = New-Object System.Drawing.Size(760, 560)
$form.StartPosition = "CenterScreen"
$form.FormBorderStyle = "FixedDialog"
$form.MaximizeBox = $false
$form.Font = New-Object System.Drawing.Font("Segoe UI", 9)

$tabs = New-Object System.Windows.Forms.TabControl
$tabs.Dock = "Fill"
$form.Controls.Add($tabs)

function Add-LabeledField($parent, $labelText, $y, [bool]$isPassword = $false) {
    $lbl = New-Object System.Windows.Forms.Label
    $lbl.Text = $labelText
    $lbl.Location = New-Object System.Drawing.Point(20, $y)
    $lbl.Size = New-Object System.Drawing.Size(210, 22)
    $parent.Controls.Add($lbl)

    $tb = New-Object System.Windows.Forms.TextBox
    $tb.Location = New-Object System.Drawing.Point(235, ($y - 2))
    $tb.Size = New-Object System.Drawing.Size(460, 24)
    if ($isPassword) { $tb.UseSystemPasswordChar = $true }
    $parent.Controls.Add($tb)
    return $tb
}

# ==============================================================================
# TAB 1: Business, Bank & UPI QR Editor
# ==============================================================================
$tab1 = New-Object System.Windows.Forms.TabPage("1. Business & Bank/QR")
$tabs.TabPages.Add($tab1)

$t1Shop   = Add-LabeledField $tab1 "Shop / Workshop Name:" 24
$t1Gstin  = Add-LabeledField $tab1 "Shop GSTIN:" 58
$t1State  = Add-LabeledField $tab1 "State Code (2-digit):" 92
$t1Phone  = Add-LabeledField $tab1 "Phone Number:" 126
$t1Addr   = Add-LabeledField $tab1 "Address:" 160
$t1Upi    = Add-LabeledField $tab1 "Shop UPI ID (Counter QR):" 194
$t1Bank   = Add-LabeledField $tab1 "Bank Name:" 228
$t1AccNo  = Add-LabeledField $tab1 "Account Number:" 262
$t1Ifsc   = Add-LabeledField $tab1 "IFSC Code:" 296

$t1LoadBtn = New-Object System.Windows.Forms.Button
$t1LoadBtn.Text = "Load from Running App"
$t1LoadBtn.Location = New-Object System.Drawing.Point(235, 345)
$t1LoadBtn.Size = New-Object System.Drawing.Size(220, 34)
$tab1.Controls.Add($t1LoadBtn)

$t1SaveBtn = New-Object System.Windows.Forms.Button
$t1SaveBtn.Text = "Save Business & Bank Profile"
$t1SaveBtn.Location = New-Object System.Drawing.Point(475, 345)
$t1SaveBtn.Size = New-Object System.Drawing.Size(220, 34)
$tab1.Controls.Add($t1SaveBtn)

$t1Hint = New-Object System.Windows.Forms.Label
$t1Hint.Text = "Note: Keep AutoCare Pro running (unlocked) when editing SQLite business settings via Port 8000."
$t1Hint.Location = New-Object System.Drawing.Point(20, 395)
$t1Hint.Size = New-Object System.Drawing.Size(690, 36)
$t1Hint.ForeColor = [System.Drawing.Color]::DimGray
$tab1.Controls.Add($t1Hint)

$t1LoadBtn.Add_Click({
    try {
        $s = Invoke-LocalApi "GET" "/settings"
        $t1Shop.Text  = $s.shop_name
        $t1Gstin.Text = $s.gstin
        $t1State.Text = $s.state_code
        $t1Phone.Text = $s.phone
        $t1Addr.Text  = $s.address
        $t1Upi.Text   = $s.upi_id
        $t1Bank.Text  = $s.bank_name
        $t1AccNo.Text = $s.account_number
        $t1Ifsc.Text  = $s.ifsc_code
        [System.Windows.Forms.MessageBox]::Show("Loaded current business settings.", "Success")
    } catch {
        [System.Windows.Forms.MessageBox]::Show("Could not reach API on Port 8000 (or App Lock is active): $_", "Error")
    }
})

$t1SaveBtn.Add_Click({
    try {
        Invoke-LocalApi "PUT" "/settings" @{
            shop_name      = $t1Shop.Text.Trim()
            gstin          = $t1Gstin.Text.Trim().ToUpper()
            state_code     = $t1State.Text.Trim()
            phone          = $t1Phone.Text.Trim()
            address        = $t1Addr.Text.Trim()
            upi_id         = $t1Upi.Text.Trim()
            bank_name      = $t1Bank.Text.Trim()
            account_number = $t1AccNo.Text.Trim()
            ifsc_code      = $t1Ifsc.Text.Trim().ToUpper()
        } | Out-Null
        [System.Windows.Forms.MessageBox]::Show("Business & Bank settings saved.", "Success")
    } catch {
        [System.Windows.Forms.MessageBox]::Show("Save failed: $_", "Error")
    }
})

# ==============================================================================
# TAB 2: Gmail, Invoicing & Cloud/Update Config
# ==============================================================================
$tab2 = New-Object System.Windows.Forms.TabPage("2. Gmail, Invoicing & Sync")
$tabs.TabPages.Add($tab2)

$t2Gmail   = Add-LabeledField $tab2 "Gmail Address (SMTP SSL):" 24
$t2AppPass = Add-LabeledField $tab2 "16-Char Google App Password:" 58 $true
$t2InvPfx  = Add-LabeledField $tab2 "Tax Invoice Prefix:" 92
$t2JcPfx   = Add-LabeledField $tab2 "Job Card Prefix:" 126
$t2Repo    = Add-LabeledField $tab2 "GitHub Releases Repo (owner/repo):" 175
$t2Drive   = Add-LabeledField $tab2 "Google Drive Backup Folder:" 209

$t2AutoMirror = New-Object System.Windows.Forms.CheckBox
$t2AutoMirror.Text = "Auto-mirror local backups to Google Drive (retains latest 20 snapshots)"
$t2AutoMirror.Location = New-Object System.Drawing.Point(235, 248)
$t2AutoMirror.Size = New-Object System.Drawing.Size(460, 24)
$tab2.Controls.Add($t2AutoMirror)

$t2SaveSyncBtn = New-Object System.Windows.Forms.Button
$t2SaveSyncBtn.Text = "Save Cloud/GitHub Config (Offline)"
$t2SaveSyncBtn.Location = New-Object System.Drawing.Point(235, 290)
$t2SaveSyncBtn.Size = New-Object System.Drawing.Size(220, 34)
$tab2.Controls.Add($t2SaveSyncBtn)

$t2SaveApiBtn = New-Object System.Windows.Forms.Button
$t2SaveApiBtn.Text = "Save Gmail & Prefixes (API)"
$t2SaveApiBtn.Location = New-Object System.Drawing.Point(475, 290)
$t2SaveApiBtn.Size = New-Object System.Drawing.Size(220, 34)
$tab2.Controls.Add($t2SaveApiBtn)

$cfgInit = Get-CloudConfig
$t2Repo.Text = [string]$cfgInit.github_repo
$t2Drive.Text = if ($cfgInit.google_drive_folder) { [string]$cfgInit.google_drive_folder } else { Detect-GoogleDriveBackups }
$t2AutoMirror.Checked = [bool]$cfgInit.auto_mirror_backups

$t2SaveSyncBtn.Add_Click({
    $cfg = Get-CloudConfig
    $cfg.github_repo = $t2Repo.Text.Trim()
    $cfg.google_drive_folder = $t2Drive.Text.Trim()
    $cfg.google_drive_enabled = [bool]($t2Drive.Text.Trim().Length -gt 0)
    $cfg.auto_mirror_backups = $t2AutoMirror.Checked
    Save-CloudConfig $cfg
    [System.Windows.Forms.MessageBox]::Show("Saved app_cloud_update_config.json cleanly.", "Saved")
})

$t2SaveApiBtn.Add_Click({
    try {
        $payload = @{}
        if ($t2Gmail.Text.Trim()) { $payload["gmail_address"] = $t2Gmail.Text.Trim() }
        if ($t2AppPass.Text.Trim()) { $payload["gmail_app_password"] = $t2AppPass.Text.Trim() }
        if ($t2InvPfx.Text.Trim()) { $payload["invoice_prefix"] = $t2InvPfx.Text.Trim() }
        if ($t2JcPfx.Text.Trim()) { $payload["job_card_prefix"] = $t2JcPfx.Text.Trim() }
        Invoke-LocalApi "PUT" "/settings" $payload | Out-Null
        $t2AppPass.Text = ""
        [System.Windows.Forms.MessageBox]::Show("Gmail SMTP & Invoice Prefixes saved.", "Saved")
    } catch {
        [System.Windows.Forms.MessageBox]::Show("API update failed: $_", "Error")
    }
})

# ==============================================================================
# TAB 3: Master Admin Password Override (Works Offline!)
# ==============================================================================
$tab3 = New-Object System.Windows.Forms.TabPage("3. Admin Password Reset")
$tabs.TabPages.Add($tab3)

$t3Info = New-Object System.Windows.Forms.Label
$t3Info.Text = "Emergency Offline Recovery: Override the Single-Admin password or disable App Lock directly in app_security.json using PBKDF2-HMAC-SHA256 (200,000 iterations)."
$t3Info.Location = New-Object System.Drawing.Point(20, 20)
$t3Info.Size = New-Object System.Drawing.Size(690, 40)
$tab3.Controls.Add($t3Info)

$t3NewPw = Add-LabeledField $tab3 "New Admin Password (min 4 chars):" 80 $true
$t3CfmPw = Add-LabeledField $tab3 "Confirm New Password:" 116 $true

$t3KeyOut = Add-LabeledField $tab3 "Generated 16-Char Recovery Key:" 168
$t3KeyOut.ReadOnly = $true

$t3ResetBtn = New-Object System.Windows.Forms.Button
$t3ResetBtn.Text = "Override Admin Password"
$t3ResetBtn.Location = New-Object System.Drawing.Point(235, 220)
$t3ResetBtn.Size = New-Object System.Drawing.Size(220, 36)
$tab3.Controls.Add($t3ResetBtn)

$t3DisableBtn = New-Object System.Windows.Forms.Button
$t3DisableBtn.Text = "Disable Startup App Lock"
$t3DisableBtn.Location = New-Object System.Drawing.Point(475, 220)
$t3DisableBtn.Size = New-Object System.Drawing.Size(220, 36)
$tab3.Controls.Add($t3DisableBtn)

$t3ResetBtn.Add_Click({
    if ($t3NewPw.Text.Length -lt 4) {
        [System.Windows.Forms.MessageBox]::Show("Password must be at least 4 characters.", "Validation")
        return
    }
    if ($t3NewPw.Text -ne $t3CfmPw.Text) {
        [System.Windows.Forms.MessageBox]::Show("Passwords do not match.", "Validation")
        return
    }
    $recKey = New-RecoveryKey
    $recNorm = ($recKey -replace "-", "").ToUpperInvariant()
    $secObj = [PSCustomObject]@{
        lock_enabled               = $true
        inactivity_timeout_minutes = 15
        admin_password_hash        = (New-Pbkdf2Hash $t3NewPw.Text)
        recovery_key_hash          = (New-Pbkdf2Hash $recNorm)
        security_question          = $null
        security_answer_hash       = $null
        updated_at                 = (Get-Date).ToUniversalTime().ToString("o")
    }
    $utf8NoBom = [System.Text.UTF8Encoding]::new($false)
    [System.IO.File]::WriteAllText($SecJsonPath, ($secObj | ConvertTo-Json -Depth 4), $utf8NoBom)
    $t3KeyOut.Text = $recKey
    $t3NewPw.Text = ""
    $t3CfmPw.Text = ""
    [System.Windows.Forms.MessageBox]::Show("Admin password overridden! Save your new Recovery Key: $recKey", "Password Reset")
})

$t3DisableBtn.Add_Click({
    if (-not (Test-Path $SecJsonPath)) {
        [System.Windows.Forms.MessageBox]::Show("App Lock is already disabled.", "Info")
        return
    }
    $sec = Get-Content $SecJsonPath -Raw | ConvertFrom-Json
    $sec.lock_enabled = $false
    $sec.updated_at = (Get-Date).ToUniversalTime().ToString("o")
    $utf8NoBom = [System.Text.UTF8Encoding]::new($false)
    [System.IO.File]::WriteAllText($SecJsonPath, ($sec | ConvertTo-Json -Depth 4), $utf8NoBom)
    [System.Windows.Forms.MessageBox]::Show("Startup App Lock disabled cleanly.", "Unlocked")
})

# ==============================================================================
# TAB 4: 1-Click Local + Google Drive Backup / Restore / Wipe
# ==============================================================================
$tab4 = New-Object System.Windows.Forms.TabPage("4. Backup, Restore & Wipe")
$tabs.TabPages.Add($tab4)

$t4Status = New-Object System.Windows.Forms.Label
$t4Status.Location = New-Object System.Drawing.Point(20, 20)
$t4Status.Size = New-Object System.Drawing.Size(690, 50)
$t4Status.Text = "Live DB: $DbPath"
$tab4.Controls.Add($t4Status)

$t4BackupBtn = New-Object System.Windows.Forms.Button
$t4BackupBtn.Text = "1-Click Local + Drive Snapshot"
$t4BackupBtn.Location = New-Object System.Drawing.Point(20, 85)
$t4BackupBtn.Size = New-Object System.Drawing.Size(220, 40)
$tab4.Controls.Add($t4BackupBtn)

$t4RestoreBtn = New-Object System.Windows.Forms.Button
$t4RestoreBtn.Text = "Restore .db Snapshot..."
$t4RestoreBtn.Location = New-Object System.Drawing.Point(255, 85)
$t4RestoreBtn.Size = New-Object System.Drawing.Size(210, 40)
$tab4.Controls.Add($t4RestoreBtn)

$t4OpenDirBtn = New-Object System.Windows.Forms.Button
$t4OpenDirBtn.Text = "Open %APPDATA% Folder"
$t4OpenDirBtn.Location = New-Object System.Drawing.Point(480, 85)
$t4OpenDirBtn.Size = New-Object System.Drawing.Size(215, 40)
$tab4.Controls.Add($t4OpenDirBtn)

$t4WipeBtn = New-Object System.Windows.Forms.Button
$t4WipeBtn.Text = "Emergency Factory Wipe (Backs Up First)"
$t4WipeBtn.BackColor = [System.Drawing.Color]::MistyRose
$t4WipeBtn.Location = New-Object System.Drawing.Point(20, 155)
$t4WipeBtn.Size = New-Object System.Drawing.Size(300, 38)
$tab4.Controls.Add($t4WipeBtn)

$t4BackupBtn.Add_Click({
    if (-not (Test-Path $DbPath)) {
        [System.Windows.Forms.MessageBox]::Show("No database file found at $DbPath.", "Info")
        return
    }
    $stamp = (Get-Date).ToUniversalTime().ToString("yyyyMMdd_HHmmss")
    $fname = "autocarepro_console_$stamp.db"
    $localDst = Join-Path $BackupsDir $fname
    Copy-Item -Path $DbPath -Destination $localDst -Force

    $cloudMsg = ""
    $cfg = Get-CloudConfig
    $driveDir = if ($cfg.google_drive_folder) { $cfg.google_drive_folder } else { Detect-GoogleDriveBackups }
    if ($driveDir) {
        if (-not (Test-Path $driveDir)) { New-Item -ItemType Directory -Force -Path $driveDir | Out-Null }
        Copy-Item -Path $localDst -Destination (Join-Path $driveDir $fname) -Force
        $cloudMsg = "`nMirrored to Google Drive: $driveDir"
    }
    [System.Windows.Forms.MessageBox]::Show("Backup saved: $localDst$cloudMsg", "Backup Complete")
})

$t4RestoreBtn.Add_Click({
    $dlg = New-Object System.Windows.Forms.OpenFileDialog
    $dlg.InitialDirectory = $BackupsDir
    $dlg.Filter = "SQLite Database (*.db;*.sqlite)|*.db;*.sqlite"
    if ($dlg.ShowDialog() -ne "OK") { return }

    $bytes = [System.IO.File]::ReadAllBytes($dlg.FileName)
    $hdr = [System.Text.Encoding]::ASCII.GetString($bytes, 0, [Math]::Min(15, $bytes.Length))
    if ($hdr -ne "SQLite format 3") {
        [System.Windows.Forms.MessageBox]::Show("Selected file does not have a valid SQLite header.", "Invalid Backup")
        return
    }

    if (Test-Path $DbPath) {
        $stamp = (Get-Date).ToUniversalTime().ToString("yyyyMMdd_HHmmss")
        Copy-Item $DbPath (Join-Path $BackupsDir "pre_restore_$stamp.db") -Force
    }
    Copy-Item $dlg.FileName $DbPath -Force
    [System.Windows.Forms.MessageBox]::Show("Database restored! Restart AutoCare Pro from Tab 5 to reload.", "Restored")
})

$t4OpenDirBtn.Add_Click({ Start-Process explorer.exe $DataDir })

$t4WipeBtn.Add_Click({
    $ans = [System.Windows.Forms.MessageBox]::Show(
        "This will back up and wipe the live database, security lock, and cloud config. Continue?",
        "Confirm Factory Wipe",
        [System.Windows.Forms.MessageBoxButtons]::YesNo,
        [System.Windows.Forms.MessageBoxIcon]::Warning
    )
    if ($ans -ne "Yes") { return }
    Get-Process -Name "main", "AutoCare Pro" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 500
    if (Test-Path $DbPath) {
        $stamp = (Get-Date).ToUniversalTime().ToString("yyyyMMdd_HHmmss")
        Copy-Item $DbPath (Join-Path $BackupsDir "pre_wipe_$stamp.db") -Force
        Remove-Item $DbPath -Force -ErrorAction SilentlyContinue
    }
    Remove-Item $SecJsonPath -Force -ErrorAction SilentlyContinue
    Remove-Item $CloudPath -Force -ErrorAction SilentlyContinue
    [System.Windows.Forms.MessageBox]::Show("Factory wipe complete. Pre-wipe backup preserved in backups/.", "Done")
})

# ==============================================================================
# TAB 5: Diagnostics, Port 8000 Health Check & backend.log Viewer
# ==============================================================================
$tab5 = New-Object System.Windows.Forms.TabPage("5. Diagnostics & Logs")
$tabs.TabPages.Add($tab5)

$t5HealthBtn = New-Object System.Windows.Forms.Button
$t5HealthBtn.Text = "Check Port 8000 Health"
$t5HealthBtn.Location = New-Object System.Drawing.Point(20, 18)
$t5HealthBtn.Size = New-Object System.Drawing.Size(180, 32)
$tab5.Controls.Add($t5HealthBtn)

$t5KillBtn = New-Object System.Windows.Forms.Button
$t5KillBtn.Text = "Stop Stuck Processes"
$t5KillBtn.Location = New-Object System.Drawing.Point(210, 18)
$t5KillBtn.Size = New-Object System.Drawing.Size(170, 32)
$tab5.Controls.Add($t5KillBtn)

$t5LogBtn = New-Object System.Windows.Forms.Button
$t5LogBtn.Text = "Reload backend.log"
$t5LogBtn.Location = New-Object System.Drawing.Point(390, 18)
$t5LogBtn.Size = New-Object System.Drawing.Size(160, 32)
$tab5.Controls.Add($t5LogBtn)

$t5StatusLbl = New-Object System.Windows.Forms.Label
$t5StatusLbl.Text = "Port 8000: Unknown"
$t5StatusLbl.Location = New-Object System.Drawing.Point(565, 25)
$t5StatusLbl.Size = New-Object System.Drawing.Size(165, 22)
$tab5.Controls.Add($t5StatusLbl)

$t5LogBox = New-Object System.Windows.Forms.TextBox
$t5LogBox.Multiline = $true
$t5LogBox.ReadOnly = $true
$t5LogBox.ScrollBars = "Both"
$t5LogBox.WordWrap = $false
$t5LogBox.Font = New-Object System.Drawing.Font("Consolas", 8.5)
$t5LogBox.Location = New-Object System.Drawing.Point(20, 62)
$t5LogBox.Size = New-Object System.Drawing.Size(695, 410)
$tab5.Controls.Add($t5LogBox)

$loadLog = {
    if (Test-Path $LogPath) {
        $t5LogBox.Text = ((Get-Content $LogPath -Tail 200) -join "`r`n")
    } else {
        $t5LogBox.Text = "No backend.log found yet at $LogPath"
    }
}

$t5HealthBtn.Add_Click({
    try {
        $res = Invoke-LocalApi "GET" "/health"
        $t5StatusLbl.Text = "ONLINE (v$($res.version))"
        $t5StatusLbl.ForeColor = [System.Drawing.Color]::ForestGreen
    } catch {
        $t5StatusLbl.Text = "OFFLINE"
        $t5StatusLbl.ForeColor = [System.Drawing.Color]::Crimson
    }
})

$t5KillBtn.Add_Click({
    Get-Process -Name "main", "AutoCare Pro", "electron" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    $t5StatusLbl.Text = "Processes Stopped"
    $t5StatusLbl.ForeColor = [System.Drawing.Color]::DarkOrange
    [System.Windows.Forms.MessageBox]::Show("Stopped AutoCare Pro and backend processes cleanly.", "Restart Ready")
})

$t5LogBtn.Add_Click($loadLog)
& $loadLog

[void]$form.ShowDialog()