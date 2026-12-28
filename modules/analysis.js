const { nulFields, runGit, mapLimited } = require('./git');
const { items, classify, isIgnored, manualActivities } = require('./guide');

async function requiredField(fields) {
  const { value, done } = await fields.next();
  if (done) throw new Error('O histórico Git terminou no meio de um registro.');
  return value;
}

async function analyzeRepository(repository, settings, user) {
  const since = Math.floor(user.start.getTime() / 1000);
  const until = Math.floor(user.end.getTime() / 1000);
  const args = [
    'log', '--all', '--no-merges', '--no-color', '--no-show-signature', '--no-notes',
    '--since-as-filter=@' + since, '--until=@' + until,
    '--fixed-strings', '--regexp-ignore-case', '--author=' + user.author,
    '--name-status', '-z', '--find-renames', '--encoding=UTF-8',
    '--format=format:%x00commit%x00%h%x00%as%x00%s%x00',
  ];

  const changes = [];
  const seen = new Set();
  let commit;
  let commits = 0;
  await runGit(repository, args, async stdout => {
    const fields = nulFields(stdout);
    for await (const field of fields) {
      const marker = field.trim();
      if (!marker) continue;
      if (marker === 'commit') {
        commit = {
          hash: await requiredField(fields),
          date: await requiredField(fields),
          subject: await requiredField(fields),
        };
        commits++;
        continue;
      }
      if (!commit || !/^[ACDMRTUXB]\d*$/.test(marker)) {
        throw new Error('O histórico Git contém um registro de alteração inválido.');
      }

      const status = marker[0];
      const firstPath = await requiredField(fields);
      const moved = status === 'R' || status === 'C';
      const filename = moved ? await requiredField(fields) : firstPath;
      if (isIgnored(filename)) continue;

      const item = classify(filename, status);
      if (!settings.repeatFiles) {
        const key = `${item?.code ?? status}\0${filename}`;
        if (seen.has(key)) continue;
        seen.add(key);
      }

      changes.push({
        path: `${repository.name}/${filename}`,
        oldPath: moved ? `${repository.name}/${firstPath}` : undefined,
        status: marker,
        commit,
        item,
      });
    }
  });

  return { repository, changes, commits };
}

async function analyzeRepositories(repositories, settings, user) {
  const scanned = await mapLimited(repositories, settings.concurrency, async repository => {
    try {
      return await analyzeRepository(repository, settings, user);
    } catch (error) {
      return { repository, error: error.message };
    }
  });
  const failed = scanned.filter(project => project.error);
  if (failed.length) {
    throw new Error(['A análise do histórico Git ficou incompleta.', ...failed.map(project =>
      `${project.repository.name} · ${project.error}`)].join('\n'));
  }

  const filesByCode = new Map();
  let others = 0;
  for (const project of scanned) {
    for (const change of project.changes) {
      if (!change.item) {
        others++;
        continue;
      }
      if (!filesByCode.has(change.item.code)) filesByCode.set(change.item.code, []);
      filesByCode.get(change.item.code).push(change);
    }
  }

  const activitiesByCode = manualActivities(user);
  const groups = [];
  let points = 0;
  let fileCount = 0;
  for (const item of items) {
    const files = filesByCode.get(item.code) ?? [];
    const activities = activitiesByCode.get(item.code) ?? [];
    const count = files.length + activities.length;
    if (!count) continue;
    fileCount += files.length;
    points += count * item.value;
    groups.push({ item, files, activities, count });
  }
  return { projects: scanned, groups, fileCount, others, points };
}

function snapshotFiles(summary) {
  return summary.groups.flatMap(({ item, files }) => files.map(file => `${file.path} (+${item.value}pts)`));
}

module.exports = { analyzeRepositories, snapshotFiles };
