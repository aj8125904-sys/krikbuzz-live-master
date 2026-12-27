# Cricket Scoring Rules (`src/lib/cricketEngine.ts`)

1. **Legal Balls & Overs**: Overs are never stored as floating-point decimals. `legalBalls` is stored as a non-negative integer and formatted as `Math.floor(legalBalls / 6) + "." + (legalBalls % 6)`.
2. **Extras**:
   - `wide`: non-legal, adds `extraRuns` to team & extras & bowler conceded; does not count as batter ball faced.
   - `noball`: non-legal, adds 1 penalty + optional runs off bat; batter runs and ball faced update; bowler concedes total.
   - `bye` / `legbye`: legal, credited to team & extras only (not batter runs or bowler runs conceded).
   - `penalty`: non-legal, credited to team & extras only.
3. **Strike Rotation**:
   - Odd running runs rotate striker/non-striker.
   - Boundaries (`4` or `6`) do not rotate strike.
   - Completed overs (`legalBalls % 6 === 0` on a legal ball) rotate strike after run rotation and rotate the bowler.
4. **Wickets**: Supports `bowled`, `caught`, `lbw`, `stumped`, `hit_wicket`, `run_out`, and `retired_hurt`. Bowlers are not credited wickets for `run_out` or `retired_hurt`.
5. **Innings & Match Completion**: Closes at 10 wickets, `maxOvers * 6` legal balls, or chase completion (`runs >= target`). Ties handled cleanly.
6. **Idempotency**: Duplicate `eventId` or `seq <= lastSeq` deliveries are rejected without mutating state.
7. **Over Predictions**: Buckets are `0-5`, `6-10`, `11+`. Exact bucket earns `10 pts`; adjacent bucket earns `3 pts`; opposite bucket earns `0 pts`.
