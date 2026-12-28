const { findRepositories, mapLimited, nulFields, runGit } = require('./modules/git');
const { loadSettings } = require('./modules/settings');
const { startUpdateProgress, printUpdates, runCli } = require('./modules/terminalReport');

async function readWorktreeStatus(stream) {
  const status = { dirty: false, detached: false, initial: false, ahead: 0, behind: 0 };
  const headField = '# branch.head ';
  for await (const field of nulFields(stream)) {
    if (status.dirty) continue;
    if (field.startsWith(headField)) {
      const name = field.slice(headField.length);
      status.detached = name === '(detached)';
      if (!status.detached) status.branch = name;
    } else if (field === '# branch.oid (initial)') {
      status.initial = true;
    } else if (field.startsWith('# branch.ab ')) {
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
  let outcome = { repository };
  try {
    await runGit(repository, ['fetch', '--all', '--prune', '--tags', '--no-recurse-submodules']);
    const status = await runGit(repository, [
      'status', '--porcelain=v2', '--branch', '--ahead-behind', '--untracked-files=normal',
      '--ignore-submodules=none', '--no-renames', '-z',
    ], readWorktreeStatus);
    const { branch, ahead, behind } = status;
    outcome = { repository, branch, ahead, behind };

    if (status.dirty) return { ...outcome, status: 'dirty' };
    if (status.detached) return { ...outcome, status: 'detached' };
    if (status.initial) return { ...outcome, status: 'initial' };
    if (!status.tracked) return { ...outcome, status: 'untracked' };
    if (ahead && behind) return { ...outcome, status: 'diverged' };
    if (ahead) return { ...outcome, status: 'ahead' };
    if (!behind) return { ...outcome, status: 'current' };

    await runGit(repository, ['merge', '--ff-only', '--no-autostash', '@{upstream}']);
    return { ...outcome, status: 'updated' };
  } catch (error) {
    return { ...outcome, status: 'failed', error: error.message };
  }
}

async function updateRepositories(repositories, concurrency) {
  const progress = startUpdateProgress(repositories.length, concurrency);
  const started = performance.now();
  let completed = 0;
  let updates;
  try {
    updates = await mapLimited(repositories, concurrency, async repository => {
      const result = await updateRepository(repository);
      progress(++completed);
      return result;
    });
  } finally {
    progress();
  }
  const failed = printUpdates(updates, performance.now() - started);
  return { updates, failed };
}

async function main(args) {
  if (args.includes('--help')) {
    console.log('npm run updateRepositories\nAtualiza as referências Git e avança as branches quando possível.');
    return;
  }
  if (args.length) throw new Error(`Opção desconhecida ${args[0]}`);

  const settings = await loadSettings();
  const repositories = await findRepositories(settings);
  const { failed } = await updateRepositories(repositories, settings.concurrency);
  return failed ? 1 : 0;
}

if (require.main === module) runCli(main);

module.exports = { updateRepositories };
