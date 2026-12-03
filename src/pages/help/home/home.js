import React from "react";
import { HelpTable, Topic, config, duration, num } from "../util";

/** How "Strength over time" is worked out. Also used by the Kingdom page topic. */
export function StrengthHelp() {
    return (
        <p>
            <b>Strength over time</b>, on the Military tab, shows offense and defense in three tables: as each general
            that is out comes home with its units, as units in training arrive, and both together. Offense counts the
            generals at home at each time. Both start from the kingdom's military shields and military efficiency;
            change either to see what it would do. Running out of fuel weakens both. War, denouncing and peace, which
            depend on who attacks whom, are not counted.
        </p>
    );
}

function Home(props) {
    const values = config(props.state).NETWORTH_VALUES || {};
    const names = props.state.pretty_names || {};
    const horizons = config(props.state).QUEUE_FORECAST_EPOCHS || [];
    return (
        <Topic id="home" title="Status" lead="Your kingdom at a glance.">
            <ul>
                <li><b>Overview</b>: first your advisors, then your economy, military, growth and threats on four cards. Each card's title links to the page where you act on it: the Economy card, which shows your money and the funding set aside for auto spending, links to the Spending tab, where you can move funding.</li>
                <li><b>Since you were last here</b>: on the Overview, what changed while you were away: stars, networth, population, drones, engineers, each military unit and structure, and the attacks, spy operations and missiles against you. It counts from when you were last here if you were away for an hour or more (on any device), for the first hour of your visit, and covers the last hour otherwise. Your kingdom is recorded every half hour, so it counts from the record just before your visit, and units and structures go back a week at most.</li>
                <li><b>Kingdom</b>: your resources (money, and the funding set aside for each auto spending category), income and population. Income adds up continuously, not in steps.</li>
                <li><b>Military</b>: your units at home and with each general, and when each general returns.</li>
                <li><b>Structures</b>: what is built and what is still being built.</li>
                <li><b>Stats</b>: figures worked out for you: your offense and defense by kind of unit and per star, income per star, per home and per mine (and per home once the fuel plants its people need are counted), your siphon income in all and per drone factory, and what your advisors watch, such as the defense per star you need to make attacking you pay worse than attacking primitives. Attackers, defenders and flexers of every kind (heavy, elite and so on) count together. Hover over a figure's name to see how it is counted.</li>
            </ul>
            <StrengthHelp />
            {horizons.length > 0 && (
                <p>
                    The Military and Structures tabs also show what you will have as training and building finish,
                    from {duration(horizons[0], config(props.state))} to {duration(horizons[horizons.length - 1], config(props.state))} ahead.
                </p>
            )}
            <h4>Advisors</h4>
            <p>
                Your advisors point out what in your kingdom may need fixing, most serious first, with links to where
                you fix it. Warnings in red are about harm happening now, such as fuel running out or a defense so low
                that attacking you pays better than attacking primitives; they go away once the problem is fixed.
                They count what you have on order: hangars and fuel plants being built and units in training. A
                warning that what is on order fixes goes away, or says when it will be fixed, and one that what is on
                order only partly fixes says what you will have once it is ready.
                The rest point out money, land, engineers, generals or spy attempts sitting idle, and things your
                galaxy, cluster, empire or the universe is waiting on, such as a vote. Advice only a galaxy leader can
                act on goes only to the leader. And they tell you when your kingdom is far behind almost every other
                kingdom in the universe on something that matters, such as income or defense per star, without saying
                how anyone else stands. Any advice, red warnings included, can be hidden for good with <b>Hide</b>, and shown again from
                <b>Show hidden advice</b>; a hidden warning stays hidden even when the problem comes back.
                You can turn the advisors off in Settings.
            </p>
            <h4>Networth</h4>
            <p>Networth adds up the values below. It sets your rank on the Scores page, which earns points.</p>
            <HelpTable columns={[["Item"], ["Networth each", "right"]]}
                rows={Object.keys(values).map((key) => [names[key] || key, num(values[key])])} />
        </Topic>
    );
}

export default Home;
