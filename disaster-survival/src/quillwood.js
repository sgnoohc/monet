// What the last airport shows: Longleaf's signs with another name, other people, and one flight that leaves. The building is in depart.js.
import * as PLAN from './depart.js';
import { DRAW, uniform, GUARD, fill, say, fit, arrow, AMBER, INK } from './terminal.js';
import { draw as SAME, label, withCar, wear } from './longleaf.js';

const { GATES, NAME, HOME } = PLAN, ROAD = -.5, RED = '#a3231b', BLUE = '#12324d', PI = Math.PI;
const draw = {
  ...SAME, closed: (g, w, h) => { label(g, w, h, BLUE); say(g, 'Check-in closed. Go straight to security.', w / 2, h * .52, h * .34, '#fff', 'center'); }, liquids: DRAW.liquids,
  departures(g, w, h) { fill(g, INK, 0, 0, w, h); fill(g, '#16202a', 0, 0, w, h * .2); say(g, 'Departures', 50, h * .105, 74); say(g, '10:05 AM', w - 50, h * .105, 74, AMBER, 'right'); const X = [50, 340, 640, 1150, 1360], y0 = h * .27; ['Time', 'To', 'Airline', 'Gate', 'Status'].forEach((t, i) => say(g, t, X[i], y0, 34, '#8fa3b3', 'left', 500));
    GATES.forEach((q, i) => { const y = h * (.385 + i * .15); fill(g, i % 2 ? '#0f161d' : '#131c25', 0, y - h * .073, w, h * .146); say(g, q.time, X[0], y, 50, AMBER); say(g, q.city, X[1], y, 54); say(g, q.airline, X[2], y, 54); say(g, String(q.id), X[3] + 20, y, 54, AMBER); say(g, q.status, X[4], y, 54, q.leaves ? '#59d68a' : '#ff6a5c'); }); fill(g, '#1f6a45', 0, h * .83, w, h * .17); fit(g, `The hurricane has passed ${HOME}. Flights there are leaving again.`, w / 2, h * .917, 52, w * .94, '#fff', 'center'); },
  noentry(g, w, h) { label(g, w, h, RED); fill(g, '#fff', w * .06, h * .4, h * .5, h * .2); fit(g, 'No entry. Use security', w * .23, h * .52, h * .36, w * .72); },
  name(g, w, h) { label(g, w, h, BLUE); fit(g, NAME, w / 2, h * .53, h * .56, w * .94, '#fff', 'center'); },
  rent(g, w, h) { label(g, w, h, '#174a7a'); withCar(g, w * .12, h * .5, h * .31, '#fff'); fit(g, 'Quillwood Rent a Car', w * .23, h * .53, h * .4, w * .72, '#fff', 'left', 700); },
  return(g, w, h) { label(g, w, h, '#174a7a'); arrow(g, w * .09, h * .5, h * .24, 0, AMBER); fit(g, 'Rental car return', w * .18, h * .53, h * .46, w * .76, '#fff', 'left', 700); },
  desk(g, w, h) { label(g, w, h, '#174a7a'); say(g, 'Car returns', w / 2, h * .53, h * .5, '#fff', 'center', 700); },
  cars(g, w, h) { fill(g, '#eef1f2', 0, 0, w, h); fill(g, '#174a7a', 0, 0, w, h * .2); say(g, 'Returning a car?', w / 2, h * .11, h * .12, '#fff', 'center'); withCar(g, w * .5, h * .46, h * .2, '#174a7a'); say(g, 'Park it in the empty space.', w / 2, h * .74, h * .075, '#12202e', 'center'); say(g, 'Take your bags with you.', w / 2, h * .86, h * .075, '#12202e', 'center'); },
  street(g, w, h) { label(g, w, h, BLUE); withCar(g, w * .08, h * .5, h * .25, AMBER); fit(g, 'Rental cars: across the street', w * .155, h * .52, h * .32, w * .7, AMBER); arrow(g, w * .93, h * .5, h * .2, 0, '#fff'); },
};
for (const q of GATES) {
  draw['gate' + q.id] = (g, w, h) => { fill(g, '#12202e', 0, 0, w, h); fill(g, AMBER, 0, 0, h * .95, h); say(g, String(q.id), h * .475, h * .53, h * .78, INK, 'center', 700); fit(g, q.airline, h * 1.12, h * .34, h * .3, w - h * 1.24); say(g, q.city, h * 1.12, h * .69, h * .2, '#b9c8d3', 'left', 500); };
  draw['info' + q.id] = (g, w, h) => { fill(g, INK, 0, 0, w, h); fill(g, '#16202a', 0, 0, w, h * .24); say(g, q.airline, w * .06, h * .125, h * .115); say(g, 'Flight ' + q.flight, w * .06, h * .36, h * .085, '#8fa3b3', 'left', 500); say(g, q.city, w * .06, h * .52, h * .16); say(g, q.leaves ? 'Departs' : 'Was due out', w * .06, h * .74, h * .085, '#8fa3b3', 'left', 500); say(g, q.time, w * .06, h * .88, h * .14, AMBER); say(g, q.status, w * .94, h * .88, h * .1, q.leaves ? '#59d68a' : '#ff6a5c', 'right'); };
}
draw.way = (g, w, h) => { fill(g, '#12202e', 0, 0, w, h); GATES.forEach((q, i) => { const x = w * (i / 3 + .02); if (i) fill(g, '#ffffff30', w * i / 3 - 1, h * .15, 3, h * .7); g.fillStyle = AMBER; g.beginPath(); g.roundRect(x + h * .75, h * .2, h * .6, h * .6, h * .08); g.fill(); say(g, String(q.id), x + h * 1.05, h * .52, h * .48, INK, 'center', 700); arrow(g, x + h * .38, h * .5, h * .19, [-PI / 2, 0, PI / 2][i], AMBER); fit(g, `${q.short} to ${q.city}`, x + h * 1.5, h * .52, h * .28, w / 3 - h * 1.75, '#fff'); }); };
const BLACK = [.012, .01, .009], BROWN = [.09, .035, .015], GRAY = [.3, .28, .26], FAIR = [.3, .19, .08], RUST = [.2, .05, .015], DELTA = [.3, .03, .045];
const people = [ // where (plan feet), which way they face (degrees, 0 away from the street), clothes
  [[-7.4, -64.2], 0, uniform(3, [.02, .08, .2])], [[19.7, 62.5], 150, uniform(1, GUARD)], [[30.1, 56.9], 90, uniform(4, GUARD)], [[4.7, 53.4], -160, uniform(2, GUARD)], [[10.4, 43], 205, uniform(0, GUARD)], [[51.6, 145.1], 180, uniform(2, DELTA)],
  [[23.4, 104.6], 40, wear(2, RUST, [.05, .2, .19], [.03, .035, .05])], [[21.8, 107.4], -140, wear(0, GRAY, [.33, .32, .29], [.12, .1, .08], [.05, .04, .03], true)], [[46.8, 135], -30, wear(3, BLACK, [.4, .16, .03], [.05, .07, .11], [.35, .35, .34])], [[50.2, 133.4], 20, wear(1, BROWN, [.13, .06, .2], [.07, .07, .075])],
  [[54.4, 98], -95, wear(4, FAIR, [.05, .1, .22], [.2, .17, .12])], [[-12.6, 96], 100, wear(1, BLACK, [.36, .34, .3], [.04, .05, .09], [.05, .05, .05])], [[8.2, 17.4], 170, wear(0, BROWN, [.27, .06, .05], [.06, .06, .07])], [[50.6, 74.2], -160, wear(3, GRAY, [.1, .2, .1], [.13, .12, .11], [.05, .05, .05], true)],
];
export const QUILLWOOD = { ...PLAN, planes: [GATES[1]], draw, people, kiosk: 'Go to security', socks: [[79, 74], [-31, -106, ROAD]] };
