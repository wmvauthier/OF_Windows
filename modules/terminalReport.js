const { remainingBusinessDays } = require('./holiday');

const decimal = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
const date = new Intl.DateTimeFormat('pt-BR');
const calendarDate = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'UTC' });

function cleanText(value) {
  return String(value).replace(/[\u0000-\u001F\u007F-\u009F\u2028\u2029]+/g, ' ').trim();
}

function periodText(user) {
  return `${date.format(user.start)} a ${date.format(user.end)}`;
}

function itemName(item) {
  return item.name.trim().replaceAll('_', ' ');
}

const repositoryStatuses = {
  updated: { label: 'Atualizado', color: 32 },
  current: { label: 'Em dia', color: 32 },
  ahead: { label: 'Commits locais', color: 36 },
  dirty: { label: 'Alterações locais', color: 33 },
  diverged: { label: 'Branches divergentes', color: 33 },
  untracked: { label: 'Sem upstream', color: 33 },
  detached: { label: 'HEAD destacado', color: 33 },
  initial: { label: 'Sem commits', color: 33 },
  failed: { label: 'Falha', color: 31 },
};

function commits(count) {
  return `${count} ${count === 1 ? 'commit' : 'commits'}`;
}

function describeUpdate(update) {
  const { label, color } = repositoryStatuses[update.status];
  const detail = [];
  if (update.status === 'updated') {
    detail.push(`${commits(update.behind)} por fast-forward`);
  } else {
    if (update.status === 'dirty') detail.push('mudanças locais preservadas');
    if (update.ahead) detail.push(`${commits(update.ahead)} à frente`);
    if (update.behind) detail.push(`${commits(update.behind)} atrás`);
    if (update.error) detail.push(cleanText(update.error));
  }
  return { label, color, detail: detail.join(' · ') };
}

function startUpdateProgress(total, concurrency) {
  const workers = Math.min(total, concurrency);
  console.log('\nAtualização dos repositórios');
  console.log(`${total} ${total === 1 ? 'repositório' : 'repositórios'} · ${workers} em paralelo`);

  const output = process.stdout;
  const interactive = output.isTTY && process.env.TERM !== 'dumb';
  const draw = completed => {
    if (!interactive) return;
    output.cursorTo(0);
    output.clearLine(0);
    if (completed === undefined) return;

    const filled = Math.floor(completed * 16 / total);
    const meter = '━'.repeat(filled) + '─'.repeat(16 - filled);
    output.write(`  ${meter}  ${completed}/${total} concluídos`);
  };
  draw(0);
  return draw;
}

function fitColumn(value, width) {
  const visible = value.length > width ? value.slice(0, width - 1) + '…' : value;
  return visible.padEnd(width);
}

function printUpdates(updates, elapsed) {
  const rows = updates.map(update => ({
    name: cleanText(update.repository.name),
    branch: cleanText(update.branch || '—'),
    ...describeUpdate(update),
  }));
  const terminalWidth = process.stdout.columns || Infinity;
  const nameWidth = Math.min(Math.max(12, ...rows.map(row => row.name.length)),
    Math.max(12, Math.floor((terminalWidth - 23) * 0.55)));
  const branchWidth = Math.min(Math.max(10, ...rows.map(row => row.branch.length)),
    Math.max(10, terminalWidth - nameWidth - 26));
  const useColor = process.stdout.isTTY && process.env.NO_COLOR === undefined && process.env.TERM !== 'dumb';
  const columnGap = '   ';
  console.log(`\n  ${fitColumn('Repositório', nameWidth)}${columnGap}${fitColumn('Branch', branchWidth)}${columnGap}Situação`);
  for (const row of rows) {
    const label = useColor ? `\x1b[${row.color}m${row.label}\x1b[0m` : row.label;
    console.log(`  ${fitColumn(row.name, nameWidth)}${columnGap}${fitColumn(row.branch, branchWidth)}${columnGap}${label}`);
    const details = [
      row.name.length > nameWidth ? row.name : '',
      row.branch.length > branchWidth ? row.branch : '',
      row.detail,
    ].filter(Boolean);
    if (details.length) console.log(`    ↳ ${details.join(' · ')}`);
  }

  const advanced = updates.filter(update => update.status === 'updated').length;
  const current = updates.filter(update => update.status === 'current').length;
  const failed = updates.filter(update => update.status === 'failed').length;
  const observations = updates.length - advanced - current - failed;
  console.log(`\n  Atualizados ${advanced} · Em dia ${current} · Observações ${observations} · Falhas ${failed} · ${decimal.format(elapsed / 1000)} s`);
  return failed;
}

function printSummary(title, summary, user, settings) {
  console.log(`\n${title}  ·  ${periodText(user)}`);
  const author = [settings.yourName, user.author].filter(Boolean).map(cleanText).join(' · ');
  console.log(author);
  console.log(`${summary.projects.length} repositório(s)  ·  ${summary.fileCount} arquivo(s) pontuado(s)`
    + (summary.others ? `  ·  ${summary.others} sem item do guia` : ''));

  if (summary.groups.length) {
    console.log('\nItem do guia     Qtd.       Pontos   Atividade');
    for (const { item, count } of summary.groups) {
      const points = decimal.format(item.value * count);
      console.log(`${item.code.padEnd(13)} ${String(count).padStart(7)} ${points.padStart(12)}   ${itemName(item)}`);
    }
  }
  const goal = settings.metaPoints > 0 ? `  ·  Meta de ${decimal.format(settings.metaPoints)} pts` : '';
  console.log(`\nTotal  ${decimal.format(summary.points)} pts${goal}`);
}

function printEstimateProgress(user, settings, summary, currentFiles) {
  const previousPoints = Number(user.data.points) || 0;
  const change = summary.points - previousPoints;
  if (change) console.log(`Variação desde a última estimativa  ${change > 0 ? '+' : ''}${decimal.format(change)} pts`);

  const previousFiles = new Set(Array.isArray(user.data.files) ? user.data.files : []);
  const added = [...new Set(currentFiles)].filter(file => !previousFiles.has(file));
  if (added.length) {
    console.log(`\nNovos arquivos pontuados  ${added.length}`);
    for (const file of added.slice(0, 10)) console.log(`  ${cleanText(file)}`);
    if (added.length > 10) console.log(`  Mais ${added.length - 10} arquivo(s)`);
  }

  const remaining = remainingBusinessDays(user, settings);
  console.log(`Dias úteis restantes  ${remaining.count}`);
  if (remaining.holidays.length) {
    const upcoming = remaining.holidays.slice(0, 5).map(day =>
      `${calendarDate.format(day.date)} ${day.name}`).join(' · ');
    console.log(`Calendário de referência  ${upcoming}`);
  }
}

function runCli(main) {
  main(process.argv.slice(2)).then(code => {
    if (code) process.exitCode = code;
  }).catch(error => {
    for (const line of error.message.split('\n')) console.error(`! ${cleanText(line)}`);
    process.exitCode = 1;
  });
}

module.exports = {
  cleanText, describeUpdate, itemName, periodText, startUpdateProgress, printUpdates,
  printSummary, printEstimateProgress, runCli,
};
