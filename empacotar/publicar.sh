#!/usr/bin/env bash
# Publica uma versão do jogo no GitHub para o botão "Atualizar" (Ajustes › Atualização) do app e do .exe.
# Uso (Git Bash):  bash empacotar/publicar.sh <número> <nome> "<o que mudou>" [nativo mínimo, padrão 2]
#   1) grava js/versao.js e faz o commit do jogo (index.html + js/);
#   2) grava versao.json apontando para ESSE commit (o app baixa os arquivos dele, nunca mistura versões) e envia.
# O repositório precisa estar público (o app baixa de raw.githubusercontent.com sem senha).
set -e
cd "$(dirname "$0")/.."
N="$1"; NOME="$2"; NOTAS="$3"; NATIVO="${4:-2}"
[ -z "$N" ] || [ -z "$NOME" ] && { echo "uso: bash empacotar/publicar.sh <número> <nome> \"notas\" [nativo]"; exit 1; }
G="${GIT:-/c/Program Files/Git/cmd/git.exe}"
printf "/* Versão do jogo (empacotar/publicar.sh muda aqui a cada versão publicada no GitHub). */\nwindow.VERSAO = { n: %s, nome: '%s' };\n" "$N" "$NOME" > js/versao.js
"$G" add index.html js
"$G" diff --cached --quiet || "$G" commit -q -m "Versão $NOME (nº $N): $NOTAS" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
SHA="$("$G" rev-parse HEAD)"
python - "$N" "$NOME" "$NOTAS" "$NATIVO" "$SHA" <<'PY'
import json, sys, glob
n, nome, notas, nativo, sha = sys.argv[1:]
arq = ['index.html'] + sorted(f.replace('\\', '/') for f in glob.glob('js/*.js'))
json.dump({'n': int(n), 'nome': nome, 'commit': sha, 'nativo': int(nativo), 'notas': notas, 'arquivos': arq}, open('versao.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
PY
"$G" add versao.json
"$G" commit -q -m "Publica a versão $NOME (nº $N)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
"$G" push -q origin main
echo "Publicada: $NOME (nº $N), commit $SHA"
