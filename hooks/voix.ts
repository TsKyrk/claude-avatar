// Ce que le mage lit, et le programme Windows qui le lit.
const READ_AT_MOST = 400

/** Le début d'une réponse en texte simple : ni code, ni tableau, ni lien. */
export function spokenTextOf(answer: string): string {
  const lines = answer
    .replace(/\r/g, '')
    .replace(/^[ \t]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?(^[ \t]*\1[^\n]*$|$(?![\s\S]))/gm, '')
    .replace(/<[^>\n]+>/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .split('\n')
    .filter(line => !/^\s*\|/.test(line) && !/^\s*([-*_]\s*){3,}$/.test(line))
    .map(line =>
      line
        .replace(/^\s*(#{1,6}|>|[-*+]|\d+[.)])\s+/, '')
        .replace(/[*`~]|(?<![\p{L}\p{N}])_|_(?![\p{L}\p{N}])/gu, '')
        .replace(/\p{Extended_Pictographic}\uFE0F?/gu, '')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter(line => /[\p{L}\p{N}]/u.test(line))
    // Un titre ou une puce sans point se lirait collé à la suite.
    .map(line => (/[.!?…:;,]["»)]?$/.test(line) ? line : `${line}.`))

  const text = lines.join(' ')
  if (text.length <= READ_AT_MOST) return text

  const cut = text.slice(0, READ_AT_MOST)
  const sentence = Math.max(...['. ', '! ', '? ', '… '].map(end => cut.lastIndexOf(end)))
  if (sentence > READ_AT_MOST / 4) return cut.slice(0, sentence + 1)

  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 1))}…`
}

/** Écrit par le lecteur au moment où le son commence. */
export const STARTED = 'son'

// Le texte arrive par l'entrée standard, jamais dans la commande : une réponse
// ne peut donc rien exécuter. Aucun guillemet double, que Windows abîmerait.
const SCRIPT = `
$ErrorActionPreference = 'Stop'
$reader = New-Object IO.StreamReader([Console]::OpenStandardInput(), [Text.Encoding]::UTF8)
$text = $reader.ReadToEnd()
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[void][Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType = WindowsRuntime]
$all = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices
$french = @($all | Where-Object { $_.Language -like 'fr*' })
$voice = @($french | Where-Object { $_.DisplayName -eq 'Microsoft Paul' }) + @($french | Where-Object { $_.Gender -eq 'Male' }) + $french | Select-Object -First 1
if (-not $voice) { exit 3 }
$synth = New-Object Windows.Media.SpeechSynthesis.SpeechSynthesizer
$synth.Voice = $voice
$asTask = @([WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -like 'IAsyncOperation?1' })[0]
$task = $asTask.MakeGenericMethod([Windows.Media.SpeechSynthesis.SpeechSynthesisStream]).Invoke($null, @($synth.SynthesizeTextToStreamAsync($text)))
$task.Wait()
$player = New-Object Media.SoundPlayer([IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($task.Result))
$player.Load()
[Console]::Out.WriteLine('${STARTED}')
[Console]::Out.Flush()
$player.PlaySync()
`

export const READER: readonly string[] = [
  'powershell.exe', '-NoProfile', '-NonInteractive', '-Command', SCRIPT,
]
export const NO_FRENCH_VOICE = 3
