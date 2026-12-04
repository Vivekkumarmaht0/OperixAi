[CmdletBinding()]
param([switch]$InstallSkills)
$ErrorActionPreference = 'Stop'
$cli = (Get-Command codex -ErrorAction SilentlyContinue | Select-Object -First 1).Source
if (-not $cli) {
    $cli = Get-ChildItem "$env:USERPROFILE\AppData\Local\OpenAI\Codex\bin" -Filter codex.exe -Recurse |
        Sort-Object LastWriteTime -Descending | Select-Object -First 1 -ExpandProperty FullName
}
if (-not $cli) { throw 'Install the Codex CLI before running this script.' }
$url = 'https://mcp.supabase.com/mcp?project_ref=bgkotnixvdblspyjlhiw&features=docs%2Caccount%2Cdatabase%2Cdebugging%2Cdevelopment%2Cfunctions%2Cbranching%2Cfeedback%2Cnotebooks'
& $cli mcp add supabase --url $url
if ($LASTEXITCODE) { throw 'Could not save the requested Supabase server. Login was not started.' }
& $cli mcp login supabase
if ($LASTEXITCODE) { throw 'OAuth did not complete.' }
& $cli mcp get supabase
if ($LASTEXITCODE) { throw 'Server lookup failed.' }
& $cli mcp list
if ($LASTEXITCODE) { throw 'Could not inspect MCP auth status.' }
if ($InstallSkills) {
    npx.cmd skills add supabase/agent-skills
    if ($LASTEXITCODE) { throw 'Optional skills installation failed.' }
}
Write-Output 'Open a fresh Codex session in this project and enter /mcp to inspect the connection.'
