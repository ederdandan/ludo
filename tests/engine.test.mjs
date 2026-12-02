// Testes do motor de regras (critérios de aceite da SPEC, seção 8).
// Rodar com: node --test tests/engine.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const src = html.match(/\/\/ ENGINE-START([\s\S]*?)\/\/ ENGINE-END/)[1];
const E = new Function(`${src}\nreturn LudoEngine;`)();

// Partida já em andamento, vez do primeiro assento
function game(colors = ['red', 'yellow'], rules = {}, pieces = {}) {
  const s = E.createGame({
    mode: 'solo',
    players: colors.map((c, i) => ({ color: c, name: c, isBot: i > 0, botLevel: 'hard' })),
    rules,
  });
  s.phase = 'playing';
  s.turn.seat = 0;
  Object.assign(s.pieces, pieces);
  return s;
}
const roll = (s, v) => E.roll(s, () => v);
const kinds = (events) => events.map(e => e.kind);
// posição relativa de `color` na casa absoluta `abs`
const relAt = (color, abs) => (abs - E.OFFSET[color] + 52) % 52;

test('1. todos na base, dado 4: NO_MOVES e turno passa', () => {
  const s = game();
  const ev = roll(s, 4);
  assert.ok(kinds(ev).includes('NO_MOVES'));
  assert.equal(s.turn.seat, 1);
  assert.equal(s.turn.awaiting, 'roll');
});

test('2. todos na base, dado 6: peão vai para rel 0 e rola de novo', () => {
  const s = game();
  roll(s, 6);
  assert.deepEqual(s.turn.validMoves, [0, 1, 2, 3]);
  E.move(s, 0);
  assert.equal(s.pieces.red[0], 0);
  assert.equal(s.turn.seat, 0);
  assert.equal(s.turn.awaiting, 'roll');
});

test('3. três 6 seguidos: terceiro não é jogado e turno passa', () => {
  const s = game(undefined, {}, { red: [10, -1, -1, -1] });
  roll(s, 6); E.move(s, 0);
  roll(s, 6); E.move(s, 0);
  assert.equal(s.pieces.red[0], 22);
  const ev = roll(s, 6);
  assert.ok(kinds(ev).includes('THREE_SIXES'));
  assert.equal(s.turn.seat, 1);
  assert.equal(s.pieces.red[0], 22, 'movimentos anteriores permanecem');
  assert.equal(s.turn.consecutiveSixes, 0);
});

test('3b. penalidade dos três 6 devolve o último peão movido com 6', () => {
  const s = game(undefined, { threeSixesPenalty: true }, { red: [10, -1, -1, -1] });
  roll(s, 6); E.move(s, 0);
  roll(s, 6); E.move(s, 0);
  const ev = roll(s, 6);
  assert.equal(ev.find(e => e.kind === 'THREE_SIXES').penalty.from, 22);
  assert.equal(s.pieces.red[0], -1);
});

test('4. peão em rel 53 com dado 5 é inválido (número exato)', () => {
  const s = game(undefined, {}, { red: [53, 10, -1, -1] });
  roll(s, 5);
  assert.deepEqual(s.turn.validMoves, [1]);
});

test('4b. número exato desligado: excedente é ignorado', () => {
  const s = game(undefined, { exactFinish: false }, { red: [53, 10, -1, -1] });
  roll(s, 5);
  assert.deepEqual(s.turn.validMoves, [0, 1]);
  E.move(s, 0);
  assert.equal(s.pieces.red[0], 56);
});

test('5. peão em rel 53 com dado 3 chega ao centro e ganha rolagem extra', () => {
  const s = game(undefined, {}, { red: [53, 10, -1, -1] });
  roll(s, 3);
  const ev = E.move(s, 0);
  assert.equal(s.pieces.red[0], 56);
  assert.ok(kinds(ev).includes('PIECE_HOME'));
  assert.equal(s.turn.seat, 0);
  assert.equal(s.turn.awaiting, 'roll');
});

test('6. captura em casa não segura: adversário volta à base e rolagem extra', () => {
  const s = game(undefined, {}, { red: [10, -1, -1, -1], yellow: [relAt('yellow', 14), -1, -1, -1] });
  roll(s, 4);
  const ev = E.move(s, 0);
  assert.ok(kinds(ev).includes('CAPTURE'));
  assert.equal(s.pieces.yellow[0], -1);
  assert.equal(s.turn.seat, 0);
  assert.equal(s.turn.awaiting, 'roll');
});

test('7. parar na estrela com adversário: coexistem', () => {
  const s = game(undefined, {}, { red: [4, -1, -1, -1], yellow: [relAt('yellow', 8), -1, -1, -1] });
  roll(s, 4);
  const ev = E.move(s, 0);
  assert.ok(!kinds(ev).includes('CAPTURE'));
  assert.equal(E.absPos('red', s.pieces.red[0]), 8);
  assert.equal(E.absPos('yellow', s.pieces.yellow[0]), 8);
});

test('8. sair da base com adversário na casa de saída: coexistem', () => {
  const s = game(undefined, {}, { yellow: [relAt('yellow', 0), -1, -1, -1] });
  roll(s, 6);
  const ev = E.move(s, 0);
  assert.ok(!kinds(ev).includes('CAPTURE'));
  assert.equal(s.pieces.red[0], 0);
  assert.equal(E.absPos('yellow', s.pieces.yellow[0]), 0);
});

test('9. atravessar casa com adversário sem parar: sem captura', () => {
  const s = game(undefined, {}, { red: [10, -1, -1, -1], yellow: [relAt('yellow', 12), -1, -1, -1] });
  roll(s, 4);
  E.move(s, 0);
  assert.equal(s.pieces.red[0], 14);
  assert.equal(E.absPos('yellow', s.pieces.yellow[0]), 12);
});

test('10. Vermelho em rel 50 com dado 1 entra na reta (7,1)', () => {
  const s = game(undefined, {}, { red: [50, -1, -1, -1] });
  roll(s, 1);
  E.move(s, 0);
  assert.equal(s.pieces.red[0], 51);
  assert.deepEqual(E.pointOf('red', 51, 0), [7.5, 1.5]);
});

test('10b. retas finais de todas as cores começam na casa certa', () => {
  assert.deepEqual(E.pointOf('green', 51, 0), [1.5, 7.5]);
  assert.deepEqual(E.pointOf('yellow', 51, 0), [7.5, 13.5]);
  assert.deepEqual(E.pointOf('blue', 51, 0), [13.5, 7.5]);
  // rel 50 de cada cor é a casa de entrada da reta
  assert.equal(E.absPos('green', 50), 11);
  assert.equal(E.absPos('yellow', 50), 24);
  assert.equal(E.absPos('blue', 50), 37);
});

test('11. captura com 6 concede apenas uma rolagem extra', () => {
  const s = game(undefined, {}, { red: [8, -1, -1, -1], yellow: [relAt('yellow', 14), -1, -1, -1] });
  roll(s, 6);
  const ev = E.move(s, 0);
  assert.equal(ev.filter(e => e.kind === 'EXTRA').length, 1);
  roll(s, 2);
  E.move(s, 0);
  assert.equal(s.turn.seat, 1, 'depois do 2 a vez passa');
});

test('12. jogador termina com jogada que daria extra: vez passa ao próximo', () => {
  const s = game(['red', 'green', 'yellow'], {}, { red: [56, 56, 56, 53] });
  roll(s, 3);
  const ev = E.move(s, 3);
  assert.ok(kinds(ev).includes('PLAYER_FINISHED'));
  assert.equal(s.seats[0].finishedRank, 1);
  assert.equal(s.turn.seat, 1);
  assert.equal(s.phase, 'playing');
});

test('12b. turnos pulam jogadores que já terminaram', () => {
  const s = game(['red', 'green', 'yellow'], {}, { red: [56, 56, 56, 56] });
  s.seats[0].finishedRank = 1;
  s.ranking = [0];
  s.turn.seat = 2;
  roll(s, 2);
  assert.equal(s.turn.seat, 1);
});

test('12c. com 2 jogadores, o primeiro a terminar encerra a partida', () => {
  const s = game(undefined, {}, { red: [56, 56, 56, 53] });
  roll(s, 3);
  const ev = E.move(s, 3);
  assert.ok(kinds(ev).includes('GAME_OVER'));
  assert.equal(s.phase, 'finished');
  assert.deepEqual(s.ranking, [0, 1]);
});

test('12d. encerrar no 1º vencedor ordena o resto pelo progresso', () => {
  const s = game(['red', 'green', 'yellow'], { endOnFirstWinner: true },
    { red: [56, 56, 56, 53], green: [5, -1, -1, -1], yellow: [30, 20, -1, -1] });
  roll(s, 3);
  E.move(s, 3);
  assert.equal(s.phase, 'finished');
  assert.deepEqual(s.ranking, [0, 2, 1]);
});

test('17. distribuição padrão de cores', () => {
  assert.deepEqual(E.defaultColorsFor(2), ['red', 'yellow']);
  assert.deepEqual(E.defaultColorsFor(3), ['red', 'green', 'yellow']);
});

test('19. Modo Solo, 1 adversário, jogador Vermelho: bot no Amarelo', () => {
  assert.deepEqual(E.seatColorsFor('red', 1), ['red', 'yellow']);
  assert.deepEqual(E.seatColorsFor('green', 1), ['green', 'blue']);
});

test('20. Modo Solo, 3 adversários: 4 cores ocupadas', () => {
  assert.deepEqual(E.seatColorsFor('blue', 3).sort(), ['blue', 'green', 'red', 'yellow']);
  assert.deepEqual(E.seatColorsFor('green', 2), ['green', 'yellow', 'blue']);
});

test('22. bot Difícil prefere captura a sair da base', () => {
  const s = game(['red', 'yellow'], {}, { red: [-1, 9, -1, -1], yellow: [relAt('yellow', 15), -1, -1, -1] });
  roll(s, 6);
  assert.ok(s.turn.validMoves.includes(0) && s.turn.validMoves.includes(1));
  assert.equal(E.chooseMove(s, 'hard'), 1);
});

test('23. bot Difícil prefere a estrela a uma casa ameaçada', () => {
  const s = game(['red', 'green'], {}, { red: [3, 20, 56, 56], green: [relAt('green', 22), -1, -1, -1] });
  roll(s, 5);
  assert.deepEqual(s.turn.validMoves, [0, 1]);
  assert.equal(E.chooseMove(s, 'hard'), 0);
});

test('bot Médio segue as prioridades: captura antes de chegar ao centro', () => {
  const s = game(['red', 'yellow'], {}, { red: [52, 10, -1, -1], yellow: [relAt('yellow', 14), -1, -1, -1] });
  roll(s, 4);
  assert.equal(E.chooseMove(s, 'medium'), 1);
});

test('bot Médio foge de ameaça quando não há nada melhor', () => {
  // peão 0 em abs 20 ameaçado por amarelo em abs 17; peão 1 em abs 30 livre
  const s = game(['red', 'yellow'], {}, { red: [20, 30, -1, -1], yellow: [relAt('yellow', 17), -1, -1, -1] });
  roll(s, 4);
  assert.equal(E.chooseMove(s, 'medium'), 0);
});

test('bot Fácil sempre devolve um movimento válido', () => {
  const s = game(['red', 'yellow'], {}, { red: [5, 10, 20, -1] });
  roll(s, 3);
  for (let k = 0; k < 50; k++) assert.ok(s.turn.validMoves.includes(E.chooseMove(s, 'easy')));
});

test('bloqueio: barreira adversária impede ultrapassar', () => {
  const y = relAt('yellow', 12);
  const s = game(['red', 'yellow'], { blocks: true }, { red: [10, -1, -1, -1], yellow: [y, y, -1, -1] });
  roll(s, 4);
  assert.deepEqual(s.turn.validMoves, []);
});

test('bloqueio: barreira na casa de saída impede sair da base', () => {
  const y = relAt('yellow', 0);
  const s = game(['red', 'yellow'], { blocks: true }, { yellow: [y, y, -1, -1] });
  roll(s, 6);
  assert.deepEqual(s.turn.validMoves, []);
  assert.equal(s.turn.seat, 0, 'com 6 sem movimento, rola de novo');
});

test('sair com 1 quando a regra da casa está ativa', () => {
  const s = game(undefined, { exitOn: [1, 6] });
  roll(s, 1);
  assert.deepEqual(s.turn.validMoves, [0, 1, 2, 3]);
  E.move(s, 0);
  assert.equal(s.pieces.red[0], 0);
  assert.equal(s.turn.seat, 1, 'sair com 1 não dá rolagem extra');
});

test('sem bônus de captura: capturar com dado comum passa a vez', () => {
  const s = game(undefined, { captureBonus: false }, { red: [10, -1, -1, -1], yellow: [relAt('yellow', 14), -1, -1, -1] });
  roll(s, 4);
  E.move(s, 0);
  assert.equal(s.pieces.yellow[0], -1);
  assert.equal(s.turn.seat, 1);
});

test('modo rápido começa com 1 peão na saída', () => {
  const s = E.createGame({ players: [{ color: 'red' }, { color: 'yellow' }], rules: { quickMode: true } });
  assert.deepEqual(s.pieces.red, [0, -1, -1, -1]);
});

test('sorteio inicial: empate no maior valor rola de novo só entre empatados', () => {
  const s = E.createGame({ players: [{ color: 'red' }, { color: 'green' }, { color: 'yellow' }] });
  const seq = [5, 5, 2, 3, 6];
  const res = E.chooseFirst(s, () => seq.shift());
  assert.equal(res.rounds.length, 2);
  assert.deepEqual(res.rounds[1].map(x => x.seat), [0, 1]);
  assert.equal(res.winner, 1);
  assert.equal(s.turn.seat, 1);
});

test('intenções fora de hora são rejeitadas', () => {
  const s = game();
  assert.equal(E.move(s, 0), null, 'mover antes de rolar');
  roll(s, 6);
  assert.equal(E.roll(s, () => 3), null, 'rolar quando deve mover');
  assert.equal(E.move(s, 9), null, 'peão inexistente');
});

test('dado com crypto fica entre 1 e 6 e cobre todos os valores', () => {
  const seen = new Set();
  for (let k = 0; k < 2000; k++) {
    const v = E.cryptoRng();
    assert.ok(v >= 1 && v <= 6);
    seen.add(v);
  }
  assert.equal(seen.size, 6);
});

test('partidas inteiras entre bots terminam com ranking completo', () => {
  for (const level of ['easy', 'medium', 'hard']) {
    const s = E.createGame({
      players: E.COLORS.map(c => ({ color: c, name: c, isBot: true, botLevel: level })),
    });
    E.chooseFirst(s);
    let guard = 0;
    while (s.phase === 'playing' && guard++ < 20000) {
      if (s.turn.awaiting === 'roll') E.roll(s);
      else E.move(s, E.chooseMove(s, level));
    }
    assert.equal(s.phase, 'finished', `nível ${level}`);
    assert.equal(s.ranking.length, 4);
    assert.equal(new Set(s.ranking).size, 4);
  }
});

test('duplas: quem terminou move os peões do parceiro e parceiros não se capturam', () => {
  const s = game(['red', 'green', 'yellow', 'blue'], { teams: true },
    { red: [56, 56, 56, 56], yellow: [10, -1, -1, -1], green: [-1, -1, -1, -1], blue: [-1, -1, -1, -1] });
  assert.equal(E.playColor(s, 0), 'yellow');
  roll(s, 3);
  assert.deepEqual(s.turn.validMoves, [0]);
  E.move(s, 0);
  assert.equal(s.pieces.yellow[0], 13);
});

test('duplas: a dupla que leva os 8 peões vence', () => {
  const s = game(['red', 'green', 'yellow', 'blue'], { teams: true },
    { red: [56, 56, 56, 56], yellow: [56, 56, 56, 53] });
  roll(s, 3);
  const ev = E.move(s, 3);
  assert.ok(kinds(ev).includes('TEAM_FINISHED'));
  assert.equal(s.phase, 'finished');
  assert.deepEqual(s.seats.map(x => x.finishedRank), [1, 2, 1, 2]);
});

test('duplas: encerrar antes do fim classifica por dupla', () => {
  const s = game(['red', 'green', 'yellow', 'blue'], { teams: true },
    { red: [30, -1, -1, -1], yellow: [20, -1, -1, -1], green: [5, -1, -1, -1], blue: [-1, -1, -1, -1] });
  E.endEarly(s);
  assert.deepEqual(s.seats.map(x => x.finishedRank), [1, 2, 1, 2]);
});

test('abandono: peões saem, a vez pula o assento e ele termina em último', () => {
  const s = game(['red', 'green', 'yellow'], {}, { green: [5, 12, -1, -1] });
  const ev = E.forfeit(s, 1);
  assert.ok(kinds(ev).includes('FORFEIT'));
  assert.deepEqual(s.pieces.green, [-1, -1, -1, -1]);
  assert.equal(s.seats[1].out, true);
  assert.equal(s.turn.seat, 0, 'não era a vez dele: nada muda');
  roll(s, 4); // vermelho sem peões fora: passa a vez
  assert.equal(s.turn.seat, 2, 'pula o assento que saiu');
  E.endEarly(s);
  assert.equal(s.ranking[s.ranking.length - 1], 1);
});

test('abandono na própria vez passa a vez', () => {
  const s = game(['red', 'green', 'yellow']);
  E.forfeit(s, 0);
  assert.equal(s.turn.seat, 1);
  assert.equal(s.turn.awaiting, 'roll');
});

test('abandono com 2 jogadores encerra a partida', () => {
  const s = game();
  const ev = E.forfeit(s, 0);
  assert.ok(kinds(ev).includes('GAME_OVER'));
  assert.equal(s.phase, 'finished');
  assert.deepEqual(s.ranking, [1, 0]);
});

test('abandono não vale no modo duplas nem duas vezes', () => {
  const t = game(['red', 'green', 'yellow', 'blue'], { teams: true });
  assert.equal(E.forfeit(t, 0), null);
  const s = game(['red', 'green', 'yellow']);
  E.forfeit(s, 1);
  assert.equal(E.forfeit(s, 1), null);
});

// ---------- Mesa de 5 e 6 lugares ----------
for (const arms of [5, 6]) {
  const g = E.geometry(arms);
  const colors = E.ALL_COLORS.slice(0, arms);

  test(`mesa de ${arms}: pista de ${13 * arms} casas, saídas a cada 13 e reta ao fim da volta`, () => {
    assert.equal(g.trackLen, 13 * arms);
    assert.equal(g.lastMain, 13 * arms - 2);
    assert.equal(g.goal, g.lastMain + 6);
    colors.forEach((c, k) => {
      assert.equal(E.absPos(c, 0, g), 13 * k);
      assert.ok(g.safe.has(13 * k) && g.safe.has(13 * k + 8));
      // a última casa da pista fica colada na primeira da reta final
      const [a, b] = [E.pointOf(c, g.lastMain, 0, g), E.pointOf(c, g.lastMain + 1, 0, g)];
      assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) <= 1.0001);
    });
  });

  test(`mesa de ${arms}: casas vizinhas, sem sobreposição e dentro da mesa`, () => {
    const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    for (let t = 0; t < g.trackLen; t++) assert.ok(d(g.track[t], g.track[(t + 1) % g.trackLen]) < 1.5);
    const all = [...g.track, ...colors.flatMap(c => g.home[c])];
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) assert.ok(d(all[i], all[j]) > 0.99);
    for (const p of all.concat(colors.flatMap(c => g.slots[c]))) assert.ok(p.every(v => v > 0.5 && v < g.size - 0.5));
  });

  test(`mesa de ${arms}: volta completa e chegada ao centro com dado exato`, () => {
    const s = E.createGame({ arms, players: [{ color: colors[arms - 1] }, { color: 'red', isBot: true }] });
    assert.equal(s.arms, arms);
    s.phase = 'playing';
    s.turn.seat = 1; // assentos em ordem de cor: red, depois a última cor
    const last = colors[arms - 1];
    assert.equal(s.seats[1].color, last);
    s.pieces[last] = [g.lastMain, g.goal, g.goal, g.goal];
    roll(s, 6);
    assert.deepEqual(s.turn.validMoves, [0]);
    const ev = E.move(s, 0);
    assert.equal(s.pieces[last][0], g.goal);
    assert.ok(kinds(ev).includes('PLAYER_FINISHED'));
  });

  test(`mesa de ${arms}: captura atravessando o fim da pista (abs volta a 0)`, () => {
    const s = E.createGame({ arms, players: [{ color: 'red' }, { color: 'green' }] });
    s.phase = 'playing';
    s.turn.seat = 1; // verde
    const relGreen = g.trackLen - 13 - 2; // abs = trackLen - 2
    const relRed = 1; // abs 1
    s.pieces.green = [relGreen, -1, -1, -1];
    s.pieces.red = [relRed, -1, -1, -1];
    roll(s, 3);
    const ev = E.move(s, 0);
    assert.equal(E.absPos('green', s.pieces.green[0], g), 1);
    assert.ok(kinds(ev).includes('CAPTURE'));
    assert.equal(s.pieces.red[0], -1);
  });
}

test('mesa de 6: duplas ficam desligadas e lugares se espalham no Modo Solo', () => {
  const players = ['red', 'green', 'yellow', 'blue'].map(color => ({ color }));
  assert.equal(E.createGame({ arms: 6, players, rules: { teams: true } }).rules.teams, false);
  assert.deepEqual(E.seatColorsFor('red', 1, 6), ['red', 'blue']);
  assert.deepEqual(E.seatColorsFor('red', 2, 6), ['red', 'yellow', 'purple']);
  assert.equal(new Set(E.seatColorsFor('green', 4, 5)).size, 5);
});

test('mesa inválida volta à clássica; jogadores demais aumentam a mesa', () => {
  assert.equal(E.createGame({ arms: 7, players: [{ color: 'red' }, { color: 'green' }] }).arms, 4);
  const five = ['red', 'green', 'yellow', 'blue', 'purple'].map(color => ({ color }));
  assert.equal(E.createGame({ arms: 4, players: five }).arms, 5);
});

// ---------- Partida com 2 dados ----------
const seq = (...vals) => () => vals.shift();
function game2(pieces = {}, rules = {}, colors = ['red', 'yellow']) {
  return game(colors, { dice: 2, ...rules }, pieces);
}

test('2 dados: cada dado é um movimento, em peões diferentes', () => {
  const s = game2({ red: [10, 20, -1, -1] });
  E.roll(s, seq(3, 5));
  assert.deepEqual(s.turn.dice, [3, 5]);
  assert.deepEqual(s.turn.validMoves, [0, 1]);
  E.move(s, 0, 1); // peão 0 anda 5
  assert.equal(s.pieces.red[0], 15);
  assert.equal(s.turn.seat, 0, 'ainda falta o outro dado');
  assert.equal(s.turn.awaiting, 'move');
  assert.deepEqual(s.turn.options.map(o => o[1]), [0, 0]);
  E.move(s, 1, 0); // peão 1 anda 3
  assert.equal(s.pieces.red[1], 23);
  assert.equal(s.turn.seat, 1, 'sem dupla, a vez passa');
});

test('2 dados: os dois dados no mesmo peão somam', () => {
  const s = game2({ red: [10, -1, -1, -1] });
  E.roll(s, seq(2, 4));
  E.move(s, 0); // sem dado indicado: usa o maior
  assert.equal(s.pieces.red[0], 14);
  E.move(s, 0);
  assert.equal(s.pieces.red[0], 16);
  assert.equal(s.turn.seat, 1);
});

test('2 dados: sai da base com 6 em um dado e anda com o outro', () => {
  const s = game2();
  E.roll(s, seq(6, 4));
  assert.deepEqual(s.turn.options, [[0, 0], [1, 0], [2, 0], [3, 0]], 'só o 6 tira da base');
  E.move(s, 2, 0);
  assert.equal(s.pieces.red[2], 0);
  assert.deepEqual(s.turn.options, [[2, 1]], 'o 4 só serve ao peão que saiu');
  E.move(s, 2, 1);
  assert.equal(s.pieces.red[2], 4);
  assert.equal(s.turn.seat, 1);
});

test('2 dados: soma 6 (2+4) não tira da base', () => {
  const s = game2();
  const ev = E.roll(s, seq(2, 4));
  assert.ok(kinds(ev).includes('NO_MOVES'));
  assert.equal(s.turn.seat, 1);
});

test('2 dados: dupla dá outra jogada, mesmo sem movimento', () => {
  const s = game2();
  const ev = E.roll(s, seq(3, 3));
  assert.ok(kinds(ev).includes('NO_MOVES'));
  assert.equal(ev.find(e => e.kind === 'EXTRA').reason, 'double');
  assert.equal(s.turn.seat, 0);
  assert.equal(s.turn.awaiting, 'roll');
});

test('2 dados: dupla de 6 tira dois peões e joga de novo', () => {
  const s = game2();
  E.roll(s, seq(6, 6));
  E.move(s, 0); E.move(s, 1);
  assert.deepEqual(s.pieces.red.slice(0, 2), [0, 0]);
  assert.equal(s.turn.seat, 0);
  assert.equal(s.turn.awaiting, 'roll');
});

test('2 dados: três duplas seguidas perdem a vez', () => {
  const s = game2({ red: [10, -1, -1, -1] });
  E.roll(s, seq(2, 2)); E.move(s, 0); E.move(s, 0);
  E.roll(s, seq(4, 4)); E.move(s, 0); E.move(s, 0);
  const ev = E.roll(s, seq(1, 1));
  const three = ev.find(e => e.kind === 'THREE_SIXES');
  assert.ok(three && three.doubles);
  assert.equal(s.turn.seat, 1);
});

test('2 dados: dado sem jogada é perdido', () => {
  // peão em rel 53: o 3 leva ao centro; o 5 não cabe (número exato)
  const s = game2({ red: [53, 56, 56, -1] });
  E.roll(s, seq(5, 3));
  assert.deepEqual(s.turn.options, [[0, 1]]);
  const ev = E.move(s, 0, 1);
  assert.equal(s.pieces.red[0], 56);
  // chegou ao centro (bônus) mas o 5 não tem uso: dado perdido e joga de novo pelo bônus
  assert.ok(kinds(ev).includes('DIE_LOST'));
  assert.equal(ev.find(e => e.kind === 'EXTRA').reason, 'bonus');
  assert.equal(s.turn.seat, 0);
});

test('2 dados: captura com o primeiro dado e bônus só depois do segundo', () => {
  const s = game2({ red: [10, 30, -1, -1], yellow: [relAt('yellow', 14), -1, -1, -1] });
  E.roll(s, seq(4, 1));
  const ev = E.move(s, 0, 0);
  assert.ok(kinds(ev).includes('CAPTURE'));
  assert.equal(s.turn.awaiting, 'move', 'ainda usa o 1');
  const ev2 = E.move(s, 1, 1);
  assert.equal(ev2.find(e => e.kind === 'EXTRA').reason, 'bonus');
  assert.equal(s.turn.seat, 0);
});

test('2 dados: dado inválido para o peão é rejeitado', () => {
  const s = game2({ red: [10, -1, -1, -1] });
  E.roll(s, seq(6, 4));
  assert.equal(E.move(s, 1, 1), null, 'o 4 não tira peão da base');
  assert.ok(E.move(s, 1, 0));
});

test('2 dados: robôs devolvem sempre uma combinação válida', () => {
  for (const level of ['easy', 'medium', 'hard']) {
    for (let k = 0; k < 30; k++) {
      const s = game2({ red: [5, 20, -1, 40], yellow: [relAt('yellow', 9), -1, -1, -1] });
      E.roll(s, seq(1 + (k % 6), 1 + ((k * 5) % 6)));
      while (s.turn.seat === 0 && s.turn.awaiting === 'move') {
        const a = E.chooseAction(s, level);
        assert.ok(a && s.turn.options.some(o => o[0] === a.piece && o[1] === a.die), `${level}: ${JSON.stringify(a)}`);
        assert.ok(E.move(s, a.piece, a.die));
      }
    }
  }
});

test('2 dados: partidas inteiras entre robôs terminam (4, 5 e 6 lugares)', () => {
  for (const arms of [4, 5, 6]) {
    const colors = E.ALL_COLORS.slice(0, arms);
    const s = E.createGame({ arms, rules: { dice: 2 }, players: colors.map(color => ({ color, isBot: true, botLevel: 'hard' })) });
    E.chooseFirst(s);
    let guard = 0;
    while (s.phase === 'playing' && guard++ < 20000) {
      if (s.turn.awaiting === 'roll') E.roll(s);
      else { const a = E.chooseAction(s, 'hard'); assert.ok(E.move(s, a.piece, a.die)); }
    }
    assert.equal(s.phase, 'finished', `mesa de ${arms}`);
  }
});

test('1 dado continua sendo o padrão', () => {
  const s = E.createGame({ players: [{ color: 'red' }, { color: 'yellow' }] });
  assert.equal(s.rules.dice, 1);
  assert.equal(E.createGame({ players: [{ color: 'red' }, { color: 'yellow' }], rules: { dice: 7 } }).rules.dice, 1);
});
