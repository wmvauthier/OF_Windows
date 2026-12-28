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
  points: '95',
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

function segmentedMeter(segments, width, maximum) {
  let total = 0;
  let filled = 0;
  let bar = '';
  for (const { value, color } of segments) {
    total += value;
    const ratio = Math.min(1, Math.max(0, total / (maximum || 1)));
    const next = Math.round(ratio * width);
    bar += tint('━'.repeat(next - filled), color);
    filled = next;
  }
  return bar + tint('─'.repeat(width - filled), palette.quiet);
}

function meter(ratio, width, color = palette.accent) {
  return segmentedMeter([{ value: ratio, color }], width, 1);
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
  current: { label: 'Em dia', icon: '✓', color: palette.info },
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
  const outcomes = [
    { icon: '⬇', label: 'Atualizados', value: advanced, color: palette.success },
    { icon: '✓', label: 'Em dia', value: current, color: palette.info },
    { icon: '◇', label: 'Observações', value: observations, color: palette.warning },
    { icon: '✕', label: 'Falhas', value: failed, color: palette.error },
  ];
  const metrics = outcomes.map(({ icon, label, value, color }) => {
    const tone = value ? color : palette.quiet;
    return marked(icon, `${label} ${tint(value, tone)}`, tone);
  });
  const duration = marked('◷', `${decimal.format(elapsed / 1000)} s`, palette.accent);
  const width = process.stdout.columns || 80;
  if (richOutput() && updates.length) {
    heading('◫', 'Resultado da atualização');
    const bar = segmentedMeter(outcomes, Math.max(4, Math.min(52, width - 4)), updates.length);
    console.log(`  ${bar}`);
  }

  if (richOutput() && width < 72) {
    console.log(`\n  ${metrics.slice(0, 2).join(' · ')}`);
    console.log(`  ${metrics.slice(2).join(' · ')} · ${duration}`);
  } else {
    console.log(`\n  ${[...metrics, duration].join(' · ')}`);
  }
  return failed;
}

function printScoreRows(groups) {
  if (!groups.length) return;
  const rows = groups.map(({ item, count }) => ({
    code: item.code,
    activity: itemName(item),
    count,
    score: item.value * count,
  }));
  if (!richOutput()) {
    console.log('\nItem do guia     Qtd.       Pontos   Atividade');
    for (const row of rows) {
      const score = decimal.format(row.score).padStart(12);
      console.log(`${row.code.padEnd(13)} ${String(row.count).padStart(7)} ${score}   ${row.activity}`);
    }
    return;
  }

  heading('▥', 'Pontuação por item do guia');
  const width = process.stdout.columns || 80;
  const maximum = Math.max(...rows.map(row => row.score), 1);
  const scoreWidth = Math.max(7, ...rows.map(row => decimal.format(row.score).length));
  const quantityWidth = Math.max(5, ...rows.map(row => String(row.count).length));
  const activityWidth = Math.max(9, ...rows.map(row => row.activity.length));
  const barSpace = width - 21 - scoreWidth - quantityWidth - activityWidth;
  const compact = barSpace < 'Distribuição'.length;
  const barWidth = compact ? Math.max(4, Math.min(20, width - 34)) : Math.min(24, barSpace);

  if (!compact) {
    const columns = [
      fitColumn('Item', 9), 'Qtd.'.padStart(quantityWidth), 'Pontos'.padStart(scoreWidth),
      fitColumn('Distribuição', barWidth), 'Atividade',
    ];
    console.log(`  ${tint(columns.join('  '), palette.quiet)}`);
  }

  for (const row of rows) {
    const score = decimal.format(row.score);
    const bar = meter(row.score / maximum, barWidth, palette.points);
    if (compact) {
      console.log(`  ${tint(fitColumn(row.code, 9), palette.accent)} ${bar}  ${tint(`${score} pts`, palette.points)}`);
      console.log(`    ${row.activity}  ${tint('×' + row.count, palette.quiet)}`);
    } else {
      const columns = [
        tint(fitColumn(row.code, 9), palette.accent),
        tint(String(row.count).padStart(quantityWidth), palette.quiet),
        tint(score.padStart(scoreWidth), palette.points),
        bar,
        row.activity,
      ];
      console.log(`  ${columns.join('  ')}`);
    }
  }
}

function printFilesByRepository(projects) {
  const repositories = projects.map(({ repository, changes }) => {
    const scored = changes.filter(change => change.item).length;
    return { name: cleanText(repository.name), total: changes.length, scored };
  }).filter(row => row.total).sort((left, right) => right.total - left.total);
  if (!repositories.length) return;

  const rows = repositories.slice(0, 5);
  if (repositories.length > rows.length) {
    const others = { name: 'Demais repositórios', total: 0, scored: 0 };
    for (const row of repositories.slice(rows.length)) {
      others.total += row.total;
      others.scored += row.scored;
    }
    rows.push(others);
  }

  heading('▣', 'Arquivos por repositório');
  console.log(`  ${marked('✓', 'Pontuados', palette.success)}  ·  ${marked('◇', 'Sem item do guia', palette.warning)}`);
  const width = process.stdout.columns || 80;
  const compact = width < 56;
  const digits = String(Math.max(...rows.map(row => row.total))).length;
  const labelWidth = Math.min(24, Math.max(12, ...rows.map(row => Array.from(row.name).length)));
  const barWidth = Math.max(4, Math.min(30, width - 2 * digits - (compact ? 14 : labelWidth + 14)));
  const maximum = Math.max(...rows.map(row => row.total));

  for (const row of rows) {
    const unclassified = row.total - row.scored;
    const bar = segmentedMeter([
      { value: row.scored, color: palette.success },
      { value: unclassified, color: palette.warning },
    ], barWidth, maximum);
    const scored = marked('✓', tint(String(row.scored).padStart(digits), palette.success), palette.success);
    const others = marked('◇', tint(String(unclassified).padStart(digits), palette.warning), palette.warning);
    if (compact) {
      console.log(`  ${row.name}`);
      console.log(`    ${bar}  ${scored}  ${others}`);
    } else {
      console.log(`  ${fitColumn(row.name, labelWidth)}  ${bar}  ${scored}  ${others}`);
    }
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
    const gap = (process.stdout.columns || 80) < 64 ? '\n  ' : '  ·  ';
    const commitCount = summary.projects.reduce((total, project) => total + project.commits, 0);
    const scope = [marked('▣', repositories, palette.accent), marked('⇆', commits(commitCount) + ' no período', palette.info)];
    console.log(`  ${scope.join(gap)}`);

    const metrics = [marked('✓', files, palette.success)];
    if (unclassified) metrics.push(marked('◇', unclassified, palette.warning));
    console.log(`  ${metrics.join(gap)}`);

    const totalFiles = summary.fileCount + summary.others;
    if (totalFiles) {
      const coverage = decimal.format(summary.fileCount * 100 / totalFiles);
      console.log(`  ${marked('◎', coverage + '% dos arquivos com item do guia', palette.accent)}`);
    }
  } else {
    console.log(`\n${title}  ·  ${period}`);
    console.log(author);
    console.log([repositories, files, unclassified].filter(Boolean).join('  ·  '));
  }

  if (richOutput()) printFilesByRepository(summary.projects);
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

    const difference = summary.points - settings.metaPoints;
    if (difference < 0) {
      console.log(`  ${marked('⚑', `Faltam ${decimal.format(-difference)} pts para a meta`, palette.warning)}`);
    } else {
      const surplus = difference ? `  ·  +${decimal.format(difference)} pts acima` : '';
      console.log(`  ${marked('★', `Meta atingida${surplus}`, palette.success)}`);
    }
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
  console.log('');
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