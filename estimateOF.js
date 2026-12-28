const { findRepositories } = require('./modules/git');
const { verifyGitHubSession } = require('./modules/githubAuth');
const { analyzeRepositories, snapshotFiles } = require('./modules/analysis');
const { loadSettings, loadUser, saveUserState } = require('./modules/settings');
const { printActivity, printEstimateProgress, printSummary, printWarning, runCli } = require('./modules/terminalReport');
const { updateRepositories } = require('./updateRepositories');

async function main(args) {
  if (args.includes('--help')) {
    console.log([
      'npm run estimate [-- --atualizar | --offline]',
      '',
      'Verifica a sessão do GitHub e estima a pontuação pelo histórico local.',
      '  --atualizar   Atualiza os repositórios antes de calcular.',
      '  --offline     Calcula com o histórico local sem acesso ao GitHub.',
    ].join('\n'));
    return;
  }
  const invalid = args.find(arg => arg !== '--atualizar' && arg !== '--offline');
  if (invalid) throw new Error(`Opção desconhecida ${invalid}`);
  const refresh = args.includes('--atualizar');
  const offline = args.includes('--offline');
  if (refresh && offline) throw new Error('Escolha entre --atualizar e --offline.');

  const settings = await loadSettings();
  const user = await loadUser(settings);
  if (!offline) await verifyGitHubSession();

  const repositories = await findRepositories(settings);
  let failed = 0;
  if (refresh) {
    ({ failed } = await updateRepositories(repositories, settings.concurrency));
    if (failed) printWarning('A estimativa usa o histórico local dos repositórios com falha de atualização.');
  }

  printActivity(`Analisando o histórico de ${repositories.length} repositório(s) Git…`);
  const summary = await analyzeRepositories(repositories, settings, user);
  const files = snapshotFiles(summary);
  await saveUserState(user, { points: String(summary.points), files });
  printSummary('Estimativa de OF', summary, user, settings);
  printEstimateProgress(user, settings, summary, files);
  return failed ? 1 : 0;
}

if (require.main === module) runCli(main);
