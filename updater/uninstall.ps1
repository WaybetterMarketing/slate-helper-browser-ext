# Removes the Windows updater that unpacked copies of Slate Helper used before
# the Chrome Web Store (the native messaging host com.waybetter.slate_helper).
# One line, from PowerShell:
#
#   irm https://raw.githubusercontent.com/WaybetterMarketing/slate-helper-browser-ext/main/updater/uninstall.ps1 | iex
#
# It removes what the old updater\install.ps1 set up for the current user:
#   - the host's registry keys for Chrome, Chromium, Brave and Edge under HKCU
#   - its files in %LOCALAPPDATA%\SlateHelper\updater
# No admin needed. It leaves the extension folder alone: remove the old copy
# on the browser's extensions page, then delete its folder if you like.
#
# Run through iex, so no param block or $PSScriptRoot; everything stays inside
# the script block to keep the caller's session clean. Windows PowerShell 5.1.
& {
  $ErrorActionPreference = 'Stop'

  $hostName = 'com.waybetter.slate_helper'
  $installDir = Join-Path $env:LOCALAPPDATA 'SlateHelper\updater'
  $keys = @(
    'HKCU:\Software\Google\Chrome\NativeMessagingHosts',
    'HKCU:\Software\Chromium\NativeMessagingHosts',
    'HKCU:\Software\BraveSoftware\Brave-Browser\NativeMessagingHosts',
    'HKCU:\Software\Microsoft\Edge\NativeMessagingHosts'
  ) | ForEach-Object { Join-Path $_ $hostName }

  $removed = 0
  foreach ($key in $keys) {
    if (Test-Path $key) {
      Remove-Item $key -Recurse -Force
      $removed++
    }
  }
  if (Test-Path $installDir) {
    Remove-Item $installDir -Recurse -Force
    $removed++
  }
  # %LOCALAPPDATA%\SlateHelper, if the updater was all that was in it.
  $parent = Split-Path $installDir
  if ((Test-Path $parent) -and -not (Get-ChildItem $parent -Force)) { Remove-Item $parent }

  if ($removed) {
    Write-Host 'The Slate Helper updater was removed.'
  } else {
    Write-Host "The Slate Helper updater wasn't installed. Nothing to remove."
  }
}
