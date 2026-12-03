# Architecture

How the pieces fit, the rules every change must keep, and the direction the code is moving in. For what is unfinished
right now, see [status.md](status.md).

## The pieces

| Layer | Stack | Location | Local port |
|---|---|---|---|
| Frontend | React (Create React App), TanStack Query, react-bootstrap | `src/` | 3000 |
| API and game rules | Flask, flask-praetorian (JWT), Flask-Sock, Flask-Limiter | `api/untitledapp/` | 8000 |
| Game state store | Azure Functions (Python v2 model), a thin HTTP layer over Cosmos DB | `funcapp/` | 7071 |
| Database | Cosmos DB (NoSQL API), one container, partition key `/id` | Azure, or the local emulator | 8081 |
| Deploy | GitHub Actions to Azure App Service | `.github/workflows/` | |

```
browser ──/api/*, /ws──▶ Flask (rules, identity) ──HTTP, x-functions-key──▶ function app (CRUD) ──▶ Cosmos DB
   ▲                        │
   └──── websocket push ────┘        a scheduler ──GET /api/refreshdata──▶ Flask (the game tick)
```

- **Flask owns the rules.** Every decision (can you afford it, does the attack win, what does the player see) is made in
  `api/untitledapp/`. Blueprints: `account`, `admin`, `adminaccounts`, `board`, `build`, `conquer`, `getters`, `intel`, `misc`, `politics`, `refresh`, `targets`.
- **The function app owns storage, nothing else.** Each route reads or writes one Cosmos document, except
  `/kingdomdocuments` (a POST), which reads several kingdoms in one query for the pages that show them
  (`getters._read_kingdom_documents`; the documents are whole, so they go through `_get_max_kd_info` like any other). It
  does no game logic. Its `update_*` handlers merge or append into the newest version of the document (see
  [data-model.md](data-model.md)).
- **Identity is in Cosmos, through the function app.** Each user is a `user_<id>` document (login, roles, `kd_id`), read
  by `users.User`, which flask-praetorian logs in with. The login token carries the kingdom id, whether the
  kingdom was created, and the round ([decisions/0005](decisions/0005-kingdom-in-the-token.md)), so `current_user()`
  answers `id`, `roles`, `kd_id` and `kd_created` from the token with no read; any other field reads the user document
  once per request. At startup Flask makes sure an `admin` user exists, so the function
  app must be up before Flask starts. See [data-model.md](data-model.md#users) and
  [decisions/0004](decisions/0004-users-in-cosmos.md).
- **The game tick.** Nothing advances on its own. Something must call `GET /api/refreshdata` with the `Refresh-Secret`
  header (in production a scheduled job every minute). The refresh credits income and finished queues, runs scheduled
  actions and auto actions, updates scores, history and elections. See `refresh.py`.
- **The end of a round** (`roundend.py`). When `game_end` passes, the refresh finishes one last tick and closes the
  round: it claims `game_over` on the state document (version-checked, so overlapping ticks close it once) and writes
  an `archive_<n>` document with the final standings, which a reset keeps (`GET /api/archive`, `/api/archive/<n>`).
  From then on the refresh does nothing (bots included), a `before_request` refuses every write except signing in, the
  account and the admin's tools, and every kingdom's information is public. `POST /api/admin/endround` ends a round
  early; a new round (`/api/admin/newround`, [admin.md](admin.md)) clears `game_over` for the next one.
- **The frontend** fetches each data key (`kingdom`, `structures`, ...) from its own `/api/<key>` route
  (`src/data/gameData.js`), polls the kingdom every 10 seconds, and refetches what an action changed. Game constants come
  from the server (`data.state.game_config`, `data.state.pretty_names`), not from copies in the browser.
- **Live notifications** use a websocket at `/ws/listen`. `SOCKETS` (`sockets.py`) holds each kingdom's open sockets, one per tab or device: a socket is registered once it sends a valid token, and removed when it closes, goes quiet or fails, with caps per kingdom and per process, on sockets still waiting for their token, and per address (a socket holds a server thread from the moment it opens). Send one
  with `push(kd_id, kind, message)` in `push.py`; every `kind` is in its `KINDS`, which the Settings page lists so a
  player can turn kinds off. The browser does the hiding, so a push costs no read of the player's preferences.

## Rules every change keeps

### 1. Design for many processes on many machines

Assume several web processes and several function app instances are serving requests at the same moment, and any two
requests can overlap. Concretely:

- **No game state in process memory or on local disk.** No module-level dicts, caches or counters that hold game data,
  and nothing new in SQLite. Constants are fine. If something must be shared, it goes in a Cosmos document. The one
  cache is `request_cache.py`, and it lives on `flask.g` for a single request: the shared documents (`state`,
  `galaxies`, `empires`, `kingdoms`, galaxy politics) are read at most once per request, and the request's own writes
  drop its copy. Nothing in it outlives the request, so it holds no state between requests or processes.
- **Every change to a document is either conditional or commutative.** Conditional: decide against the document and
  write only if it is unchanged (`occ.update`, see [concurrency.md](concurrency.md)). Commutative: an append or a merge the
  function app applies to the newest version (`new_news`, `new_structures`, ...). A plain "read, change, write back" with
  no condition loses updates.
- **Background work is safe to run twice at once.** The refresh can overlap itself, and a retried request can run again.
  Use cursors and ids so nothing is credited twice (see `queues_resolved_until` in `refresh.py`).
- **No locks.** The old SQLite locks only worked inside one process and are gone; nothing replaces them but the two
  rules above.

Pieces that still assume one process or one machine, and so are known gaps: `SOCKETS` and the rate limiter's
`memory://` storage. Do not build on them, and do not copy their pattern.

### 2. The server decides what a player can see

The game hides information on purpose (fog of war, reveal timers). Anything in an API response can be read by a script,
so hiding a field in the UI is not hiding it. A route that returns another kingdom's data must filter it through what the
caller has revealed: `_get_max_kd_info` in `getters.py` holds the whitelist of fields per reveal category, and
`_revealed_categories` says which categories the caller holds (production intel, the build queues, is checked with it). Calling it
with `max=True` returns the whole kingdom, which is for server-side calculations (an attack's real outcome) and must
never reach a response. Bots follow the same rule: they decide only from what a player in their position could see.

The other side of the same rule: anything in a request can be written by a script. An id, a key or a value from the
request is checked before it is used, only what the game uses is stored, and nothing a player can repeat for free grows
without end. See [security.md](security.md).

### 3. Rules live in one place

- Game numbers live in `shared.py` (`GAME_CONFIG`, `GAME_FUNCS`, `UNITS`, `PROJECTS`, ...). Never repeat a number in
  another file. The frontend reads them from `/api/state`.
- Forecasts (offense, losses, success chances, costs) are computed by the API and shown by the page. The browser does not
  re-derive game math. The one exception is `src/validation.js`, which repeats simple limits ("at most N") so a form can
  say no before sending. The server still decides.
- Formulas are plain functions of their inputs (dicts in, numbers or dicts out), with no Flask, HTTP or Cosmos inside.
  That keeps them testable and portable.

### 4. One action, one decision point

An action that spends or changes something picks the one document that holds what is at stake (usually
`kingdom_<id>`) and makes its decision there, with `occ.update`. Everything else it causes (news, history,
notifications, queue entries) is written after, as appends. See the tiers in [concurrency.md](concurrency.md).

## Rate limits

Flask-Limiter, set up in `create_app` (`api/untitledapp/__init__.py`):

- A request counts against its **user** when it carries a valid, unexpired login token, and against its **address**
  otherwise (`_limit_key`). Never against the token string: anyone can make one up, and `/api/refresh` mints new
  ones. The address is the last `X-Forwarded-For` entry, the one App Service adds (`client_address` in
  `adminaccounts.py`); a proxy in front (issue #173) changes which entry that is.
- Each route allows 100 a minute per key. All routes together allow `ADDRESS_LIMIT` per address, whatever tokens it
  sends.
- `ROUTE_LIMITS` holds the tighter ones: logging in (it hashes the password, slow on purpose), refreshing a token,
  signing up, the admin login, and the routes that send email or post to the galaxy board.
- `/api/refreshdata` is not limited: the scheduler calls it with its own secret.
- A new route that is expensive (many function app calls), creates accounts, or sends mail gets a line in
  `ROUTE_LIMITS`.
- The counts are in process memory (`memory://`), so with more than one process each has its own (docs/status.md).

## Portability

The project should be able to move to another cloud, database or web framework without rewriting the game. The seams:

| Concern | Today | Portable rule |
|---|---|---|
| Storage access | Blueprints call the function app directly through `REQUESTS_SESSION` (over a hundred call sites) | New code goes through a small number of helpers (`occ.read`, `occ.update`, and the getters in `getters.py`). The target is one storage module, see below. |
| Optimistic concurrency | Cosmos `_etag` with `If-Match` | Every serious store has the same thing: Postgres row versions, DynamoDB conditional writes, Firestore preconditions. Keep the `decide` pattern, never the Cosmos details, in game code. |
| Game rules | `shared.py` constants and formulas spread through the blueprints | Pure functions with no framework imports. |
| Azure SDKs | Only in `funcapp/`, plus `api/untitledapp/inprocess.py`, which imports them only when it loads the function app's handlers | Keep it that way. Nothing else in `api/` imports `azure.*`. |
| Identity | flask-praetorian over `users.User`, documents behind the function app | Game code needs only `current_user().kd_id`. Keep it to that, so the user store can move again. The token's copy can be a day old: a route that decides something from the user (creating or resetting a kingdom) reads the document. |
| Scheduling | An App Service WebJob calls `/api/refreshdata` (configured in the portal) | The tick is a plain authenticated HTTP call, so any scheduler works. |
| Configuration | Environment variables (`api/config.py`, function app settings) | Keep it that way. No settings in code, no cloud-specific config files read by game code. |
| Secrets | `api/.flaskenv`, `funcapp/local.settings.json`, App Service settings | Environment only. |

### Target: one storage module

A module (call it `store.py`) that is the only way Flask code reads or writes game state:

```python
store.get("/kingdom/1")                       # one document
store.update("/kingdom/1", decide)            # conditional, what occ.update does today
store.append("/kingdom/1/news", [item, ...])  # commutative append
```

Behind it sits one backend, today the function app over HTTP. This does not exist yet. Until it does, new code uses
`occ.read` and `occ.update` and the existing getters, and adds a raw `REQUESTS_SESSION` call only where no helper exists
(queue appends, news).

### Why there is a function app

Three responsibilities are kept apart on purpose: **Flask decides** (game rules), **Cosmos stores**, and a **storage
layer** between them knows how documents are read and written (merge, append, conditional write, queue folding). Either
side can then be replaced by changing only the storage layer. The function app is that layer, and it scales separately
from the web server. Keep to it: no game rules in `funcapp/`, no Cosmos details in `api/`.

Two things to know when working with it:

- **The separation comes from the interface, not from the network hop.** Today the interface is dozens of HTTP routes
  called from over a hundred places, each building its own URL and headers, so swapping the layer would mean reproducing
  every route or editing every call site. `store.py` is what makes the swap real: one module in front, any backend
  behind (the function app, a database SDK called in-process, another database). The in-memory test backend
  (`tests/fake_backend.py`) already shows a second backend is possible.
- **The handlers can run without the hop.** `api/untitledapp/inprocess.py` is a session that answers the same calls as
  `REQUESTS_SESSION` by running `funcapp/function_app.py`'s handlers, unchanged, in the Flask process: same routes, same
  route constraints, same version checks, a `500` when a handler raises, as the host answers. Every Flask test runs
  through it (on an in-memory container), so it is tested as much as the function app is. `STORAGE_BACKEND` chooses
  it at startup (`configure_storage` in `untitledapp/__init__.py` gives `REQUESTS_SESSION` its `backend`); production
  still uses the function app (see [status.md](status.md#cost-and-efficiency) for what switching would take).
- **The hop has costs.** Each document read or write is a network round trip and a function execution; the Consumption
  plan has cold starts; `funcapp/` deploys separately and must go out first; and the handlers do merging and I/O, not
  game computation, so little CPU moves off the web server. This is why round trips are counted ([cost.md](cost.md)).

Whether the backend behind `store.py` stays the function app is the maintainer's call, best made by measuring once
`store.py` exists. Do not move storage calls into Flask without asking.

### Target: no SQLite

SQLite held the users and the legacy locks, in a file on one machine, which contradicts rule 1. Nothing is stored in it
any more, and SQLAlchemy is gone from the code, the requirements and the config (`tests/test_no_sqlalchemy.py` checks
that the app starts without it). Do not bring SQL back.

- **Users** moved to Cosmos ([decisions/0004](decisions/0004-users-in-cosmos.md)): `user_<id>`, `username_<key>`
  and `user_counter` documents behind function app routes ([data-model.md](data-model.md#users)), with a plain user
  class (`users.py`) that flask-praetorian can use. It only calls `lookup`, `identify`, `identity`, `rolenames`,
  `password` and `is_valid`.
- **Locks** were removed once every writer of each document was conditional or commutative
  ([concurrency.md](concurrency.md)).

In game code take `kd_id` from `flask_praetorian.current_user()` and nothing else new from `User`. A route that changes
`kd_id` or `kd_created` must return new tokens (`users.issue_tokens`); the front end stores them (`storeNewTokens`).

## Where things are

| Area | Files |
|---|---|
| Kingdom creation, shields, messages, spending, sharing, notifications | `misc.py` |
| Settling, building, training, projects, missiles | `build.py` |
| Attacks, spying, primitives, missiles launched, schedule, pinned | `conquer.py` |
| Repeating spy operations | `recurring.py` |
| Reactive rules | `rules.py` |
| The galaxy's intel market: listings, bounties, free shares, exclusions, who earns which cut | `intel.py` |
| Galaxy, empire and universe politics, votes, war, surrender | `politics.py` |
| Cluster politics: a galaxy leader's vote, benefit levels, the cluster's empire alignment | `clusters.py` |
| Data migrations a deploy brings, run once by the refresh | `migrations.py` ([decisions/0015](decisions/0015-migrations-on-the-tick.md)) |
| Galaxy policies: the round's draw, the timed tally of votes, what the active options are worth | `galaxypolicies.py` (pure); the vote route in `politics.py`; every effect summed by `getters._get_modifiers` |
| Empire targets: marking targets, delegates, participation points, the spoils fund and its payouts | `targets.py` |
| Read routes (`/api/kingdom`, `/api/structures`, ...) and the calculations they share | `getters.py` |
| Offense and defense over time (Status and another kingdom's Military tab), with what-if shields and efficiency | `strength.py` |
| Last-known intel: snapshots of ended reveals, and which to show with a kingdom | `lastknown.py` (the fields each reveal shows: `REVEAL_FIELDS` in `shared.py`) |
| The tick | `refresh.py` (`refresh_data` calls `_refresh_kd` per kingdom) |
| The end of a round: archive, read-only game | `roundend.py` |
| Constants, formulas, initial kingdom | `shared.py` |
| Optimistic concurrency helper | `occ.py` |
| Bots (archetypes, also the quick starts on Create Kingdom; what they decide) | `bots.py`, `botstrategy.py`, `botbrain.py`, [bots.md](bots.md) |
| Route decorators `alive_required`, `start_required`, `before_start_required`, app factory, websocket | `api/untitledapp/__init__.py` |
| Push notifications and their kinds | `push.py` |
| A player's own settings (theme, muted notifications, advisors on or off, hidden advice, the answer to the guided tour) | `preferences.py` |
| The Status page's advisors, and its Stats tab (`/api/kingdomstats`) | `advisors.py`, [advisors.md](advisors.md) |
| Email | `mailer.py`, [email.md](email.md) |
| Function app routes, conditional writes, queue folding | `funcapp/function_app.py`, `funcapp/concurrency.py`, `funcapp/queues.py` |

`getters.py` and `conquer.py` are large. Search them (and `shared.py`) for an existing helper before writing a new one.
