const { remainingBusinessDays } = require('./holiday');

const decimal = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
const date = new Intl.DateTimeFormat('pt-BR');
const calendarDate = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'UTC' });

const palette = {
  title: '1',
  accent: '96',
  quiet: '90',
  success: '92',
  warning: '93',
  error: '91',
  info: '94',
};

function richOutput(output = process.stdout) {
  return output.isTTY && process.env.NO_COLOR === undefined && process.env.TERM !== 'dumb';
}

function tint(text, color, output = process.stdout) {
  return text && richOutput(output) ? `\x1b[${color}m${text}\x1b[0m` : text;
}

function marked(icon, text, color, output = process.stdout) {
  return richOutput(output) ? `${tint(icon, color, output)} ${text}` : text;
}

function heading(icon, title) {
  const header = richOutput() ? `  ${marked(icon, tint(title, palette.title), palette.accent)}` : title;
  console.log(`\n${header}`);
}

function meter(ratio, width, color = palette.accent) {
  const filled = Math.round(Math.min(1, Math.max(0, ratio)) * width);
  return tint('━'.repeat(filled), color) + tint('─'.repeat(width - filled), palette.quiet);
}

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
  updated: { label: 'Atualizado', icon: '⬇', color: palette.success },
  current: { label: 'Em dia', icon: '✓', color: palette.success },
  ahead: { label: 'Commits locais', icon: '↑', color: palette.info },
  dirty: { label: 'Alterações locais', icon: '✎', color: palette.warning },
  diverged: { label: 'Branches divergentes', icon: '↔', color: palette.warning },
  untracked: { label: 'Sem upstream', icon: '○', color: palette.quiet },
  detached: { label: 'HEAD destacado', icon: '◇', color: palette.warning },
  initial: { label: 'Sem commits', icon: '○', color: palette.quiet },
  failed: { label: 'Falha', icon: '✕', color: palette.error },
};

function commits(count) {
  return `${count} ${count === 1 ? 'commit' : 'commits'}`;
}

function describeUpdate(update) {
  const style = repositoryStatuses[update.status];
  const detail = [];
  if (update.status === 'updated') {
    detail.push(`${commits(update.behind)} por fast-forward`);
  } else {
    if (update.status === 'dirty') detail.push('mudanças locais preservadas');
    if (update.ahead) detail.push(`${commits(update.ahead)} à frente`);
    if (update.behind) detail.push(`${commits(update.behind)} atrás`);
    if (update.error) detail.push(cleanText(update.error));
  }
  return { ...style, detail: detail.join(' · ') };
}

function startUpdateProgress(total, concurrency) {
  const workers = Math.min(total, concurrency);
  heading('⟳', 'Atualização dos repositórios');
  const summary = `${total} ${total === 1 ? 'repositório' : 'repositórios'} · ${workers} em paralelo`;
  console.log(richOutput() ? `  ${tint(summary, palette.quiet)}` : summary);

  const output = process.stdout;
  const draw = completed => {
    if (!richOutput(output)) return;
    if (completed === undefined) {
      output.write('\n');
      return;
    }

    const ratio = total ? completed / total : 1;
    const width = Math.max(4, Math.min(28, (output.columns || 80) - 35));
    const progress = tint(`${completed}/${total}`, palette.title);
    const percent = tint(`${Math.round(ratio * 100)}%`, palette.quiet);
    output.cursorTo(0);
    output.clearLine(0);
    output.write(`  ${meter(ratio, width, palette.success)}  ${progress} concluídos  ${percent}`);
  };
  draw(0);
  return draw;
}

function fitColumn(value, width) {
  const characters = Array.from(value);
  if (characters.length > width) return characters.slice(0, width - 1).join('') + '…';
  return value + ' '.repeat(width - characters.length);
}

function printUpdateRows(rows) {
  const width = richOutput() ? process.stdout.columns || 80 : Infinity;
  if (width < 60) {
    console.log('');
    for (const row of rows) {
      console.log(`  ${marked(row.icon, tint(row.label, row.color), row.color)}  ${tint(row.name, palette.title)}`);
      const detail = [row.branch === '—' ? '' : row.branch, row.detail].filter(Boolean).join(' · ');
      if (detail) console.log(`    ${tint(detail, row.color === palette.error ? palette.error : palette.quiet)}`);
    }
    return;
  }

  const columnGap = '   ';
  const widest = rows.reduce((size, row) => ({
    name: Math.max(size.name, Array.from(row.name).length),
    branch: Math.max(size.branch, Array.from(row.branch).length),
    status: Math.max(size.status, row.label.length + 2),
  }), { name: 12, branch: 10, status: 10 });
  const available = width - widest.status - 9;
  const branchWidth = Math.min(widest.branch, Math.max(10, Math.floor(available / 3)));
  const nameWidth = Math.min(widest.name, Math.max(12, available - branchWidth));
  const header = fitColumn('Repositório', nameWidth) + columnGap
    + fitColumn('Branch', branchWidth) + columnGap + 'Situação';
  console.log(`\n  ${tint(header, palette.title)}`);
  if (richOutput()) {
    const ruleWidth = nameWidth + branchWidth + widest.status + 2 * columnGap.length;
    console.log(`  ${tint('─'.repeat(ruleWidth), palette.quiet)}`);
  }

  for (const row of rows) {
    const name = fitColumn(row.name, nameWidth);
    const branch = fitColumn(row.branch, branchWidth);
    const label = marked(row.icon, tint(row.label, row.color), row.color);
    console.log(`  ${name}${columnGap}${tint(branch, palette.accent)}${columnGap}${label}`);
    const details = [
      Array.from(row.name).length > nameWidth ? row.name : '',
      Array.from(row.branch).length > branchWidth ? row.branch : '',
      row.detail,
    ].filter(Boolean);
    const color = row.color === palette.error ? palette.error : palette.quiet;
    if (details.length) console.log(`    ${tint('↳ ' + details.join(' · '), color)}`);
  }
}

function printUpdates(updates, elapsed) {
  const rows = updates.map(update => ({
    name: cleanText(update.repository.name),
    branch: cleanText(update.branch || '—'),
    ...describeUpdate(update),
  }));
  printUpdateRows(rows);

  const advanced = updates.filter(update => update.status === 'updated').length;
  const current = updates.filter(update => update.status === 'current').length;
  const failed = updates.filter(update => update.status === 'failed').length;
  const observations = updates.length - advanced - current - failed;
  const metrics = [
    marked('⬇', 'Atualizados ' + tint(advanced, palette.success), palette.success),
    marked('✓', 'Em dia ' + tint(current, palette.success), palette.success),
    marked('◇', 'Observações ' + tint(observations, palette.warning), palette.warning),
    marked('✕', 'Falhas ' + tint(failed, failed ? palette.error : palette.quiet), failed ? palette.error : palette.quiet),
  ];
  const duration = marked('◷', `${decimal.format(elapsed / 1000)} s`, palette.accent);
  const compact = richOutput() && (process.stdout.columns || 80) < 72;
  if (compact) {
    console.log(`\n  ${metrics.slice(0, 2).join(' · ')}`);
    console.log(`  ${metrics.slice(2).join(' · ')} · ${duration}`);
  } else {
    console.log(`\n  ${[...metrics, duration].join(' · ')}`);
  }
  return failed;
}

function printScoreRows(groups) {
  if (!groups.length) return;
  const width = richOutput() ? process.stdout.columns || 80 : Infinity;
  console.log('');
  if (width < 62) {
    for (const { item, count } of groups) {
      const code = tint(item.code, palette.accent);
      const points = tint(decimal.format(item.value * count) + ' pts', palette.title);
      console.log(`  ${code}  ${points}  ${tint('×' + count, palette.quiet)}`);
      console.log(`    ${itemName(item)}`);
    }
    return;
  }

  console.log(tint('Item do guia     Qtd.       Pontos   Atividade', palette.title));
  if (richOutput()) console.log(tint('─'.repeat(Math.min(74, width - 2)), palette.quiet));
  for (const { item, count } of groups) {
    const code = tint(item.code.padEnd(13), palette.accent);
    const quantity = tint(String(count).padStart(7), palette.quiet);
    const points = tint(decimal.format(item.value * count).padStart(12), palette.title);
    console.log(`${code} ${quantity} ${points}   ${itemName(item)}`);
  }
}

function printSummary(title, summary, user, settings) {
  const period = periodText(user);
  const author = [settings.yourName, user.author].filter(Boolean).map(cleanText).join(' · ');
  const projectCount = summary.projects.length;
  const repositories = `${projectCount} ${projectCount === 1 ? 'repositório' : 'repositórios'}`;
  const files = `${summary.fileCount} ${summary.fileCount === 1 ? 'arquivo pontuado' : 'arquivos pontuados'}`;
  const unclassified = summary.others ? `${summary.others} sem item do guia` : '';
  if (richOutput()) {
    heading('▦', title);
    console.log(`  ${marked('◷', period, palette.accent)}`);
    if (author) console.log(`  ${marked('◎', author, palette.accent)}`);
    const metrics = [marked('▣', repositories, palette.accent), marked('✓', files, palette.success)];
    if (unclassified) metrics.push(marked('◇', unclassified, palette.warning));
    const gap = (process.stdout.columns || 80) < 72 ? '\n  ' : '  ·  ';
    console.log(`  ${metrics.join(gap)}`);
  } else {
    console.log(`\n${title}  ·  ${period}`);
    console.log(author);
    console.log([repositories, files, unclassified].filter(Boolean).join('  ·  '));
  }

  printScoreRows(summary.groups);
  const points = tint(`${decimal.format(summary.points)} pts`, palette.success);
  const goal = settings.metaPoints > 0 ? `  ·  Meta de ${decimal.format(settings.metaPoints)} pts` : '';
  const total = marked('◆', `Total  ${points}${goal}`, palette.success);
  console.log(`\n${richOutput() ? '  ' : ''}${total}`);
  if (richOutput() && settings.metaPoints > 0) {
    const ratio = summary.points / settings.metaPoints;
    const width = Math.max(4, Math.min(24, (process.stdout.columns || 80) - 25));
    const percent = `${decimal.format(ratio * 100)}% da meta`;
    console.log(`  ${meter(ratio, width, palette.success)}  ${tint(percent, palette.quiet)}`);
  }
}

function printEstimateProgress(user, settings, summary, currentFiles) {
  const previousPoints = Number(user.data.points) || 0;
  const change = summary.points - previousPoints;
  if (change) {
    const color = change > 0 ? palette.success : palette.warning;
    const points = tint(`${change > 0 ? '+' : ''}${decimal.format(change)} pts`, color);
    console.log(marked(change > 0 ? '↑' : '↓', `Variação desde a última estimativa  ${points}`, color));
  }

  const previousFiles = new Set(Array.isArray(user.data.files) ? user.data.files : []);
  const added = [...new Set(currentFiles)].filter(file => !previousFiles.has(file));
  if (added.length) {
    heading('✚', `Novos arquivos pontuados  ${added.length}`);
    for (const file of added.slice(0, 10)) console.log(`  ${marked('›', cleanText(file), palette.success)}`);
    if (added.length > 10) console.log(`  ${tint(`Mais ${added.length - 10} arquivo(s)`, palette.quiet)}`);
  }

  const remaining = remainingBusinessDays(user, settings);
  console.log(marked('◷', `Dias úteis restantes  ${tint(remaining.count, palette.accent)}`, palette.accent));
  if (remaining.holidays.length) {
    const upcoming = remaining.holidays.slice(0, 5).map(day =>
      `${calendarDate.format(day.date)} ${day.name}`).join(' · ');
    console.log(marked('◇', `Calendário de referência  ${upcoming}`, palette.quiet));
  }
}

function printActivity(message) {
  const prefix = richOutput() ? '  ' : '';
  console.log(`\n${prefix}${marked('›', cleanText(message), palette.accent)}`);
}

function printWarning(message) {
  console.warn(marked('▲', cleanText(message), palette.warning, process.stderr));
}

function printGeneratedFiles(files) {
  heading('▣', 'Arquivos gerados');
  for (const file of files) console.log(`  ${marked('›', cleanText(file), palette.success)}`);
}

function runCli(main) {
  main(process.argv.slice(2)).then(code => {
    if (code) process.exitCode = code;
  }).catch(error => {
    for (const line of error.message.split('\n')) {
      const message = richOutput(process.stderr)
        ? marked('✕', cleanText(line), palette.error, process.stderr)
        : `! ${cleanText(line)}`;
      console.error(message);
    }
    process.exitCode = 1;
  });
}

module.exports = {
  cleanText, describeUpdate, itemName, periodText, startUpdateProgress, printUpdates,
  printSummary, printEstimateProgress, printActivity, printWarning, printGeneratedFiles, runCli,
};
