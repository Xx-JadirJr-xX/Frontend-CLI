# Cria um repositório de teste com a base em "main" e a mudança em "prioridade-e-exportacao".
param([Parameter(Mandatory)][string]$Destino)
$ErrorActionPreference = 'Stop'
if (Test-Path $Destino) { throw "A pasta $Destino já existe." }
$id = '-c', 'user.name=Exemplo', '-c', 'user.email=exemplo@example.invalid', '-c', 'core.autocrlf=false'
Copy-Item "$PSScriptRoot\base" $Destino -Recurse
git -C $Destino init -q -b main
git -C $Destino add -A
git -C $Destino @id commit -q -m 'Lista de tarefas'
git -C $Destino switch -q -c prioridade-e-exportacao
Copy-Item "$PSScriptRoot\pr\*" $Destino -Recurse -Force
git -C $Destino add -A
git -C $Destino @id commit -q -m 'Prioridade, filtro e exportação para CSV' -m 'Cada tarefa ganha uma prioridade, a lista pode ser filtrada e o botão de seta exporta as tarefas visíveis para CSV. O contador continua mostrando quantas estão pendentes.'
git -C $Destino log --oneline
