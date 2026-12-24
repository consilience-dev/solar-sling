/* Draws the inventory from `data.js`, which `npm run inventory` writes. It has no build step. */
{
  const { kinds, does, happenings, checks, parts, steps, assets, stills, laser } = window.INVENTORY;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const byId = new Map(assets.map((a) => [a.id, a]));
  const things = assets.filter((a) => a.happens);
  const VERDICT = { yes: 'Yes', part: 'In part', no: 'Not yet', never: 'Never' };
  const PLACES = {
    race: 'Race',
    crossing: 'Crossing',
    voyage: 'Long flight',
    shelf: 'Made, not used yet',
    earlier: 'Slingshot game',
  };
  const count = (list, f) => list.filter(f).length;
  const options = (all) =>
    Object.entries(all)
      .map(([v, t]) => `<option value="${v}">${esc(t)}</option>`)
      .join('');

  const says = ([verdict, words]) =>
    `<span class="v v-${verdict}">${VERDICT[verdict]}.</span> ${esc(words)}`;
  const pips = (step) => {
    const n = Object.keys(steps).indexOf(step) + 1;
    return `<span class="pips" aria-hidden="true">${[1, 2, 3].map((i) => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>`;
  };
  const picture = (a, big, still = a.still) => {
    const file = still && stills[still];
    if (file)
      return `<img class="shot" src="${file}" alt="${esc(a.name)}" ${big ? '' : 'loading="lazy"'} width="640" height="360">`;
    return `<span class="shot">No picture yet</span>`;
  };

  // The sheet.
  const LENSES = { step: 'how finished it is', about: 'what it is', owner: 'who looks after it' };
  for (const [id, { ask }] of Object.entries(checks)) LENSES[`checks.${id}`] = ask.toLowerCase();
  for (const [id, { ask }] of Object.entries(does))
    LENSES[`does.${id}`] = `does it: ${ask.toLowerCase()}`;
  for (const [id, { ask }] of Object.entries(happenings))
    LENSES[`happens.${id}`] = `when it is ${ask.toLowerCase()}`;
  LENSES.variety = 'are there many of it';
  $('lens').innerHTML = options(LENSES);
  $('place').innerHTML = options({ '': 'the whole game', ...PLACES });
  let kind = '';
  /** What the lens says of an asset, or null where it has nothing to say. */
  function seen(a, lens) {
    if (lens === 'step')
      return (
        a.step &&
        `${pips(a.step)}${a.step[0].toUpperCase()}${a.step.slice(1)}${a.missing ? `, ${a.missing} missing` : ''}`
      );
    if (lens === 'about') return esc(a.about);
    if (lens === 'owner') return esc(a.owner);
    if (lens === 'variety') return says(a.variety);
    const [what, id] = lens.split('.');
    if (what === 'checks') return a.checks?.[id] ? says(a.checks[id]) : null;
    if (!a.happens) return null;
    if (what === 'does') return says(a.does[id]);
    const three = a.happens[id];
    if (three.every(([v, w]) => v === three[0][0] && w === three[0][1])) return says(three[0]);
    return Object.values(parts)
      .map((p, i) => `${p}: ${says(three[i])}`)
      .join('<br>');
  }
  const matches = (a) => {
    const words = $('find').value.toLowerCase().split(/\s+/).filter(Boolean);
    const text = `${a.id} ${a.name} ${a.about} ${kinds[a.kind]}`.toLowerCase();
    return (
      (!$('place').value || a.places.includes($('place').value)) &&
      words.every((w) => text.includes(w))
    );
  };
  let shown = [];
  function drawSheet() {
    const lens = $('lens').value;
    const open = assets.filter((a) => matches(a) && (seen(a, lens) ?? null) !== null);
    $('kinds').innerHTML = [['', 'All'], ...Object.entries(kinds)]
      .map(([id, name]) => [id, name, count(open, (a) => !id || a.kind === id)])
      .filter(([id, , n]) => n || id === kind)
      .map(
        ([id, name, n]) =>
          `<button data-kind="${id}" aria-pressed="${id === kind}">${esc(name)}<small>${n}</small></button>`,
      )
      .join('');
    const [what, id] = lens.split('.');
    $('lens-note').innerHTML =
      lens === 'step'
        ? Object.entries(steps)
            .map(([s, t]) => `${pips(s)}${esc(t)}`)
            .join(' &nbsp; ')
        : id
          ? esc({ does, happens: happenings, checks }[what][id].long) +
            (id === 'flight'
              ? ' Things that stand in space, maps and modes answer this.'
              : ' Only things that stand in space answer this.')
          : '';
    shown = [];
    $('sheet').innerHTML =
      Object.entries(kinds)
        .map(([k, name]) => {
          const list = open.filter((a) => a.kind === k && (!kind || kind === k));
          if (!list.length) return '';
          shown.push(...list);
          // A list where most have no picture reads better as lines.
          const small = count(list, (a) => a.still) < list.length / 2;
          return `<h3>${esc(name)}<span>${list.length}</span></h3><div class="${small ? 'small' : ''}"><div class="tiles">${list
            .map(
              (a) =>
                `<button class="tile" data-id="${a.id}">${small ? '' : picture(a)}<span class="name">${esc(a.name)}</span><span class="says">${seen(a, lens)}</span></button>`,
            )
            .join('')}</div></div>`;
        })
        .join('') || '<p class="note">Nothing matches. Clear the search or pick another place.</p>';
  }
  $('kinds').onclick = (e) => {
    const b = e.target.closest('[data-kind]');
    if (!b) return;
    kind = b.dataset.kind;
    drawSheet();
    $('kinds').querySelector('[aria-pressed=true]').focus({ preventScroll: true });
    if (scrollY > $('kinds').offsetTop) $('view-sheet').scrollIntoView();
  };
  for (const id of ['lens', 'place', 'find']) $(id).oninput = drawSheet;

  // One asset.
  const big = (n) =>
    n >= 1e6 || (n < 0.001 && n > 0)
      ? ((e) => `${+(n / 10 ** e).toPrecision(2)} × 10<sup>${e}</sup>`)(Math.floor(Math.log10(n)))
      : n.toLocaleString('en', { maximumSignificantDigits: 3 });
  let current = null;
  function show(id) {
    const a = byId.get(id);
    if (!a) return;
    if (!shown.includes(a)) shown = assets;
    current = a;
    const at = shown.indexOf(a);
    const c = a.colours;
    const n = a.numbers;
    const rows =
      a.happens &&
      [
        ...Object.entries(does).map(
          ([d, { ask }]) =>
            `<tr><td class="name">${ask}</td><td colspan="3">${says(a.does[d])}</td></tr>`,
        ),
        `<tr><th></th>${Object.values(parts)
          .map((p) => `<th>${p}</th>`)
          .join('')}</tr>`,
        ...Object.entries(happenings).map(
          ([h, { ask }]) =>
            `<tr><td class="name">${ask}</td>${a.happens[h].map((x, i) => `<td data-l="${Object.values(parts)[i]}">${says(x)}</td>`).join('')}</tr>`,
        ),
      ].join('');
    const users = a.kind === 'shared' ? assets.filter((o) => o.uses.includes(a.id)) : [];
    const links = (list) =>
      list.map((o) => `<button class="link" data-id="${o.id}">${esc(o.name)}</button>`).join(', ');
    $('card-in').innerHTML = `
      <div class="top"><button data-step="-1" aria-label="Previous">Previous</button><button data-step="1" aria-label="Next">Next</button><span>${at + 1} of ${shown.length}</span><button data-close>Close</button></div>
      ${a.still ? picture(a, true) : ''}
      <h2 id="card-name">${esc(a.name)}</h2>
      <p>${esc(a.about)}</p>
      <p class="says">${esc(kinds[a.kind])}. ${a.places.map((p) => PLACES[p]).join(', ')}.</p>
      ${a.step ? `<p class="says">${pips(a.step)}${esc(steps[a.step])}.</p>` : ''}
      <p class="says">Looked after by “${esc(a.owner)}”.</p>
      ${n ? `<p class="says">${n.radius >= 1e6 ? big(n.radius) : n.radius.toLocaleString('en')} km in radius, ${big(n.mass)} times the mass of the Earth.${n.energy ? ` To blow it apart takes about ${big(n.energy)} times what the Earth would.` : ''}</p>` : ''}
      ${
        a.checks
          ? `<h3>How far it has come</h3>${
              a.far || a.near
                ? `<div class="two">${['far', 'near']
                    .filter((d) => a[d])
                    .map(
                      (d) =>
                        `<figure>${picture(a, true, a[d])}<figcaption>From ${d === 'far' ? 'afar' : 'near'}</figcaption></figure>`,
                    )
                    .join('')}</div>`
                : ''
            }<table class="stack"><tbody>${Object.entries(a.checks)
              .map(([c, x]) => `<tr><td class="name">${checks[c].ask}</td><td>${says(x)}</td></tr>`)
              .join('')}</tbody></table>`
          : ''
      }
      <h3>Many of it?</h3><p>${says(a.variety)}</p>
      ${rows ? `<h3>What it does, and what can happen to it</h3><table class="stack"><tbody>${rows}</tbody></table>` : ''}
      <h3>What it is made of</h3>
      ${a.uses.length ? `<p>Shared: ${links(a.uses.map((u) => byId.get(u)))}.</p>` : ''}
      ${users.length ? `<p>Used by: ${links(users)}.</p>` : ''}
      ${c.data + c.shader ? `<p>Colours: ${c.data} in data, ${c.shader} inside shaders.</p>` : ''}
      <ul>${a.files.map((f) => `<li><code>${esc(f.startsWith('../') ? f.slice(3) : `src/${f}`)}</code></li>`).join('')}</ul>`;
    if (!$('card').open) $('card').showModal();
    $('card').scrollTop = 0;
  }
  const turn = (by) => show(shown[(shown.indexOf(current) + by + shown.length) % shown.length].id);
  document.onclick = (e) => {
    const t = e.target.closest('[data-id],[data-step],[data-close]');
    if (e.target === $('card') || t?.matches('[data-close]')) $('card').close();
    else if (t?.dataset.step) {
      turn(+t.dataset.step);
      $('card').querySelector(`[data-step="${t.dataset.step}"]`).focus();
    } else if (t) show(t.dataset.id);
  };
  $('card').onkeydown = (e) => {
    if (e.key === 'ArrowRight') turn(1);
    if (e.key === 'ArrowLeft') turn(-1);
  };

  // A new ability.
  const rowOf = (name, width, num, id, tone = '') =>
    `<div class="row">${id ? `<button class="link" data-id="${id}">${esc(name)}</button>` : `<b>${esc(name)}</b>`}<span class="track"><i class="${tone}" style="width:${width}%"></i></span><span class="num">${num}</span></div>`;
  $('steps').innerHTML = laser
    .map(([title, text]) => `<li><strong>${esc(title)}</strong><p>${esc(text)}</p></li>`)
    .join('');
  {
    const all = assets.filter((a) => a.id.startsWith('body/') || a.id === 'voyage/phobos');
    const known = all
      .filter((a) => a.numbers.energy)
      .sort((a, b) => a.numbers.energy - b.numbers.energy);
    const log = (a) => Math.log10(a.numbers.energy);
    const [low, high] = [Math.floor(log(known[0])) - 1, log(known.at(-1))];
    $('energy').innerHTML =
      `<div class="rows">${known.map((a) => rowOf(a.name, ((log(a) - low) / (high - low)) * 100, big(a.numbers.energy), a.id)).join('')}${all
        .filter((a) => !a.numbers.energy)
        .map((a) => rowOf(a.name, 0, 'Nothing can', a.id))
        .join('')}</div>`;
  }
  $('happening').innerHTML = options(
    Object.fromEntries(Object.entries(happenings).map(([id, h]) => [id, h.ask.toLowerCase()])),
  );
  $('happening').value = 'broken';
  $('happening').oninput = drawHappening;
  function drawHappening() {
    const id = $('happening').value;
    const names = Object.values(parts);
    $('counts').innerHTML = `<div class="rows">${names
      .map((p, i) => {
        const n = Object.keys(VERDICT).map((v) => [
          v,
          count(things, (t) => t.happens[id][i][0] === v),
        ]);
        return `<div class="row"><b>${p}</b><span class="track">${n.map(([v, c]) => `<i class="b-${v}" style="width:${(c / things.length) * 100}%"></i>`).join('')}</span><span class="num">${n[0][1]} of ${things.length}</span></div>`;
      })
      .join('')}</div><div class="key">${Object.entries(VERDICT)
      .map(([v, t]) => `<span class="v v-${v}">${t}</span>`)
      .join('')}</div>`;
    $('answers').innerHTML =
      `<table class="stack"><thead><tr><th>Thing</th>${names.map((p) => `<th>${p}</th>`).join('')}</tr></thead><tbody>${things
        .map(
          (t) =>
            `<tr><td class="name"><button data-id="${t.id}">${esc(t.name)}</button></td>${t.happens[id].map((x, i) => `<td data-l="${names[i]}">${says(x)}</td>`).join('')}</tr>`,
        )
        .join('')}</tbody></table>`;
  }

  // A new look.
  {
    const used = assets
      .filter((a) => a.kind === 'shared')
      .map((a) => [a, count(assets, (o) => o.uses.includes(a.id))])
      .sort((x, y) => y[1] - x[1]);
    $('shared').innerHTML =
      `<div class="rows">${used.map(([a, n]) => rowOf(a.name, (n / used[0][1]) * 100, `${n} ${n === 1 ? 'asset' : 'assets'}`, a.id)).join('')}</div>`;
    const seenKinds = Object.keys(kinds).filter(
      (k) => !['sound', 'word', 'map', 'mode', 'shared'].includes(k),
    );
    $('own').innerHTML = seenKinds
      .map((k) => {
        const list = assets.filter((a) => a.kind === k);
        return `<h3>${esc(kinds[k])}<span>${list.length}</span></h3><table class="stack"><thead><tr><th>Asset</th><th>Drawn with</th><th class="n">Colours in data</th><th class="n">In shaders</th></tr></thead><tbody>${list
          .map(
            (a) =>
              `<tr><td class="name"><button data-id="${a.id}">${esc(a.name)}</button></td><td data-l="Drawn with">${a.uses.map((u) => esc(byId.get(u).name)).join(', ') || 'Its own files only'}</td><td class="n" data-l="Colours in data">${a.colours.data}</td><td class="n" data-l="Colours in shaders">${a.colours.shader}</td></tr>`,
          )
          .join('')}</tbody></table>`;
      })
      .join('');
  }

  const checked = things.filter((a) => a.step !== 'listed');
  $('sum').textContent =
    `${assets.length} assets. ${things.length} of them stand in space and can be flown at. ${count(things, (a) => a.checks.physics[0] === 'yes')} of these have their physics checked, ${count(things, (a) => a.checks.flight[0] === 'yes')} are accepted in flight, and ${checked.length} are both. ${count(things, (a) => a.step === 'complete') || 'None'} can answer every question yet.`;
  function route() {
    const at = ['ability', 'looks'].includes(location.hash.slice(1))
      ? location.hash.slice(1)
      : 'sheet';
    for (const v of ['sheet', 'ability', 'looks']) $(`view-${v}`).hidden = v !== at;
    for (const a of document.querySelectorAll('nav a'))
      a.toggleAttribute('aria-current', a.hash === `#${at}`);
    if (location.hash) scrollTo(0, 0);
  }
  addEventListener('hashchange', route);
  route();
  drawSheet();
  drawHappening();
}
