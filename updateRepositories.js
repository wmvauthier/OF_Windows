const { findRepositories, mapLimited, nulFields, runGit } = require('./modules/git');
const { loadSettings } = require('./modules/settings');
const { printUpdates, runCli } = require('./modules/terminalReport');

async function readWorktreeStatus(stream) {
  const status = { dirty: false, detached: false, initial: false, ahead: 0, behind: 0 };
  for await (const field of nulFields(stream)) {
    if (status.dirty) continue;
    if (field === '# branch.head (detached)') status.detached = true;
    else if (field === '# branch.oid (initial)') status.initial = true;
    else if (field.startsWith('# branch.ab ')) {
      const match = /\+(\d+) -(\d+)/.exec(field);
      if (match) {
        status.tracked = true;
        status.ahead = Number(match[1]);
        status.behind = Number(match[2]);
      }
    } else if (field && !field.startsWith('# ')) {
      status.dirty = true;
    }
  }
  return status;
}

async function updateRepository(repository) {
  try {
    await runGit(repository, ['fetch', '--all', '--prune', '--tags', '--no-recurse-submodules']);
    const status = await runGit(repository, [
      'status', '--porcelain=v2', '--branch', '--ahead-behind', '--untracked-files=normal',
      '--ignore-submodules=none', '--no-renames', '-z',
    ], readWorktreeStatus);

    if (status.dirty) return { repository, status: 'mudanças locais preservadas' };
    if (status.detached) return { repository, status: 'HEAD destacado, referências atualizadas' };
    if (status.initial) return { repository, status: 'repositório sem commits locais' };
    if (!status.tracked) return { repository, status: 'branch sem upstream disponível' };
    if (status.ahead && status.behind) return { repository, status: 'branches divergentes, referências atualizadas' };
    if (!status.behind) return { repository, status: 'em dia' };

    await runGit(repository, ['merge', '--ff-only', '--no-autostash', '@{upstream}']);
    return { repository, status: 'branch atualizado por fast-forward' };
  } catch (error) {
    return { repository, error: error.message };
  }
}

function updateRepositories(repositories, concurrency) {
  return mapLimited(repositories, concurrency, updateRepository);
}

async function main(args) {
  if (args.includes('--help')) {
    console.log('npm run updateRepositories\nAtualiza as referências Git e avança as branches quando possível.');
    return;
  }
  if (args.length) throw new Error(`Opção desconhecida ${args[0]}`);

  const settings = await loadSettings();
  const repositories = await findRepositories(settings);
  console.log(`Atualizando ${repositories.length} repositório(s) Git…`);
  const results = await updateRepositories(repositories, settings.concurrency);
  return printUpdates(results) ? 1 : 0;
}

if (require.main === module) runCli(main);

module.exports = { updateRepositories };
