# Sirve la carpeta "app" solo en este equipo (localhost). Sin instalar nada y sin Internet.
param([int]$Port = 4173, [switch]$NoOpen)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'app')) + '\'
$url = "http://localhost:$Port/"
$types = @{ '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.css' = 'text/css; charset=utf-8'; '.webmanifest' = 'application/manifest+json'; '.png' = 'image/png'; '.woff' = 'font/woff'; '.woff2' = 'font/woff2' }
if (-not (Test-Path ($root + 'index.html'))) { Write-Host 'Falta la carpeta "app". Extrae el ZIP entero antes de abrirlo.'; exit 1 }
$server = New-Object Net.HttpListener
$server.Prefixes.Add($url)
try { $server.Start() } catch { Write-Host "No se pudo usar el puerto $Port. Quiza ya esta iniciado: abre $url"; exit 1 }
Write-Host "HUNTER SYSTEM en $url"
Write-Host 'Cierra esta ventana para detenerlo.'
if (-not $NoOpen) { Start-Process $url }
while ($true) {
  # Espera a ratos cortos para que Ctrl+C responda.
  $wait = $server.GetContextAsync()
  while (-not $wait.AsyncWaitHandle.WaitOne(300)) { }
  $context = $wait.Result; $response = $context.Response
  try {
    $path = [Uri]::UnescapeDataString($context.Request.Url.AbsolutePath).TrimStart('/')
    if (-not $path) { $path = 'index.html' }
    $file = [IO.Path]::GetFullPath((Join-Path $root $path))
    if ($file.StartsWith($root, 'OrdinalIgnoreCase') -and [IO.File]::Exists($file)) {
      $bytes = [IO.File]::ReadAllBytes($file); $type = $types[[IO.Path]::GetExtension($file).ToLower()]
      $response.ContentType = $(if ($type) { $type } else { 'application/octet-stream' })
      $response.Headers['Cache-Control'] = 'no-cache'; $response.ContentLength64 = $bytes.Length
      if ($context.Request.HttpMethod -ne 'HEAD') { $response.OutputStream.Write($bytes, 0, $bytes.Length) }
    } else { $response.StatusCode = 404 }
  } catch { } finally { try { $response.Close() } catch { } }
}
