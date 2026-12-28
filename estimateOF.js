const { findRepositories } = require('./modules/git');
const { analyzeRepositories, snapshotFiles } = require('./modules/analysis');
const { loadSettings, loadUser, saveUserState } = require('./modules/settings');
const { printEstimateProgress, printSummary, printUpdates, runCli } = require('./modules/terminalReport');
const { updateRepositories } = require('./updateRepositories');

async function main(args) {
  if (args.includes('--help')) {
    console.log([
      'npm run estimate [-- --atualizar]',
      '',
      'Estima a pontuação pelo histórico disponível localmente.',
      '  --atualizar   Atualiza os repositórios antes de calcular.',
    ].join('\n'));
    return;
  }
  const invalid = args.find(arg => arg !== '--atualizar');
  if (invalid) throw new Error(`Opção desconhecida ${invalid}`);

  const settings = await loadSettings();
  const user = await loadUser(settings);
  const repositories = await findRepositories(settings);
  let updateFailures = 0;
  if (args.includes('--atualizar')) {
    console.log(`Atualizando ${repositories.length} repositório(s) Git…`);
    updateFailures = printUpdates(await updateRepositories(repositories, settings.concurrency));
    if (updateFailures) console.warn('A estimativa usa o histórico local dos repositórios com falha de atualização.');
  }

  console.log(`Analisando o histórico de ${repositories.length} repositório(s) Git…`);
  const summary = await analyzeRepositories(repositories, settings, user);
  const files = snapshotFiles(summary);
  await saveUserState(user, { points: String(summary.points), files });
  printSummary('Estimativa de OF', summary, user, settings);
  printEstimateProgress(user, settings, summary, files);
  return updateFailures ? 1 : 0;
}

if (require.main === module) runCli(main);
