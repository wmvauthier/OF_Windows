# OF Windows

Gera o arquivo de uma Ordem de Faturamento (OF) a partir dos commits Git de um autor. O terminal apresenta as quantidades e a pontuação por item do guia. O relatório detalhado registra os commits e os arquivos para conferência.

## Preparar o projeto

É preciso ter Node.js 20.19 ou superior e Git 2.40 ou superior no PATH. Os comandos abaixo funcionam no PowerShell, no Prompt de Comando e no Bash.

```bash
npm ci
npm run configurar
```

1. Em `config/userConfig.json`, preencha `directory` com a pasta que contém os clones Git e `directoryOF` com o destino dos relatórios. Em JSON no Windows, use caminhos como `C:/Projetos/repositorios`. Caminhos relativos partem da pasta do projeto.
2. Em `user.json`, preencha `numeroOF`, o período e a chave ou o e-mail do autor. A chave pode ficar em `yourKey` na configuração geral ou em `chave` no arquivo da OF. `yourKey` tem prioridade.
3. Configure o acesso aos remotos pelo Git Credential Manager, por SSH ou pelo gerenciador de credenciais usado no seu ambiente.
4. Execute `npm run generate`.

`npm run configurar` cria os arquivos locais de configuração a partir dos exemplos. Se você já usa o projeto, pode copiar seu `user.json` e seu `config/userConfig.json` para esta versão.

## Preencher a OF

```json
{
  "chave": "SEU_USUARIO",
  "numeroOF": "12345",
  "choosenDate": "2026-05-01",
  "otherDate": "2026-05-31",
  "justificativa": "Adequação das validações de cadastro.",
  "justificativasPorArquivo": {
    "meu-projeto/src/telas/index.html": "Atualização da tela inicial."
  },
  "operations": [],
  "repositories": [],
  "tasks": [],
  "points": "0",
  "files": []
}
```

O período inclui o primeiro e o último dia no fuso horário da máquina e usa a data do registro do commit pelo Git. A busca considera as referências Git locais e remotas disponíveis, usa a chave como texto literal no autor e exclui commits de merge.

`justificativa` fornece o texto padrão. Em `justificativasPorArquivo`, use o caminho completo a partir do nome do repositório, com barras `/`. Um valor específico vazio gera uma justificativa vazia para aquele arquivo. Uma justificativa omitida em uma configuração antiga é inicializada como texto vazio.

## Comandos

| Comando | Resultado |
| --- | --- |
| `npm run generate` | Atualiza os repositórios e gera o TXT da OF, o relatório Git e a planilha. |
| `npm run generate -- --sem-atualizar` | Gera a OF com o histórico já disponível na máquina. |
| `npm run generate -- --sem-planilha` | Gera o TXT da OF e o relatório Git. |
| `npm run updateRepositories` | Executa a mesma atualização do gerador de forma independente. |
| `npm run estimate` | Calcula a pontuação usando o histórico local e atualiza a estimativa em `user.json`. |
| `npm run estimate -- --atualizar` | Atualiza os repositórios antes de calcular a estimativa. |
| `npm test` | Executa os testes com repositórios Git temporários. |

A atualização baixa as referências dos remotos. O checkout avança por fast-forward quando a árvore de trabalho está limpa e a branch acompanha um upstream compatível. Em caso de falha no remoto, o gerador registra o ocorrido, usa o histórico local disponível e retorna código `1` para sinalizar a falha de atualização.

## Arquivos gerados

Para o exemplo, com `directoryOF` igual a `./saida`, a pasta será `saida/MAIO-2026/of-12345/`. O mês de referência vem de `otherDate`. Gerações adicionais usam pastas numeradas, como `of-12345-2`, para preservar as entregas anteriores.

| Arquivo | Conteúdo |
| --- | --- |
| `of-12345.txt` | Entrega em UTF-8 com um bloco por item do guia. |
| `relatorio-git.txt` | Pontuação, resumo da atualização e histórico por repositório, com os hashes dos commits e os arquivos sem categoria. |
| `SimuladorBase2.xlsx` | Planilha preenchida a partir de `SimuladorBase.xlsx`. A planilha usa os códigos do TXT para os arquivos pontuados e segue a pontuação do terminal. Você pode definir outro modelo, aba ou nome de saída com `baseXLS`, `baseSheet` e `hermesXLS`. |

A entrega segue este formato.

```text
5.10.10
meu-projeto/src/Cadastro.java#Adequação das validações de cadastro.
meu-projeto/src/Endereco.java#Adequação das validações de cadastro.
5.10.1
meu-projeto/src/telas/index.html#Atualização da tela inicial.
```

Cada linha de arquivo usa o primeiro `#` como separador. O caminho mantém espaços e acentos. Caracteres reservados no caminho, como `#` e `%`, aparecem codificados como `%23` e `%25`. A justificativa ocupa uma linha. O TXT fica vazio quando nenhum arquivo recebe um código do guia.

A pontuação vem de `modules/pointsList.json`. Com `repeatFiles` desativado, um caminho conta uma vez em cada item do guia. Com `repeatFiles` ativado, cada ocorrência no histórico conta. As atividades informadas em `operations`, `repositories` e `tasks` entram na estimativa e na planilha.

`concurrency` controla quantos repositórios são processados em paralelo. O valor padrão é `4`. A geração faz uma consulta de histórico por repositório e usa os mesmos dados para montar todos os relatórios.
