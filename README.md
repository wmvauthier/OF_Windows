# OF Windows

Gera o arquivo de uma Ordem de Faturamento (OF) a partir dos commits Git de um autor. O terminal apresenta as quantidades e a pontuação por item do guia. O relatório detalhado registra os commits e os arquivos para conferência.

## Preparar o projeto

Tenha Node.js 20.19 ou superior, Git 2.40 ou superior e o GitHub CLI (`gh`) no PATH. Os comandos abaixo funcionam no PowerShell, no Prompt de Comando e no Bash.

```bash
npm ci
npm run configurar
```

1. Em `config/userConfig.json`, preencha `directory` com a pasta que contém os clones Git e `directoryOF` com o destino dos relatórios. Em JSON no Windows, use caminhos como `C:/Projetos/repositorios`. Caminhos relativos partem da pasta do projeto.
2. Em `user.json`, preencha `numeroOF`, o período e `autorGit` com o e-mail ou identificador presente nos commits que serão contabilizados.
3. Execute `npm run generate`. Se a sessão local do GitHub precisar de autenticação, siga as instruções do `gh auth login` no terminal e no navegador.

`npm run configurar` cria os arquivos locais de configuração a partir dos exemplos. Você pode reaproveitar `user.json` e `config/userConfig.json` de uma versão anterior. O autor informado em `yourKey` ou `chave` continua aceito quando `autorGit` estiver vazio.

## Preencher a OF

```json
{
  "autorGit": "autor@exemplo.com",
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

O período inclui o primeiro e o último dia no fuso horário da máquina e usa a data do registro do commit pelo Git. A busca considera as referências Git locais e remotas disponíveis, filtra o autor pelo texto de `autorGit` e exclui commits de merge.

`justificativa` fornece o texto padrão. Em `justificativasPorArquivo`, use o caminho completo a partir do nome do repositório, com barras `/`. Um valor específico vazio gera uma justificativa vazia para aquele arquivo. Uma justificativa omitida em uma configuração antiga é inicializada como texto vazio.

## Comandos

| Comando | Resultado |
| --- | --- |
| `npm run generate` | Verifica a sessão do GitHub, atualiza os repositórios e gera o TXT da OF e o relatório Git. |
| `npm run generate -- --sem-atualizar` | Gera a OF usando apenas o histórico local. |
| `npm run updateRepositories` | Atualiza os repositórios usando a sessão Git já configurada. |
| `npm run estimate` | Verifica a sessão, calcula a pontuação com o histórico local e grava a estimativa em `user.json`. |
| `npm run estimate -- --atualizar` | Verifica a sessão e atualiza os repositórios antes de calcular. |
| `npm run estimate -- --offline` | Calcula a pontuação usando apenas o histórico local. |
| `npm test` | Executa os testes com repositórios Git temporários e sessões do GitHub simuladas. |

O `generate` e o `estimate` verificam a sessão em `github.com` com `gh auth status`. Quando a sessão está ausente ou inválida, o projeto abre o fluxo de autenticação do `gh` e valida a sessão antes de seguir. Os fetches HTTPS de `github.com` usam a sessão do GitHub CLI. Remotos SSH usam as chaves configuradas no ambiente.

O atualizador mostra o progresso no terminal e lista a branch e o resultado de cada repositório. A branch avança por fast-forward quando a árvore de trabalho está limpa e há um upstream compatível. Se uma atualização falhar, o gerador registra o ocorrido, usa as referências locais disponíveis e retorna código `1`.

## Visual do terminal

O painel de atualização mostra progresso e a distribuição dos resultados. A geração e a estimativa exibem gráficos de arquivos por repositório e pontuação por item do guia. O resumo também mostra os commits do período, a porcentagem de arquivos com item do guia e os pontos que faltam para a meta configurada. Em janelas estreitas, o painel usa uma lista compacta.

Para obter texto simples, redirecione a saída ou defina `NO_COLOR=1` no ambiente.

## Arquivos gerados

Para o exemplo, com `directoryOF` igual a `./saida`, a pasta será `saida/MAIO-2026/of-12345/`. O mês de referência vem de `otherDate`. Gerações adicionais usam pastas numeradas, como `of-12345-2`, para preservar as entregas anteriores.

| Arquivo | Conteúdo |
| --- | --- |
| `of-12345.txt` | Entrega em UTF-8 com um bloco por item do guia. |
| `relatorio-git.txt` | Pontuação, resumo da atualização e histórico por repositório, com os hashes dos commits e os arquivos sem categoria. |

A entrega segue este formato.

```text
5.10.10
meu-projeto/src/Cadastro.java#3c2a1b7;Adequação das validações de cadastro.
meu-projeto/src/Endereco.java#a4b8d12;Adequação das validações de cadastro.
5.10.1
meu-projeto/src/telas/index.html#8b6e2a4;Atualização da tela inicial.
```

Cada linha usa o formato `arquivo#hash;justificativa`. O hash abreviado vem do Git. O primeiro `#` separa o caminho do hash e o primeiro `;` após o hash inicia a justificativa. Os caracteres `#`, `;` e `%` no caminho aparecem como `%23`, `%3B` e `%25`. A justificativa ocupa uma linha. Quando ela está vazia, a linha termina em `;`. O TXT fica vazio quando nenhum arquivo recebe um código do guia.

A pontuação vem de `modules/pointsList.json`. Com `repeatFiles` desativado, um caminho conta uma vez em cada item do guia. Com `repeatFiles` ativado, cada ocorrência no histórico conta. As atividades informadas em `operations`, `repositories` e `tasks` entram na estimativa e no relatório Git.

`concurrency` controla quantos repositórios são processados em paralelo. O valor padrão é `4`. A geração faz uma consulta de histórico por repositório e usa os mesmos dados para montar todos os relatórios.