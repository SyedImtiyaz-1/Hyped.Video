# Makes a test video on this Windows PC with Docker, the way the render container does, without the render Worker,
# the database or storage (runner/src/measure.ts inside the runner image). The video lands in Hyped\measurements.
#
#   .\scripts\docker-video.ps1 https://hyped.video                          # Hyped's skills, the launch-day template
#   .\scripts\docker-video.ps1 https://hyped.video -Template three-features
#   .\scripts\docker-video.ps1 https://hyped.video -Format vertical -Duration 30
#   .\scripts\docker-video.ps1 https://hyped.video -Old                     # brag-slim, what the live site runs today
#   .\scripts\docker-video.ps1 https://hyped.video -Song "upbeat electronic"  # a song from Epidemic Sound as the music
#   .\scripts\docker-video.ps1 https://hyped.video -Notes "end on the pricing page"  # the customer's words, as a job's notes
#
# -NoOpen leaves the folder closed at the end (the editor's Ask AI runs this: /api/local/video).
#
# Needs Docker Desktop running and the image built once:  docker build -t hyped-runner-local -f runner/Dockerfile runner
# Uses the root .env's OPENAI_API_KEY (the OpenAI engine, gpt-6-sol); each video costs about $0.30 to $1.
# -Song (words to search, or a song's id) takes the music from Epidemic Sound instead of the built-in library, with the
# root .env's EPIDEMIC_API_KEY (scripts/epidemic-song.mjs: 1,000 credits per new song). Internal tests only: the free
# plan has no commercial licence, so these videos aren't for the gallery or social media.
param(
  [Parameter(Mandatory = $true, Position = 0)][string]$Url,
  [string]$Template = "launch-day",
  [ValidateSet("landscape", "vertical", "square", "portrait")][string]$Format = "landscape",
  [int]$Duration = 20,
  [switch]$Old,
  [string]$Song,
  [string]$Notes,
  [switch]$NoOpen
)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

# The key from the root .env, kept in this process only (never printed).
$line = Get-Content (Join-Path $root ".env") | Where-Object { $_ -match '^OPENAI_API_KEY=' } | Select-Object -First 1
if (-not $line) { throw "No OPENAI_API_KEY in the root .env." }
$env:OPENAI_API_KEY = ($line -replace '^OPENAI_API_KEY=', '').Trim().Trim('"').Trim("'")

docker image inspect hyped-runner-local *> $null
if ($LASTEXITCODE -ne 0) { throw "The image isn't built yet: docker build -t hyped-runner-local -f runner/Dockerfile runner" }

# The runner's code, fresh, and the measure tool packed into one file for the container.
Write-Host "Preparing the runner..."
npm -w runner run build | Out-Null
Push-Location runner
npx esbuild src/measure.ts --bundle --platform=node --format=esm --target=node22 --outfile=dist/measure.mjs --external:@anthropic-ai/claude-agent-sdk "--banner:js=import { createRequire } from 'module'; const require = createRequire(import.meta.url);" --log-level=warning
Pop-Location

$out = Join-Path $root "measurements"
New-Item -ItemType Directory -Force $out | Out-Null
$measure = (Join-Path $root "runner\dist\measure.mjs") -replace '\\', '/'
$outMount = $out -replace '\\', '/'
# The skills as they are in this folder (the image has the ones from when it was built).
$skillsMount = (Join-Path $root "runner\skills") -replace '\\', '/'

# An Epidemic Sound song: fetched with its beat cues into measurements\_song, which stands in for the music library.
$songMount = @()
if ($Song) {
  Write-Host "Getting the song from Epidemic Sound..."
  $songDir = Join-Path $out "_song"
  node scripts/epidemic-song.mjs $Song --out $songDir --seconds $Duration
  if ($LASTEXITCODE -ne 0) { throw "Couldn't get the song from Epidemic Sound." }
  $songMount = @("-v", "$($songDir -replace '\\', '/'):/app/audio/music:ro")
}

$skills = if ($Old) { @() } else { @("-e", "HYPED_SKILLS=1") }
$templateArgs = if ($Old) { @() } else { @("--template", $Template) }
# The customer's words go in through the environment (never on a command line, where quotes would break them).
$notesArgs = @()
if (-not $Notes -and $env:HYPED_NOTES) { $Notes = $env:HYPED_NOTES }
if ($Notes) { $env:HYPED_NOTES = $Notes; $notesArgs = @("-e", "HYPED_NOTES") }

$what = if ($Old) { "brag-slim" } else { "Hyped's skills, template $Template" }
Write-Host "Making a $Duration s $Format video of $Url with $what. This takes 10 to 20 minutes..."

docker run --rm --name "hyped-video-$(Get-Date -Format HHmmss)" --user agent `
  -e OPENAI_API_KEY -e ENGINE=openai -e OPENAI_MODEL=gpt-6-sol @skills @notesArgs `
  -v "${measure}:/app/dist/measure.mjs:ro" -v "${outMount}:/measurements" -v "${skillsMount}:/app/skills:ro" @songMount `
  --entrypoint node hyped-runner-local /app/dist/measure.mjs @templateArgs --format $Format --duration $Duration $Url

$code = $LASTEXITCODE
Remove-Item Env:\OPENAI_API_KEY
if ($Notes) { Remove-Item Env:\HYPED_NOTES }
if ($code -ne 0) { throw "The video run failed (exit $code)." }
if ($NoOpen) { Write-Host "Done." } else {
  Write-Host "Done. Opening the measurements folder."
  Start-Process explorer.exe $out
}
