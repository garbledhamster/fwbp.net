import test from 'node:test';
import assert from 'node:assert/strict';
import { applyTentAction } from './tent-puzzle.mjs';

const base = () => ({ saveEpoch: 'e', coins: 10, day: { id: 'd' } });
const cmd = (action, extra = {}) => ({ saveEpoch: 'e', dayId: 'd', action, ...extra });
const act = (profile, action, extra, lead = () => null) => applyTentAction(profile, cmd(action, extra), lead);

test('unavailable hints leave choice open; a real hint locks it', () => {
  const no = act(base(), 'hint');
  assert.equal(no.status, 'no-lead');
  assert.equal(no.profile.day.tentChoice, undefined);
  const yes = act(no.profile, 'hint', {}, () => ({ message: 'Pike at A1', cellId: 'A1' }));
  assert.equal(yes.profile.day.tentChoice.branch, 'hint');
  assert.equal(act(yes.profile, 'start').status, 'hint-locked');
});

test('help persists a viable board, rejects stale and invalid swaps, and resumes', () => {
  const started = act(base(), 'start');
  const choice = started.profile.day.tentChoice;
  assert.equal(choice.board.length, 25);
  assert.equal(act(started.profile, 'status').profile.day.tentChoice, choice);
  assert.equal(act(started.profile, 'swap', { from: 0, to: 24, revision: choice.revision }).status, 'invalid-swap');
  assert.equal(act(started.profile, 'reshuffle', { revision: choice.revision - 1 }).status, 'stale-board');
  const shuffle = act(started.profile, 'reshuffle', { revision: choice.revision });
  assert.ok(shuffle.profile.day.tentChoice.revision > choice.revision);
  assert.equal(act(shuffle.profile, 'swap', { from: 0, to: 1, revision: choice.revision }).status, 'stale-board');
});

test('a legal matching swap earns progress and a win credits only once', () => {
  const p = base();
  p.day.tentChoice = { branch: 'help', board: [0,1,0,2,3, 1,0,2,3,0, 2,3,1,0,1, 3,2,0,1,2, 0,1,3,2,3], revision: 2, progress: 9, goal: 12, won: false, seed: 123 };
  const win = act(p, 'swap', { from: 1, to: 6, revision: 2 });
  assert.equal(win.status, 'won');
  assert.equal(win.profile.coins, 15);
  assert.equal(win.profile.day.tentChoice.won, true);
  assert.equal(act(win.profile, 'swap', { from: 1, to: 6, revision: 2 }).profile.coins, 15);
  assert.equal(act(win.profile, 'start').profile.coins, 15);
});

test('stale day and save cannot change or reward the profile', () => {
  const p = base();
  assert.equal(applyTentAction(p, { ...cmd('start'), dayId: 'old' }, () => null).status, 'stale-day');
  assert.equal(applyTentAction(p, { ...cmd('start'), saveEpoch: 'old' }, () => null).status, 'stale-save');
  assert.equal(p.coins, 10);
});

test('new and reshuffled boards always offer a matching neighboring swap', () => {
  for (let day = 0; day < 40; day++) {
    const p = base(); p.day.id = `day-${day}`;
    const call = (profile, action, extra = {}) => applyTentAction(profile, { dayId: p.day.id, saveEpoch: 'e', action, ...extra }, () => null);
    let result = call(p, 'start');
    for (let n = 0; n < 3; n++) {
      const choice = result.profile.day.tentChoice;
      let playable = false;
      for (let from = 0; from < 25; from++) {
        for (const to of [from + 1, from + 5]) {
          const moved = call(result.profile, 'swap', { from, to, revision: choice.revision });
          if (moved.profile.day.tentChoice.progress > choice.progress) playable = true;
        }
      }
      assert.equal(playable, true, `day ${day}, board ${n}`);
      result = call(result.profile, 'reshuffle', { revision: choice.revision });
    }
  }
});
