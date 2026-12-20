# QuickOps Queue

A small support-queue app. Requests come in with a priority, a skill and an effort
size, and one "Run assignment" button hands them out to agents who have the right
skill and enough spare capacity. It's built with Next.js, TypeScript, Tailwind and
SQLite.

## Running it

```
npm install
npm run dev      # development server at http://localhost:3000
npm run build    # production build
npm start        # serve the production build (run build first)
npm test         # runs the vitest suite
npm run lint     # eslint
```

You need Node 22 or newer, because the database layer uses the built-in
`node:sqlite`. The data lives in `database/queue.db` and gets filled from
`seed.json` the first time the app starts. To start over, stop the server and
delete that file. If you want the database somewhere else, set `QUICKOPS_DB` to a
file path.

## API

- `GET /api/agents` returns the agents, each with the ids of its assigned requests
  and its used and remaining points.
- `GET /api/requests` returns every request, including `assignedAgentId` and
  `unassignedReason`.
- `POST /api/requests` creates a request. A good one gets a 201 and the new record.
  A bad one gets a 400 and `{ "errors": [...] }` listing everything that's wrong.
- `POST /api/assign` runs the assignment and returns `assignedCount`,
  `unassignedIds`, and `unassigned` (the same ids with the reason for each).

## Design notes

### Data model

Two tables. `agents` has an id, name, skills (stored as a JSON array) and
capacity points. `requests` has an id, title, priority, createdAt, skill, effort
points, and two nullable columns for the result: `assignedAgentId` and
`unassignedReason`. Keeping the result on the request row means nothing extra is
needed to survive a restart.

Ids look like `R110`. The server picks the next number inside a transaction, so two
requests created at the same moment can't end up with the same id. `createdAt` is
also set by the server.

### Assignment algorithm

The logic lives in `lib/assign.ts` as a plain function that takes agents and
requests and returns decisions. It never touches the database, which made it easy
to test.

1. Work out each agent's remaining capacity: their total minus the effort of
   requests they already hold.
2. Look only at requests that have no agent yet. Sort them by priority (1 first),
   then by createdAt, then by id.
3. For each request, find the agents with the right skill. If there are none, the
   reason is `no_matching_skill`. If there are some but none has enough points
   left, the reason is `no_capacity`.
4. Otherwise give it to the agent who would have the most capacity left afterwards.
   If that's a tie, the lowest agent id wins.

The database layer saves all the decisions in one transaction, so a failure part
way through doesn't leave things half updated.

### Running it twice

Requests that already have an agent are left alone and their effort still counts
against that agent's capacity. Only the unassigned ones are looked at again. So a
second run with nothing new assigns zero and reports the same unassigned list, and
a new request just gets fitted in around what's already placed.

### Assumptions

- Capacity is a total, not a per-run budget. Once points are used they stay used.
- Priority 1 is the most urgent.
- Assigned work never moves. If a P1 shows up after an agent is full, it waits as
  `no_capacity` rather than bumping something else.
- Nothing can be edited, deleted or completed, and there's no login. The brief
  didn't ask for any of that.
- The brief doesn't say how to choose between two eligible agents, so I went with
  "most capacity left, then lowest id". It spreads work out and gives the same
  answer every time.

### What I'd do next

Let a higher-priority request take the place of a lower-priority one that's
already assigned, or add a rebalance option, so a late P1 isn't stuck behind an
earlier P3. Along with that I'd add a way to mark a request done so its points go
back to the agent.
