import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyBallDelivery,
  buildOverSummaries,
  calculateRunRate,
  createInitialMatchState,
  formatOvers,
  getRunsBucket,
  scorePrediction,
} from './cricketEngine';

function makeTestState(maxOvers = 2) {
  return createInitialMatchState({
    matchId: 'test-match',
    title: 'India A vs Australia A',
    shortTitle: 'IND-A vs AUS-A',
    series: 'Test Series',
    format: 'T20',
    maxOvers,
    venue: 'Wankhede Stadium',
    teamA: 'India A',
    teamAShort: 'IND-A',
    teamAColor: '#3B82F6',
    teamB: 'Australia A',
    teamBShort: 'AUS-A',
    teamBColor: '#F4D35E',
    tossSummary: 'IND-A won toss and bat',
    isDemo: true,
    sourceType: 'SIMULATOR',
    teamABatters: ['Batter1', 'Batter2', 'Batter3', 'Batter4', 'Batter5', 'Batter6', 'Batter7', 'Batter8', 'Batter9', 'Batter10', 'Batter11'],
    teamABowlers: ['BowlerA1', 'BowlerA2', 'BowlerA3'],
    teamBBatters: ['Opp1', 'Opp2', 'Opp3', 'Opp4', 'Opp5', 'Opp6', 'Opp7', 'Opp8', 'Opp9', 'Opp10', 'Opp11'],
    teamBBowlers: ['BowlerB1', 'BowlerB2', 'BowlerB3'],
  });
}

test('formatOvers avoids decimal floating point bugs', () => {
  assert.equal(formatOvers(0), '0.0');
  assert.equal(formatOvers(5), '0.5');
  assert.equal(formatOvers(6), '1.0');
  assert.equal(formatOvers(119), '19.5');
  assert.equal(formatOvers(120), '20.0');
});

test('run rate handles zero balls safely', () => {
  assert.equal(calculateRunRate(10, 0), 0);
  assert.equal(calculateRunRate(12, 6), 12);
  assert.equal(calculateRunRate(45, 30), 9);
});

test('wides and no-balls do not increment legalBalls', () => {
  let state = makeTestState();
  const r1 = applyBallDelivery(state, { eventId: 'e1', seq: 1, extraType: 'wide', extraRuns: 1 });
  assert.equal(r1.applied, true);
  assert.equal(r1.state.innings[0].runs, 1);
  assert.equal(r1.state.innings[0].legalBalls, 0);
  assert.equal(r1.state.innings[0].overs, '0.0');
  assert.equal(r1.state.innings[0].extras.wides, 1);
  assert.equal(r1.state.innings[0].battingCard[0].balls, 0);

  const r2 = applyBallDelivery(r1.state, { eventId: 'e2', seq: 2, extraType: 'noball', runsOffBat: 4, extraRuns: 1 });
  assert.equal(r2.state.innings[0].runs, 6);
  assert.equal(r2.state.innings[0].legalBalls, 0);
  assert.equal(r2.state.innings[0].extras.noBalls, 1);
  assert.equal(r2.state.innings[0].battingCard[0].runs, 4);
  assert.equal(r2.state.innings[0].battingCard[0].fours, 1);
});

test('byes and legbyes do not credit batter or bowler conceded runs', () => {
  let state = makeTestState();
  const r1 = applyBallDelivery(state, { eventId: 'b1', seq: 1, extraType: 'bye', extraRuns: 2 });
  assert.equal(r1.state.innings[0].runs, 2);
  assert.equal(r1.state.innings[0].legalBalls, 1);
  assert.equal(r1.state.innings[0].battingCard[0].runs, 0);
  assert.equal(r1.state.innings[0].bowlingCard[0].runsConceded, 0);

  const r2 = applyBallDelivery(r1.state, { eventId: 'b2', seq: 2, extraType: 'legbye', extraRuns: 1 });
  assert.equal(r2.state.innings[0].runs, 3);
  assert.equal(r2.state.innings[0].legalBalls, 2);
  assert.equal(r2.state.innings[0].striker, 'Batter2'); // rotated on odd leg bye
});

test('strike rotates on odd runs and end of over', () => {
  let state = makeTestState();
  state = applyBallDelivery(state, { eventId: 's1', seq: 1, runsOffBat: 1 }).state;
  assert.equal(state.innings[0].striker, 'Batter2');

  // 4 should NOT rotate strike
  state = applyBallDelivery(state, { eventId: 's2', seq: 2, runsOffBat: 4 }).state;
  assert.equal(state.innings[0].striker, 'Batter2');

  // 4 more dot balls finish over 0 -> end of over swaps strike back to Batter1
  state = applyBallDelivery(state, { eventId: 's3', seq: 3, runsOffBat: 0 }).state;
  state = applyBallDelivery(state, { eventId: 's4', seq: 4, runsOffBat: 0 }).state;
  state = applyBallDelivery(state, { eventId: 's5', seq: 5, runsOffBat: 0 }).state;
  const overEnd = applyBallDelivery(state, { eventId: 's6', seq: 6, runsOffBat: 0 });
  assert.equal(overEnd.overCompleted, true);
  assert.equal(overEnd.completedOverNumber, 0);
  assert.equal(overEnd.completedOverRuns, 5);
  assert.equal(overEnd.state.innings[0].overs, '1.0');
  assert.equal(overEnd.state.innings[0].striker, 'Batter1');
  assert.equal(overEnd.state.innings[0].currentBowler, 'BowlerB2');
});

test('run_out does not credit wicket to bowler while bowled does', () => {
  let state = makeTestState();
  state = applyBallDelivery(state, {
    eventId: 'w1',
    seq: 1,
    isWicket: true,
    wicketType: 'run_out',
    dismissedBatter: 'striker',
  }).state;
  assert.equal(state.innings[0].wickets, 1);
  assert.equal(state.innings[0].bowlingCard[0].wickets, 0);
  assert.equal(state.innings[0].striker, 'Batter3');

  state = applyBallDelivery(state, {
    eventId: 'w2',
    seq: 2,
    isWicket: true,
    wicketType: 'bowled',
    dismissedBatter: 'striker',
  }).state;
  assert.equal(state.innings[0].wickets, 2);
  assert.equal(state.innings[0].bowlingCard[0].wickets, 1);
  assert.equal(state.innings[0].fallOfWickets.length, 2);
});

test('duplicate eventId or stale seq is ignored idempotently', () => {
  let state = makeTestState();
  const first = applyBallDelivery(state, { eventId: 'dup1', seq: 1, runsOffBat: 6 });
  const dupId = applyBallDelivery(first.state, { eventId: 'dup1', seq: 2, runsOffBat: 6 });
  const staleSeq = applyBallDelivery(first.state, { eventId: 'dup2', seq: 1, runsOffBat: 6 });

  assert.equal(dupId.applied, false);
  assert.equal(dupId.duplicate, true);
  assert.equal(staleSeq.applied, false);
  assert.equal(staleSeq.duplicate, true);
  assert.equal(first.state.innings[0].runs, 6);
});

test('innings closes at maxOvers and second innings chases target accurately', () => {
  let state = makeTestState(1);
  for (let i = 1; i <= 6; i++) {
    state = applyBallDelivery(state, { eventId: `i1-${i}`, seq: i, runsOffBat: 1 }).state;
  }
  assert.equal(state.innings[0].isComplete, true);
  assert.equal(state.currentInnings, 2);
  assert.equal(state.target, 7);

  // Hit 6 then 1 to win with 4 balls remaining
  state = applyBallDelivery(state, { eventId: 'i2-1', seq: 7, runsOffBat: 6 }).state;
  assert.equal(state.runsNeeded, 1);
  const finish = applyBallDelivery(state, { eventId: 'i2-2', seq: 8, runsOffBat: 1 });
  assert.equal(finish.matchCompleted, true);
  assert.equal(finish.state.status, 'completed');
  assert.match(finish.state.resultSummary, /AUS-A won by 10 wickets/);
});

test('prediction buckets and scoring return 10 / 3 / 0 accurately', () => {
  assert.equal(getRunsBucket(0), '0-5');
  assert.equal(getRunsBucket(5), '0-5');
  assert.equal(getRunsBucket(6), '6-10');
  assert.equal(getRunsBucket(10), '6-10');
  assert.equal(getRunsBucket(11), '11+');

  assert.deepEqual(scorePrediction('0-5', 4), { actualBucket: '0-5', points: 10 });
  assert.deepEqual(scorePrediction('6-10', 4), { actualBucket: '0-5', points: 3 });
  assert.deepEqual(scorePrediction('0-5', 14), { actualBucket: '11+', points: 0 });
  assert.deepEqual(scorePrediction('11+', 9), { actualBucket: '6-10', points: 3 });
});

test('buildOverSummaries tracks cumulative runs and labels cleanly', () => {
  let state = makeTestState(1);
  const balls = [];
  let res = applyBallDelivery(state, { eventId: 'g1', seq: 1, runsOffBat: 4 });
  state = res.state;
  balls.push(res.ball!);
  res = applyBallDelivery(state, { eventId: 'g2', seq: 2, isWicket: true, wicketType: 'bowled' });
  state = res.state;
  balls.push(res.ball!);
  const summaries = buildOverSummaries(balls);
  assert.equal(summaries.length, 1);
  assert.equal(summaries[0].runs, 4);
  assert.equal(summaries[0].wickets, 1);
  assert.deepEqual(summaries[0].balls, ['4', 'W']);
});

test('completed defending victory zeroes runsNeeded and ballsRemaining and uses singular run', () => {
  let state = makeTestState(1);
  for (let i = 1; i <= 6; i++) {
    state = applyBallDelivery(state, { eventId: `def1-${i}`, seq: i, runsOffBat: 1 }).state;
  }
  assert.equal(state.target, 7);
  // Chasing side finishes on 5/0 -> loses by 1 run
  state = applyBallDelivery(state, { eventId: 'def2-1', seq: 7, runsOffBat: 4 }).state;
  state = applyBallDelivery(state, { eventId: 'def2-2', seq: 8, runsOffBat: 1 }).state;
  for (let i = 3; i <= 5; i++) {
    state = applyBallDelivery(state, { eventId: `def2-${i}`, seq: 6 + i, runsOffBat: 0 }).state;
  }
  const last = applyBallDelivery(state, { eventId: 'def2-6', seq: 12, runsOffBat: 0 });
  assert.equal(last.matchCompleted, true);
  assert.equal(last.state.status, 'completed');
  assert.equal(last.state.runsNeeded, 0);
  assert.equal(last.state.ballsRemaining, 0);
  assert.equal(last.state.requiredRunRate, 0);
  assert.match(last.state.resultSummary, /IND-A won by 1 run$/);
});
