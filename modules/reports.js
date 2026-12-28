const fs = require('node:fs/promises');
const path = require('node:path');
const { cleanText, itemName, periodText } = require('./terminalReport');

const monthFormat = new Intl.DateTimeFormat('pt-BR', { month: 'long' });

function encodePath(filename) {
  return filename.replace(/[%#\u0000-\u001F\u007F-\u009F\u2028\u2029]/g, character => encodeURIComponent(character));
}

function renderDelivery(summary, user) {
  const lines = [];
  for (const { item, files } of summary.groups) {
    if (!files.length) continue;
    lines.push(item.code);
    for (const file of files) {
      const justification = Object.hasOwn(user.justificativasPorArquivo, file.path)
        ? user.justificativasPorArquivo[file.path]
        : user.justificativa;
      lines.push(`${encodePath(file.path)}#${cleanText(justification)}`);
    }
  }
  return lines.length ? lines.join('\n') + '\n' : '';
}

function renderDetailedReport(summary, user, settings, updates) {
  const lines = [
    `RELATÓRIO DE OF ${user.numeroOF}`,
    periodText(user),
    [settings.yourName, user.author].filter(Boolean).map(cleanText).join(' · '),
    '',
    `${summary.fileCount} arquivo(s) pontuado(s) · ${summary.others} sem item do guia · ${summary.points} pts`,
  ];

  if (summary.groups.length) {
    lines.push('', 'ITEM DO GUIA  /  ATIVIDADE  /  QUANTIDADE  /  PONTOS');
    for (const { item, count } of summary.groups) {
      lines.push(`${item.code}  ${itemName(item)}  ·  ${count}  ·  ${item.value * count} pts`);
    }
  }
  if (updates.length) {
    lines.push('', 'ATUALIZAÇÃO DOS REPOSITÓRIOS');
    for (const update of updates) {
      lines.push(`${cleanText(update.repository.name)} · ${cleanText(update.error || update.status)}`);
    }
  }

  for (const { repository, commits, changes } of summary.projects) {
    lines.push('', `${cleanText(repository.name)}  ·  ${commits} commit(s) no período`);
    let previousCommit;
    for (const change of changes) {
      if (previousCommit !== change.commit) {
        const { date, hash, subject } = change.commit;
        lines.push(`  ${date}  ${hash}  ${cleanText(subject)}`);
        previousCommit = change.commit;
      }
      const code = change.item?.code ?? 'sem item';
      const file = encodePath(change.path);
      const moved = change.oldPath ? `${encodePath(change.oldPath)} → ${file}` : file;
      lines.push(`    ${change.status}  ${code}  ${moved}`);
    }
  }
  return lines.join('\n') + '\n';
}

async function publish(staging, destination) {
  for (let version = 1; ; version++) {
    const target = version === 1 ? destination : `${destination}-${version}`;
    try {
      await fs.rename(staging, target);
      return target;
    } catch (error) {
      if (!['EEXIST', 'ENOTEMPTY', 'EISDIR', 'ENOTDIR', 'EPERM'].includes(error.code)) throw error;
      // No Windows a tentativa de mover para um destino existente pode retornar EPERM.
      const existing = await fs.lstat(target).catch(problem => {
        if (problem.code !== 'ENOENT') throw problem;
      });
      if (!existing) throw error;
    }
  }
}

async function writeReports(summary, user, settings, updates, spreadsheet) {
  const month = monthFormat.format(user.end).toLocaleUpperCase('pt-BR');
  const periodDirectory = path.join(settings.directoryOF, `${month}-${user.end.getFullYear()}`);
  const name = `of-${user.numeroOF}`;
  const delivery = name + '.txt';
  const report = 'relatorio-git.txt';
  await fs.mkdir(periodDirectory, { recursive: true });
  const staging = await fs.mkdtemp(path.join(periodDirectory, '.of-'));
  try {
    await fs.writeFile(path.join(staging, delivery), renderDelivery(summary, user), 'utf8');
    await fs.writeFile(path.join(staging, report), renderDetailedReport(summary, user, settings, updates), 'utf8');

    if (spreadsheet) {
      const { writeSpreadsheet } = require('./xlsManager');
      await writeSpreadsheet(path.join(staging, spreadsheet.name), spreadsheet, summary);
    }

    const destination = await publish(staging, path.join(periodDirectory, name));
    const files = [delivery, report];
    if (spreadsheet) files.push(spreadsheet.name);
    return files.map(file => path.join(destination, file));
  } finally {
    await fs.rm(staging, { recursive: true, force: true });
  }
}

module.exports = { writeReports };
