# Game design

What the game is for, how it works, and how to judge whether a change belongs. The original notes are in
[untitled_project.txt](../untitled_project.txt). That file says "sector" where the code says **galaxy**; they are the
same thing.

## The tenets, in order of priority

When two tenets pull in different directions, the one higher in this list wins. Each tenet comes with the rule that
turns it into something a reviewer can check.

| # | Tenet | What it means for a change |
|---|---|---|
| 1 | **Strategy beats activity.** One login every 12 hours with a good plan stays competitive. Rounds last a day, a week or a month. | Anything a player can do, they can also schedule or automate (Schedule page, auto spending, auto attack, auto rob). Nothing rewards being online at an exact moment or clicking fast. Timers are measured in epochs (30 minutes of game time), not seconds. **Military strength never changes much in an instant:** whatever raises it takes time (training and upgrades go through the queue, a bonus grows), so no one can make an attack fail by acting the moment it is launched. A vote or policy that can switch does not raise a cap or strength at once either. |
| 2 | **Moderate obscurity.** Fog of war and reveal timers, so outside tools cannot beat human judgment. Information only reachable through an external program is made available to everyone or no one. | The server filters every response by what the caller has revealed ([architecture.md](architecture.md#2-the-server-decides-what-a-player-can-see)). Do not add an endpoint that lets a script learn more, or faster, than the UI shows. If a script could compute something useful from visible data, show it in the UI. |
| 3 | **Clear information at every decision point.** | Every action shows a forecast before it is sent and says why it would fail. Numbers shown are from the server. See [ux.md](ux.md). |
| 4 | **Teams outperform individuals.** Three tiers of politics: galaxy, empire, universe. | Prefer features that reward cooperation (sharing intel, galaxy policies, empire war targets) over ones a lone player maximizes alone. |
| 5 | **Several playstyles:** attacker, explorer (defender and expander), thief, support (intel), leader. | A change that helps one playstyle should not make another pointless. Say which playstyles a change affects. |
| 6 | **Real time.** Ticks of at most one second, or continuous formulas. | State is computed from timestamps (`time_update - last_income`), not by counting ticks. A late or missed refresh must give the same result once it runs. |
| 7 | **Minor comeback mechanics, and an early end if someone runs away with it.** Leaderboards reward contribution during the round over the snapshot at the end. | Scores accrue over time (`points` from the top 10 by networth, per epoch), not only at the end. |
| 8 | **Simplicity over complexity.** Only add a feature if it is a net positive for the other tenets. | A proposal names the tenet it serves. Prefer changing a number over adding a system. |

Not for version 1.0: a graphical map, and built-in chat beyond kingdom-to-kingdom messages and each galaxy's board (a
place to agree a plan or share a Discord invite, not live chat).

## Does this feature belong? A checklist

Answer these before designing a new mechanic. If any answer is "no" or "not sure", raise it with the maintainer before
building.

1. Which tenet does it serve, and does it work against any of tenets 1 to 3?
2. Can a player who logs in twice a day use it fully (schedule it, automate it, or it does not need attention)?
3. Does everything it does to military strength take time? Nothing may let a player, or a vote that switches, raise
   strength or a cap at once.
4. What does it reveal, to whom, and for how long? Is that enforced on the server?
5. Which playstyles does it help or hurt?
6. Which documents does it write, and which one is the decision point? ([concurrency.md](concurrency.md))
7. What does it cost per player per day in requests and database writes? ([cost.md](cost.md))
8. Can it be explained in a few sentences on its help page?

## Glossary

| Term | Meaning |
|---|---|
| Universe | Everyone in the round. Universe politics: elections, the first `BASE_FIRST_ELECTION_START_MULTIPLIER` after the start, each with `UNIVERSE_POLICIES_PER_ELECTION` of `UNIVERSE_POLICIES` on its ballot (the first always has Primitives, no other does, and a ballot never repeats the last one's policies). Kingdoms spend bought votes; the option with the most votes in each policy wins, a tie at random, and holds until the next election closes. Every option punishes a playstyle; Wealth's hit only the leaders by networth ([decisions/0014](decisions/0014-universe-ballots.md)). |
| Empire | A group of galaxies. Empire politics: invitations, join requests, war, peace, denouncing, surrender. A galaxy can not leave its empire while the empire is at war; a war ends only with a surrender. A galaxy can not join if the empire would then hold more than `EMPIRE_MAX_KINGDOMS_SHARE` of the kingdoms or `EMPIRE_MAX_NETWORTH_SHARE` of the networth (two galaxies always may). |
| Empire target | A kingdom of an empire at war with this one that its emperor (the leader of the ruling galaxy) or a delegate the emperor named marks for the empire to take apart, at most one per galaxy in the empire. Everything below holds only while the war lasts, and the end of the war (a surrender) ends the targets. Each is marked for actions (`TARGET_ACTIONS`: intel, kidnaps, bombing homes, sabotaging fuel plants, missiles, failed and successful attacks); members earn participation points for them by the damage done. Intel on a target goes to the whole empire and earns no intel cut. Its spoils fund takes a share of successful attacks' stars and money, every star missiles destroy and, if it dies, the share of its land and money the empire earned (points against `TARGET_REMAINS_POINTS_PER_STAR` per star it had when marked); it is paid out by points only when the target ends (removed, dead, or the war over), no kingdom getting more stars than `TARGET_MAX_PAYOUT_STARS_SHARE` of its land (the rest leaves the game). A removed kingdom can not be marked again for `TARGET_REMARK_COOLDOWN_EPOCHS`. |
| Cluster | A fixed group of galaxies, set when the galaxies are made (`CLUSTER_SIZE` of them, in order) and never changed; not an empire, whose galaxies choose to join. Galaxy `2:3` is in cluster 2. Cluster politics: a round plays `CLUSTER_BENEFITS_PER_ROUND` of `CLUSTER_BENEFITS`, drawn when it is made; each galaxy's leader casts the galaxy's vote for one of them, a benefit every kingdom in the cluster gets (a vote that has changed stays for `CLUSTER_VOTE_COOLDOWN_EPOCHS`); voted benefits grow, with diminishing returns, and every benefit fades on its own. The galaxies of a cluster may belong to different empires; the share in its largest empire is its alignment. |
| Galaxy | A team of kingdoms (the design notes call it a sector). Has a leader chosen by vote (a kingdom's changed vote holds for `BASE_GALAXY_VOTE_COOLDOWN_EPOCHS`) and galaxy policies. Ids look like `1:3`: cluster 1, galaxy 3. |
| Galaxy policy | One of `GALAXY_POLICIES`, each with two options for competing playstyles that only help the galaxy's own kingdoms. A round plays `GALAXY_POLICIES_PER_ROUND` of them, drawn when it is made, for the whole round. Kingdoms vote at any time, with no cooldown; a policy changes only at a **tally**, every `GALAXY_POLICY_TALLY_EPOCHS` from the round's start, to the option with the most votes then ([decisions/0013](decisions/0013-galaxy-policy-tally.md)). A tie, or no votes, keeps the active option. |
| Effect | A named, signed change a policy option or cluster benefit makes (`EFFECTS` in `shared.py`: `settle_cost` -0.15 is settling 15% cheaper). The game reads a kingdom's sum of them from `getters._get_modifiers` (a request) or `_RefreshContext.modifiers` (the refresh), with `shared.modifier`, where each rule lives. |
| Kingdom | One player's state. Ids are strings of integers (`"7"`). |
| Epoch | The unit of game time, `BASE_EPOCH_SECONDS` (30 minutes). Durations are written as multiples of it. |
| Stars | Land. Most costs and capacities scale with stars. |
| Settling | Buying new stars; they arrive over time through the `settles` queue. |
| Structures | Built on stars: homes, mines, fuel plants, hangars, drone factories, missile silos, workshops. |
| Recruits | Population drafted for the army; trained into units. |
| Units | `attack`, `defense`, `flex`, plus units unlocked by projects (`heavy_` and `elite_` attackers and defenders, `big_flex`, and the playstyle units at the end of each line: `solar_` and `self_destruct_` attackers and defenders, `warp_big_flex`, `compact_big_flex`), and `recruits` and `engineers`. Stats in `UNITS`. A playstyle unit's trait (less fuel, more losses for the other side, all home with the first general, less hangar space) belongs to that unit, not to the kingdom. |
| Upgrade | Turning units at home into the next unit of their line (`UNITS[...]["upgrades_from"]`), one tier at a time and never across lines, for the difference in price (`upgrade_cost`). The units leave at once and arrive as the new unit through the `mobis` queue. `/api/mobis/upgrade`. |
| Mobis | Units being trained (mobilizations); the `mobis` queue. |
| Engineers | Work on projects, earning project points. |
| Projects | Engineers earn points in them. Continuous projects give a bonus that grows with points up to a maximum, and need more points as stars grow; one-time projects unlock something, or give a fixed bonus, once done. A project can require other projects first, or belong to one race (`PROJECTS` in `shared.py`). |
| Generals | Lead attacks. An attack sends some, and they return after a delay that grows with distance (`coordinate`). |
| Drones | Used for spying and robbing primitives. |
| Spy attempts | A limited, regenerating allowance of spy operations. |
| Reveal | Spying that shows part of another kingdom for a time (`REVEAL_OPERATIONS`). What is revealed decides what the API shows you. Production intel (Spy on Production) is the one kind that is not kingdom fields: it shows the build queues (units, structures, engineers, settling, missiles), which last-known intel does not keep. A reveal operation is refused, before anything is spent, while everything it would reveal is revealed to you already, however you got it (`conquer._already_revealed_problem`): spying again would show nothing new, and would turn received intel into your own. |
| Last-known intel | What a reveal showed when it ended, kept by the kingdom that had it (`lastknown.py`). The pages show it where nothing is revealed now, coloured by age (`LAST_KNOWN_FRESH_EPOCHS`, `LAST_KNOWN_AGING_EPOCHS`); active intel always wins. |
| Aggressive spying | Siphon funds, bomb homes, sabotage fuel plants, kidnap population, suicide drones (`AGGRO_OPERATIONS`). |
| Siphon | Taking money from another kingdom's income at a steady rate for a time: the drones sent times `BASE_DRONES_SIPHON_PER_DRONE`, paid evenly over `BASE_DRONES_SIPHON_TIME_MULTIPLIER` epochs. A kingdom loses at most `BASE_MAX_SIPHON` of its gross income per epoch to all siphons together. Over that cap the oldest siphons are cut first and newer ones pay in full, and a cut is permanent. |
| Intel market | Each galaxy's board for trading reveals. A kingdom lists intel it revealed for a cut of the spoils (any galaxymate can buy it), shares it free (every galaxymate gets it at once), or posts a bounty for intel it wants. A cut is paid from every successful attack on that target while the intel lasts; each category pays its own sharer, up to `BASE_MAX_TOTAL_SHARE_CUT` per target. |
| Primitives | Unclaimed land held by nobody. Attacking them gains stars; robbing them gains money. Both have automatic versions. |
| Shields | Paid, per-epoch protection: military, spy, spy radar, missiles. |
| Missiles | Planet, star and galaxy busters; built in silos, launched at a kingdom. |
| Funding and auto spending | The share of income the auto builder puts into settling, structures, military and engineers. Targets say what to build. A player can move money freely between money and the categories (`/api/funding/move`), into a category only while auto spending is on: money and funding count the same for networth and spoils, so a move only changes what the auto builder spends. |
| Schedule | Actions queued to run at a future time by the refresh (attacks, spying, missiles). |
| Networth | A weighted sum of a kingdom's assets (`NETWORTH_VALUES`). |
| Points | Score earned over time by the top 10 kingdoms by networth (`NETWORTH_POINTS`). |
| Aggression | An empire's meter towards each other empire: raised by its kingdoms' attacks (`AGGRO_PER_ATTACK`) and aggressive spying (`AGGRO_PER_AGGRO_SPY`) on that empire and by denouncing it, falling every epoch by `AGGRO_METER_DECAY_PER_KD_PER_EPOCH` per kingdom. Past `AGGRO_METER_PER_KD` per kingdom the two empires are at war (war by aggression, with no surprise-war penalty); a surrender resets it. |
| Bots | Computer-run kingdoms using the same rules as players. See [bots.md](bots.md). |

## How time works

- Each kingdom document has `last_income` and a `next_resolve` time per category (`settles`, `mobis`, `structures`,
  `generals`, `spy_attempt`, `auto_spending`, ...). `DATE_SENTINEL` (2099) means "nothing pending".
- Starting something (a build, a training, an attack) appends entries with a finish `time` to a queue document and lowers
  the matching `next_resolve`.
- The refresh, for each kingdom, resolves every category whose `next_resolve` has passed: credits finished queue entries,
  returns generals, regenerates spy attempts, runs auto spending. Then it adds income for the time elapsed since
  `last_income`, writes the kingdom once, and runs due scheduled actions, due repeating spy operations, and auto
  attack or rob.
- Finish times are spread: a build of 100 structures arrives in several parts between a minimum and maximum number of
  epochs (`*_TIME_MIN_MULTIPLIER`, `*_TIME_MAX_MUTLIPLIER`, `*_TIME_SPLITS`; the misspelling is in the real key names).

## Where each system lives

| System | Rules | Constants | Help page |
|---|---|---|---|
| Income, population, fuel | `refresh._kingdom_with_income`, `_calc_pop_change_per_epoch` | `BASE_POP_*`, `BASE_*_INCOME_PER_EPOCH` | `src/pages/help/home/home.js` |
| Settling, structures, military, projects, missiles (building) | `build.py`, calculations in `getters.py` | `BASE_SETTLE_*`, `BASE_STRUCTURE_*`, `UNITS`, `PROJECTS`, `MISSILES` | `src/pages/help/build/*.js` |
| Attacks and primitives | `conquer.py` (`_attack`, `/api/attack/<target>`, `/api/calculate/<target>`, `/api/attackprimitives`) | `BASE_GENERALS_*`, `BASE_*_LOSS_RATE`, `BASE_PRIMITIVES_*` | `src/pages/help/conquer/attack.js`, `primitives.js` |
| Spying and robbing | `conquer.py` (`/api/spy/<target>`, `/api/calculatespy/<target>`, `/api/robprimitives`) | `BASE_SPY_*`, `BASE_DRONES_*`, `BASE_REVEAL_DURATION_MULTIPLIER` | `src/pages/help/conquer/spy.js` |
| Production intel and strength forecasts | `REVEAL_FIELDS["production"]` and `PRODUCTION_QUEUES` in `shared.py`; the build queues read by `getters._get_production` for `/api/kingdom/<id>`; offense and defense over time in `strength.py` (`/api/strengthforecast`), shown with `src/components/strengthforecast.js` | `QUEUE_FORECAST_EPOCHS`, `BASE_MILITARY_SHIELDS_MAX`, `PROJECTS["military_bonus"]` | `src/pages/help/other/viewkingdom.js`, `src/pages/help/home/home.js` |
| Intel market | `intel.py` (`/api/intel`, `/api/intel/*`); the cut of the spoils in `conquer._attack` and `_spoils_forecast` | `BASE_MAX_SHARE_CUT`, `BASE_MAX_TOTAL_SHARE_CUT`, `BASE_INTEL_BOUNTY_MAX_EPOCHS` | `src/pages/help/conquer/intel.js` |
| Last-known intel | `lastknown.py`; recorded by `refresh._resolve_revealed` and `_record_ended_intel`, and by `misc.unshare_kd`; added to responses by `getters._get_max_kd_info`; shown with `src/components/lastknown.js` | `LAST_KNOWN_FRESH_EPOCHS`, `LAST_KNOWN_AGING_EPOCHS`, `REVEAL_FIELDS` | `src/pages/help/other/viewkingdom.js`, `src/pages/help/home/galaxy.js` |
| Galaxy board | `board.py` (`/api/galaxyboard`, `/api/galaxyboard/*`) | `GALAXY_BOARD_MAX_LENGTH`, `GALAXY_BOARD_KEEP_POSTS` | `src/pages/help/home/message.js` |
| Sharing your own kingdom with galaxymates | `misc.py` (`/api/share/<kingdom>`, `/api/unshare/<kingdom>`) | | `src/pages/help/other/viewkingdom.js` |
| Schedule | `conquer.py` (`/api/schedule`), `refresh._resolve_schedules` | | `src/pages/help/conquer/schedule.js` |
| Repeating spy operations | `recurring.py` (`/api/recurring`, and `recurring: true` on `/api/spy` from the Spy page's Repeat it), `recurring.resolve_recurring` | | `src/pages/help/conquer/schedule.js` |
| Reactive rules | `rules.py` (`/api/rules`), `rules.step` in the refresh write | | `src/pages/help/conquer/schedule.js` |
| Politics | `politics.py`, `universepolicies.py` (ballots, the count, who an option hits), `refresh._begin_election`, `_resolve_election` | `UNIVERSE_POLICIES`, `UNIVERSE_*`, `BASE_FIRST_ELECTION_START_MULTIPLIER`, `BASE_VOTES_COST`, `AGGRO_*`, `DENOUNCE_*`, `PEACE_*`, `WAR_*` | `src/pages/help/politics/*.js` |
| Galaxy policies and effects | `galaxypolicies.py` (the draw, the tally), `politics.cast_galaxy_vote`; what they do through `getters._get_modifiers` and `_RefreshContext.modifiers` | `GALAXY_POLICIES`, `GALAXY_POLICIES_PER_ROUND`, `GALAXY_POLICY_TALLY_EPOCHS`, `EFFECTS` | `src/pages/help/politics/politics.js` |
| Empire targets | `targets.py` (`/api/empiretargets`, `/api/empiretargets/*`); the hooks in `conquer._attack`, `_spoils_forecast`, `_spy`, `_launch_missiles`, `misc._mark_kingdom_death` and `politics._surrender` | `TARGET_*`, `TARGET_ACTIONS` | `src/pages/help/politics/empirepolitics.js` |
| Cluster politics | `clusters.py` (`/api/cluster`, the caller's cluster; `/api/clusters`, every cluster's benefit levels but not their votes, for the All clusters tab), `refresh._resolve_clusters`; the benefits are read through `getters._get_cluster_modifiers` (unit costs, settle price) and `_RefreshContext.cluster_modifiers` (drone production, and the refresh's auto spending) | `CLUSTER_BENEFITS`, `CLUSTER_*` | `src/pages/help/politics/*.js` |
| Scores and history | `refresh._resolve_scores`, `_update_history` | `NETWORTH_VALUES`, `NETWORTH_POINTS` | `src/pages/help/home/scores.js` |
| Races | spread through the formulas (search the race name) | `GAIAN_*`, `VULT_*`, `LUMINA_*`, `XO_*`, `FUZI_*` | `src/pages/help/other/createkingdom.js` |
| Bots and quick starts | `bots.py` (archetypes), `botstrategy.py` (sums), `botbrain.py` (decisions) | `TUNE` values in `bots.py` and `botbrain.py` | [bots.md](bots.md) |

The help pages are what players read, so they are the player-facing statement of the rules. **A change to a rule updates
its help page in the same pull request.**

## Changing numbers

Balance numbers (`GAME_CONFIG`, `UNITS`, `PROJECTS`, race modifiers, bot `TUNE` values) are the maintainer's call. Do not
change one as a side effect of other work. If a change needs a new number, add it to `GAME_CONFIG` with a name that says
what it is, propose a value, and say so in the pull request.
