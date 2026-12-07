// One-off generator for the Atlas mock-ups (run from a scratch dir with us-atlas,
// topojson-client and d3-geo installed: `bun gen-atlas-data.ts <out.js>`). Bakes
// US state geometry (us-atlas, ISC) pre-projected with geoAlbersUsa, plus hand-curated case data drawn from
// the local seed (scripts/import-v1-catalogue.sql synopses + seed-local-cases).
import { readFileSync, writeFileSync } from "node:fs";
import { feature, mesh } from "topojson-client";
import { geoAlbersUsa, geoPath } from "d3-geo";

const OUT = process.argv[2];
const topo = JSON.parse(readFileSync("node_modules/us-atlas/states-albers-10m.json", "utf8"));
const proj = geoAlbersUsa().scale(1300).translate([487.5, 305]);
const path = geoPath(null).digits(1);

const FIPS: Record<string, [string, string, number]> = {
  "01": ["AL", "Alabama", 5.02], "02": ["AK", "Alaska", 0.73], "04": ["AZ", "Arizona", 7.15],
  "05": ["AR", "Arkansas", 3.01], "06": ["CA", "California", 39.54], "08": ["CO", "Colorado", 5.77],
  "09": ["CT", "Connecticut", 3.61], "10": ["DE", "Delaware", 0.99], "11": ["DC", "District of Columbia", 0.69],
  "12": ["FL", "Florida", 21.54], "13": ["GA", "Georgia", 10.71], "15": ["HI", "Hawaii", 1.46],
  "16": ["ID", "Idaho", 1.84], "17": ["IL", "Illinois", 12.81], "18": ["IN", "Indiana", 6.79],
  "19": ["IA", "Iowa", 3.19], "20": ["KS", "Kansas", 2.94], "21": ["KY", "Kentucky", 4.51],
  "22": ["LA", "Louisiana", 4.66], "23": ["ME", "Maine", 1.36], "24": ["MD", "Maryland", 6.18],
  "25": ["MA", "Massachusetts", 7.03], "26": ["MI", "Michigan", 10.08], "27": ["MN", "Minnesota", 5.71],
  "28": ["MS", "Mississippi", 2.96], "29": ["MO", "Missouri", 6.15], "30": ["MT", "Montana", 1.08],
  "31": ["NE", "Nebraska", 1.96], "32": ["NV", "Nevada", 3.1], "33": ["NH", "New Hampshire", 1.38],
  "34": ["NJ", "New Jersey", 9.29], "35": ["NM", "New Mexico", 2.12], "36": ["NY", "New York", 20.2],
  "37": ["NC", "North Carolina", 10.44], "38": ["ND", "North Dakota", 0.78], "39": ["OH", "Ohio", 11.8],
  "40": ["OK", "Oklahoma", 3.96], "41": ["OR", "Oregon", 4.24], "42": ["PA", "Pennsylvania", 13.0],
  "44": ["RI", "Rhode Island", 1.1], "45": ["SC", "South Carolina", 5.12], "46": ["SD", "South Dakota", 0.89],
  "47": ["TN", "Tennessee", 6.91], "48": ["TX", "Texas", 29.15], "49": ["UT", "Utah", 3.27],
  "50": ["VT", "Vermont", 0.64], "51": ["VA", "Virginia", 8.63], "53": ["WA", "Washington", 7.71],
  "54": ["WV", "West Virginia", 1.79], "55": ["WI", "Wisconsin", 5.89], "56": ["WY", "Wyoming", 0.58],
};

const states = (feature(topo, topo.objects.states) as any).features.map((f: any) => {
  const [abbr, name, pop] = FIPS[f.id];
  const [[x0, y0], [x1, y1]] = path.bounds(f);
  const [cx, cy] = path.centroid(f);
  return { abbr, name, pop, d: path(f), c: [+cx.toFixed(1), +cy.toFixed(1)], b: [x0, y0, x1, y1].map((v) => +v.toFixed(1)) };
});
const borders = path(mesh(topo, topo.objects.states, (a: any, b: any) => a !== b));
const nation = path(feature(topo, topo.objects.nation) as any);

// ── Places: offline gazetteer slice (lat, lng) ───────────────────────────────
const P: Record<string, [string, number, number]> = {
  "CA-beverly-hills": ["Beverly Hills", 34.073, -118.4], "MD-chevy-chase": ["Chevy Chase", 38.968, -77.083],
  "ID-moscow": ["Moscow", 46.732, -117.0], "WA-pullman": ["Pullman", 46.731, -117.18],
  "PA-albrightsville": ["Albrightsville", 40.973, -75.601], "ID-boise": ["Boise", 43.615, -116.202],
  "MA-canton": ["Canton", 42.158, -71.145], "CO-boulder": ["Boulder", 40.015, -105.271],
  "CA-woodland-hills": ["Woodland Hills", 34.168, -118.606], "IA-traer": ["Traer", 42.193, -92.465],
  "MA-warren": ["Warren", 42.212, -72.191], "NC-fort-bragg": ["Fort Bragg", 35.139, -79.006],
  "CA-santa-barbara": ["Santa Barbara", 34.42, -119.698], "FL-tarpon-springs": ["Tarpon Springs", 28.146, -82.757],
  "VA-springfield": ["Springfield", 38.789, -77.187], "OK-tulsa": ["Tulsa", 36.154, -95.993],
  "SC-north-charleston": ["North Charleston", 32.855, -79.975], "AL-mobile": ["Mobile", 30.695, -88.04],
  "GA-atlanta": ["Atlanta", 33.749, -84.388], "GA-gwinnett": ["Gwinnett County", 33.956, -84.0],
  "FL-stuart": ["Stuart", 27.197, -80.253], "CA-westminster": ["Westminster", 33.759, -117.994],
  "IA-centerville": ["Centerville", 40.734, -92.874], "TX-san-antonio": ["San Antonio", 29.424, -98.494],
  "AR-little-rock": ["Little Rock", 34.746, -92.29], "MN-minneapolis": ["Minneapolis", 44.978, -93.265],
  "OH-east-cleveland": ["East Cleveland", 41.533, -81.579], "MS-olive-branch": ["Olive Branch", 34.962, -89.829],
  "AZ-phoenix": ["Phoenix", 33.448, -112.074], "OH-fairfield": ["Fairfield", 39.346, -84.56],
  "NM-albuquerque": ["Albuquerque", 35.084, -106.65], "TX-humble": ["Humble", 29.999, -95.262],
  "MT-missoula": ["Missoula", 46.872, -113.994], "OR-millersburg": ["Millersburg", 44.681, -123.063],
  "GA-conyers": ["Conyers", 33.668, -84.018], "GA-marietta": ["Marietta", 33.953, -84.55],
  "PA-morrisdale": ["Morrisdale", 41.01, -78.23], "PA-state-college": ["State College", 40.793, -77.86],
  "TX-dalhart": ["Dalhart", 36.06, -102.517], "CT-new-haven": ["New Haven", 41.308, -72.928],
  "NY-new-york": ["New York", 40.713, -74.006], "CA-san-francisco": ["San Francisco", 37.775, -122.419],
  "WA-pasco": ["Pasco", 46.24, -119.1], "WA-yakima": ["Yakima", 46.602, -120.506],
  "KS-topeka": ["Topeka", 39.048, -95.678], "IA-brooklyn": ["Brooklyn", 41.734, -92.445],
  "ND-minot": ["Minot", 48.233, -101.296], "NY-staten-island": ["Staten Island", 40.579, -74.151],
  "TN-knoxville": ["Knoxville", 35.961, -83.921], "WI-windsor": ["Windsor", 43.218, -89.341],
  "IL-alton": ["Alton", 38.891, -90.184], "FL-gainesville": ["Gainesville", 29.652, -82.325],
  "LA-new-orleans": ["New Orleans", 29.951, -90.072], "HI-honolulu": ["Honolulu", 21.307, -157.858],
  "CA-fallbrook": ["Fallbrook", 33.376, -117.251], "CA-victorville": ["Victorville", 34.536, -117.291],
  "FL-north-port": ["North Port", 27.044, -82.236], "KS-kansas-city": ["Kansas City", 39.114, -94.627],
  "SC-horry-county": ["Horry County", 33.836, -79.048], "MD-calvert-county": ["Calvert County", 38.54, -76.585],
  "FL-tallahassee": ["Tallahassee", 30.438, -84.281], "FL-miami": ["Miami", 25.762, -80.192],
  "KY-mayfield": ["Mayfield", 36.742, -88.637], "KY-bardstown": ["Bardstown", 37.809, -85.467],
  "IN-delphi": ["Delphi", 40.587, -86.675], "SC-union": ["Union", 34.716, -81.624],
  "FL-lakeland": ["Lakeland", 28.04, -81.95], "CO-aurora": ["Aurora", 39.729, -104.832],
  "CA-lake-forest": ["Lake Forest", 33.647, -117.689], "NY-litchfield": ["Litchfield", 42.99, -75.13],
  "NY-new-hartford": ["New Hartford", 43.073, -75.288], "MA-stoughton": ["Stoughton", 42.125, -71.102],
  "SC-beaufort": ["Beaufort", 32.432, -80.67], "TN-chattanooga": ["Chattanooga", 35.046, -85.309],
  "CA-palm-springs": ["Palm Springs", 33.83, -116.545], "CA-indian-wells": ["Indian Wells", 33.718, -116.341],
  "TX-lufkin": ["Lufkin", 31.338, -94.729], "AZ-chandler": ["Chandler", 33.306, -111.841],
  "ID-rexburg": ["Rexburg", 43.826, -111.789], "HI-kauai": ["Kauai", 22.07, -159.5],
  "SC-islandton": ["Islandton", 32.92, -80.93], "CO-denver": ["Denver", 39.739, -104.99], "OK-oklahoma-city": ["Oklahoma City", 35.468, -97.516], "SC-walterboro": ["Walterboro", 32.905, -80.667],
};

const places: Record<string, any> = {};
for (const [key, [label, lat, lng]] of Object.entries(P)) {
  const xy = proj([lng, lat]);
  if (!xy) throw new Error(`unprojectable ${key}`);
  places[key] = { key, label, st: key.slice(0, 2), lat, lng, x: +xy[0].toFixed(1), y: +xy[1].toFixed(1), precision: "city" };
}
for (const s of states) {
  places[s.abbr] = { key: s.abbr, label: s.name, st: s.abbr, x: s.c[0], y: s.c[1], precision: "state" };
}
// "South Texas" is a region: the state centroid nudged south, still approximate.
places["TX-south"] = { key: "TX-south", label: "South Texas", st: "TX", x: places.TX.x + 10, y: places.TX.y + 45, precision: "region" };

// ── Cases (real seed data; sources: DL Dateline, TT 20/20, FH 48 Hours, F48 The First 48, SN Snapped)
type Cov = [string, string, string]; // [source, date, media title]
type C = { id: string; t: string; p: string | null; y?: number; cov: Array<Cov>; prov?: boolean; people?: Array<[string, string]>; trail?: Array<[string, string, string, string?]>; proposed?: Array<Cov> };
const cases: Array<C> = [
  { id: "menendez", t: "Menendez killings", p: "CA-beverly-hills", y: 1989, people: [["Jose Menendez", "victim"], ["Kitty Menendez", "victim"], ["Lyle Menendez", "perpetrator"], ["Erik Menendez", "perpetrator"]], cov: [["TT", "2024-10-18", "The Menendez Brothers: Reversal of Fortune?"], ["DL", "2024-11-08", "The Menendez Brothers: Chance at Freedom"]] },
  { id: "preer", t: "Murder of Leslie Preer", p: "MD-chevy-chase", cov: [["TT", "2025-09-12", "First Comes Love, Then Comes Murder"], ["DL", "2025-10-17", "A Perfect Spring Morning"]] },
  { id: "idaho", t: "University of Idaho killings", p: "ID-moscow", y: 2022, people: [["Kaylee Goncalves", "victim"], ["Madison Mogen", "victim"], ["Xana Kernodle", "victim"], ["Ethan Chapin", "victim"], ["Bryan Kohberger", "perpetrator"]],
    cov: [["DL", "2025-05-09", "The Terrible Night on King Road"], ["TT", "2025-09-05", "Idaho Justice"]],
    trail: [["ID-moscow", "scene", "13 Nov 2022 · 1122 King Road, off campus"], ["WA-pullman", "residence", "Suspect's apartment, 9 mi west across the state line"], ["PA-albrightsville", "arrest", "30 Dec 2022 · arrested at his parents' home, ~2,100 mi east"], ["ID-boise", "trial", "Trial venue moved to Ada County; plea and sentence, Jul 2025"]] },
  { id: "read", t: "Death of John O'Keefe", p: "MA-canton", y: 2022, people: [["John O'Keefe", "victim"], ["Karen Read", "suspect"]], cov: [["DL", "2024-10-18", "The Night of the Nor'easter"], ["TT", "2025-06-18", "Karen Read: The Verdict"], ["DL", "2025-06-19", "Center of the Storm"]] },
  { id: "ramsey", t: "Murder of JonBenét Ramsey", p: "CO-boulder", y: 1996, cov: [["TT", "2024-12-13", "Forever Young: Who Killed JonBenét Ramsey?"], ["FH", "2024-12-21", "The Search for JonBenét's Killer"]] },
  { id: "krug", t: "Murder of Kristil Krug", p: "CO", cov: [["FH", "2025-11-15", "The Setup Murder of Kristil Krug"]], proposed: [["TT", "2025-09-26", "He's Right Behind You"]] },
  { id: "benefield", t: "Killing of Doug Benefield", p: "FL", cov: [["DL", "2024-11-15", "Deadly Dance"], ["SN", "2025-08-17", "Ashley Benefield"]] },
  { id: "sementilli", t: "Murder of Fabio Sementilli", p: "CA-woodland-hills", cov: [["TT", "2025-04-11", "Sex, Knives, and Videotape"], ["DL", "2025-04-11", "The Widow of Woodland Hills"]] },
  { id: "swift", t: "Murder of Karen Swift", p: "KY", cov: [["DL", "2024-11-01", "After the Halloween Party"], ["TT", "2024-11-01", "Her Last Halloween"]] },
  { id: "mills", t: "Death of Patricia Leigh Mills", p: "TX-south", cov: [["DL", "2026-01-23", "Secrets in the Ashes"]] },
  { id: "cooper", t: "Murder of Ryan Cooper", p: "IA-traer", cov: [["DL", "2025-12-12", "The Farmer's Wife"]] },
  { id: "bish", t: "Murder of Molly Bish", p: "MA-warren", y: 2000, cov: [["FH", "2025-12-06", "Help Find Molly Bish's Killer"]] },
  { id: "wimunc", t: "Murder of Holly Wimunc", p: "NC-fort-bragg", y: 2008, cov: [["TT", "2025-11-07", "You Took My Daughter"]] },
  { id: "han", t: "Han family murders", p: "CA-santa-barbara", cov: [["FH", "2025-11-01", "The Han Family Murders"]] },
  { id: "schwartz", t: "Murder of Steven Schwartz", p: "FL-tarpon-springs", y: 2014, cov: [["DL", "2025-10-31", "The Death of Dr. Schwartz"]] },
  { id: "murdaugh", t: "Murdaugh family murders", p: "SC", y: 2021, cov: [["TT", "2025-10-31", "The Murdaugh Family Murders"]], trail: [["SC-islandton", "scene", "7 Jun 2021 · Moselle hunting property, Colleton County"], ["SC-walterboro", "trial", "Colleton County Courthouse, Jan–Mar 2023"]] },
  { id: "lawrence", t: "Murder of Robin Lawrence", p: "VA-springfield", cov: [["FH", "2025-10-25", "Closing the Cold Case of Robin Lawrence"]] },
  { id: "vallow", t: "Lori Vallow Daybell murders", p: "ID", cov: [["DL", "2025-03-07", "Lori Vallow Daybell: The Jailhouse Interview"]], trail: [["AZ-chandler", "scene", "Jul 2019 · Charles Vallow shot"], ["ID-rexburg", "scene", "Sep 2019 · children last seen"], ["HI-kauai", "arrest", "Feb 2020 · arrested"], ["ID-boise", "trial", "Ada County trial, 2023"], ["AZ-phoenix", "trial", "Maricopa County trials, 2025"]] },
  { id: "blood-brothers", t: "Tulsa shooting (Blood Brothers)", p: "OK-tulsa", prov: true, cov: [], proposed: [["F48", "2026-02-26", "Blood Brothers"]] },
  { id: "four-shots", t: "Trailer park robbery shooting", p: "SC-north-charleston", prov: true, cov: [], proposed: [["F48", "2026-01-01", "Four Shots"]] },
  // Unplaced in the seed (location NULL) — the atlas shows them as "needs a pin".
  { id: "petito", t: "Death of Gabby Petito", p: null, y: 2021, cov: [["TT", "2025-02-21", "Gabby Petito: Her Parents Speak Out"]] },
  { id: "rossi", t: "Nicholas Rossi fugitive case", p: null, cov: [["DL", "2024-12-13", "The Man of Many Faces"], ["TT", "2026-01-16", "The Hunt for Mr. Right"]] },
  { id: "atrops", t: "Murder of Deborah Atrops", p: null, y: 1988, cov: [["FH", "2026-01-24", "The Mother I Wish I Knew"]] },
  { id: "howard", t: "Death of Kendy Howard", p: null, cov: [["FH", "2024-09-28", "The Bathtub Murder of Kendy Howard"]] },
  { id: "hartsfield", t: "Death of Joseph Hartsfield", p: null, y: 2023, cov: [["DL", "2026-01-16", "The Trouble with Sarah"]] },
  { id: "farris", t: "Death of Gary Farris", p: null, cov: [["DL", "2025-01-17", "A Little Patch of Perfect"], ["FH", "2025-04-26", "The Farris Wheel"]] },
  // From catalogue synopses (place named in the synopsis).
  { id: "craig", t: "Poisoning of Angela Craig", p: "CO-aurora", y: 2023, cov: [["DL", "2025-09-05", "Secrets of Exam Room 9"], ["TT", "2025-09-19", "21 Days To Murder"]] },
  { id: "markel", t: "Murder of Dan Markel", p: "FL-tallahassee", y: 2014, cov: [["DL", "2025-10-24", "Deadly Mischief"]], trail: [["FL-tallahassee", "scene", "18 Jul 2014 · ambushed in his driveway"], ["FL-miami", "other", "Murder-for-hire plot traced to South Florida"]] },
  { id: "mcstay", t: "McStay family murders", p: "CA-fallbrook", y: 2010, cov: [["TT", "2025-10-03", "What Happened to the McStays?"]], trail: [["CA-fallbrook", "home", "Feb 2010 · family vanishes"], ["CA-victorville", "found", "Nov 2013 · graves found in the Mojave"]] },
  { id: "delphi", t: "Delphi murders", p: "IN-delphi", y: 2017, cov: [["DL", "2025-02-21", "A Walk Through the Woods"]] },
  { id: "smith", t: "Susan Smith case", p: "SC-union", y: 1994, cov: [["DL", "2025-02-14", "Return to the Lake"]] },
  { id: "tibbetts", t: "Murder of Mollie Tibbetts", p: "IA-brooklyn", y: 2018, cov: [["DL", "2025-04-06", "The Last Mile"]] },
  { id: "kimes", t: "Sante & Kenny Kimes murders", p: "NY-new-york", y: 1998, cov: [["DL", "2025-01-31", "The Devil Wore White"]] },
  { id: "bob-lee", t: "Killing of Bob Lee", p: "CA-san-francisco", y: 2023, cov: [["DL", "2025-02-07", "Under the Bay Bridge"]] },
  { id: "jiang", t: "Killing of Kevin Jiang", p: "CT-new-haven", y: 2021, cov: [["FH", "2025-01-25", "The Ivy League Murder"]] },
  { id: "charlo", t: "Disappearance of Jermain Charlo", p: "MT-missoula", y: 2018, cov: [["FH", "2024-10-12", "Where is Jermain Charlo?"]] },
  { id: "markham", t: "Murder of Katelyn Markham", p: "OH-fairfield", y: 2011, cov: [["DL", "2024-09-27", "The Butterfly"]], trail: [["OH-fairfield", "home", "Aug 2011 · vanishes"], ["IN", "found", "2013 · remains found across the line in Indiana"]] },
  { id: "bernstein", t: "Murder of Blaze Bernstein", p: "CA-lake-forest", y: 2018, cov: [["FH", "2024-09-21", "The Life and Death of Blaze Bernstein"]] },
  { id: "wood", t: "Disappearance of Sara Anne Wood", p: "NY-litchfield", y: 1993, cov: [["FH", "2024-09-21", "The Unending Search for Sara Anne Wood"]] },
  { id: "herndon", t: "Murder of Lance Herndon", p: "GA-atlanta", y: 1996, cov: [["DL", "2024-11-22", "The Killer Among Them"]] },
  { id: "murphy", t: "Murder of Mary Ann Murphy", p: "TX-humble", cov: [["DL", "2024-10-11", "Down the Rabbit Hole"]] },
  { id: "sunford", t: "Murder of Desiree Sunford", p: "WA-yakima", y: 2013, cov: [["DL", "2025-03-14", "Deadly Entanglement"]] },
  { id: "yoder", t: "Poisoning of Mary Yoder", p: "NY-new-hartford", y: 2015, cov: [["DL", "2025-03-21", "Poison Twist"]] },
  { id: "sisco", t: "Murders of Mike Sisco & Karen Harkness", p: "KS-topeka", y: 2002, cov: [["DL", "2025-04-04", "Deadly Obsession"]] },
  { id: "knutson", t: "Murder of Anita Knutson", p: "ND-minot", y: 2003, cov: [["DL", "2025-05-02", "Murder in Minot"]] },
  { id: "mapes", t: "Death of Simeonette Mapes-Crupi", p: "NY-staten-island", cov: [["DL", "2025-05-04", "Secrets of the Sliding Door"]] },
  { id: "berry", t: "Murder of Johnia Berry", p: "TN-knoxville", y: 2004, cov: [["TT", "2025-05-16", "Blood on the Door"]] },
  { id: "childs", t: "Murder of Jeanie Ann Childs", p: "MN-minneapolis", y: 1993, cov: [["FH", "2025-05-17", "The Footprint"]] },
  { id: "halderson", t: "Murders of Bart & Krista Halderson", p: "WI-windsor", y: 2021, cov: [["TT", "2025-05-30", "Road Map to Murder"]] },
  { id: "woodward", t: "Disappearance of Bonnie Woodward", p: "IL-alton", y: 2010, cov: [["TT", "2025-06-06", "I Have Killed For You"]] },
  { id: "aguilar", t: "Murder of Christian Aguilar", p: "FL-gainesville", y: 2012, cov: [["TT", "2025-06-20", "They Know Everything"]] },
  { id: "tokuhara", t: "Killing of Jon Tokuhara", p: "HI-honolulu", cov: [["DL", "2025-10-03", "The Bucket Hat Mystery"]] },
  { id: "lee", t: "Murder of Denise Amber Lee", p: "FL-north-port", y: 2008, cov: [["TT", "2025-10-10", "Life on the Line"]] },
  { id: "rice", t: "Disappearance of Gregory Rice", p: "SC-horry-county", y: 2020, cov: [["TT", "2025-10-17", "Driven to Death"]] },
  { id: "shymanski", t: "Murder of Joe Shymanski", p: "MD-calvert-county", y: 2023, cov: [["FH", "2025-10-18", "My Uncle Joe's Murder"]] },
  { id: "currin", t: "Murder of Jessica Currin", p: "KY-mayfield", y: 2000, cov: [["TT", "2025-10-24", "Lost in the Night"]] },
  { id: "rogers", t: "Bardstown disappearances", p: "KY-bardstown", cov: [["DL", "2025-11-07", "The Trouble in Bardstown"]] },
  { id: "birchmore", t: "Death of Sandra Birchmore", p: "MA-stoughton", y: 2021, cov: [["DL", "2025-09-19", "The Betrayal of Sandra Birchmore"]] },
  { id: "edwards", t: "Murder of Mary Catherine Edwards", p: "SC-beaufort", y: 2015, cov: [["FH", "2024-11-09", "Tracking the Killer of Mary Catherine Edwards"]] },
  { id: "pace", t: "Murder of Jasmine Pace", p: "TN-chattanooga", y: 2022, cov: [["DL", "2025-04-13", "The Pin at Apartment 210"]] },
  { id: "lambert", t: "Murder of Clifford Lambert", p: "CA-palm-springs", y: 2014, cov: [["DL", "2025-10-10", "The Prince, The Whiz Kid & The Millionaire"]] },
  { id: "triano", t: "Murder of Gary Triano", p: "CA-indian-wells", y: 1996, cov: [["TT", "2025-01-24", "Explosive Secrets"]] },
  { id: "saenz", t: "DaVita dialysis killings", p: "TX-lufkin", y: 2008, cov: [["SN", "2025-01-19", "Kimberly Saenz"]] },
  { id: "shakespeare", t: "Murder of Abraham Shakespeare", p: "FL-lakeland", y: 2009, cov: [["TT", "2025-04-18", "Unlucky Numbers"]] },
  { id: "harris", t: "Death of Sarah Harris", p: "MD", y: 2022, cov: [["FH", "2024-10-05", "The Depraved Heart Murder"]] },
  { id: "cold-blooded", t: "Remote Alaska town murder", p: "AK", prov: true, cov: [["TT", "2024-09-20", "Cold Blooded"]] },
  { id: "parcell", t: "Murder of Christina Parcell", p: "SC", y: 2021, cov: [["TT", "2025-05-02", "The Rose Petal Murder"]] },
  { id: "mcclendon", t: "Death of Davis McClendon", p: "SC", cov: [["FH", "2025-03-01", "The Hit-and-Run Homicide of Davis McClendon"]] },
  { id: "blauvelt", t: "Murder of Cati Blauvelt", p: "SC", cov: [["FH", "2025-03-08", "Cati Blauvelt: Death of a Soldier's Wife"]] },
  // Snapped — place from synopsis
  { id: "thornhill", t: "Murder of Tom Thornhill", p: "FL-stuart", cov: [["SN", "2024-07-07", "Nicole Thornhill"]] },
  { id: "burchard", t: "Murder of Tom Burchard", p: "NV", cov: [["SN", "2024-07-14", "Kelsey Turner"]] },
  { id: "vasquez", t: "Westminster apartment murder", p: "CA-westminster", cov: [["SN", "2024-07-21", "Olga Vasquez-Collazos"]] },
  { id: "pasa", t: "Murder of Tim Pasa", p: "IA-centerville", y: 2018, cov: [["SN", "2024-08-04", "Barbara Pasa"]] },
  { id: "kardone", t: "Killing of Martell DeRouen", p: "TX-san-antonio", y: 2021, cov: [["SN", "2024-08-11", "Sasha Skare"]] },
  { id: "taylor", t: "Murder of Roy Taylor", p: "AR-little-rock", y: 1988, cov: [["SN", "2024-08-25", "Debra Taylor"]] },
  { id: "jenkins", t: "East Cleveland assault and murders", p: "OH-east-cleveland", cov: [["SN", "2024-09-01", "Tonica Jenkins"]] },
  { id: "barden", t: "Murder of Willie Barden", p: "MS-olive-branch", y: 2019, cov: [["SN", "2024-09-08", "Felicia Barden"]] },
  { id: "gold", t: "Murder of Chuck Gold", p: "AZ-phoenix", cov: [["SN", "2024-09-15", "Carole Gold"]] },
  { id: "mcarthur", t: "Murder of Alice McArthur", p: "AR-little-rock", y: 1982, cov: [["SN", "2024-09-22", "Mary Lee Orsini"]] },
  { id: "roth", t: "Murder of Ellen Roth", p: "NM-albuquerque", cov: [["SN", "2024-10-06", "Cathleen Roth"]] },
  { id: "samard", t: "Death of Ken Samard", p: "OR-millersburg", y: 2016, cov: [["SN", "2024-10-13", "Roberta Samard"]] },
  { id: "lewis", t: "Murder of Rosalyn Lewis", p: "GA-conyers", cov: [["SN", "2024-10-20", "Joyce Pelzer"]] },
  { id: "bettig", t: "Murder of Ronald Bettig", p: "PA-state-college", y: 2022, cov: [["SN", "2024-11-03", "Danelle Geier"]] },
  { id: "frazier", t: "Dalhart ranch disappearance", p: "TX-dalhart", cov: [["SN", "2024-11-24", "Camilla Frazier"]] },
  { id: "stuart", t: "Pasco grandmother shooting", p: "WA-pasco", y: 2009, cov: [["SN", "2025-02-16", "Tashia Stuart"]] },
  { id: "groh", t: "Death of Kimberly Groh's husband", p: "SC", cov: [["SN", "2024-12-22", "Kimberly Groh"]] },
  { id: "rhue", t: "Murder of a coastal SC veteran", p: "SC", prov: true, cov: [["SN", "2024-11-17", "Tiesh Rhue"]] },
  { id: "wright", t: "Hit-and-run killing of a musician", p: "SC", prov: true, cov: [["SN", "2025-07-06", "Angelita Wright"]] },
  // The First 48 — Tulsa, Mobile, Gwinnett: provisional, victims unnamed in synopses
  ...([
    ["OK-tulsa", "uptown", "Bar owner shot breaking up a fight", "2024-05-30", "Murder at The Uptown"],
    ["OK-tulsa", "complex", "Housing complex home invasion", "2024-06-06", "Complex Terror"],
    ["OK-tulsa", "impact", "Late-night meeting shooting", "2024-06-13", "Sudden Impact"],
    ["OK-tulsa", "bathtub", "Woman, 69, found in bathtub", "2024-07-11", "Below The Surface"],
    ["OK-tulsa", "welfare", "Man, 65, killed and robbed", "2025-01-09", "Seeking Justice"],
    ["OK-tulsa", "minibike", "Shooting by a minibike rider", "2025-01-30", "Minibike Murder"],
    ["OK-tulsa", "party", "Birthday party killing", "2025-03-27", "Armed to Party"],
    ["OK-tulsa", "cassidy", "Missing newlywed", "2025-04-03", "A Killer Among Us"],
    ["OK-tulsa", "friends", "Man shot outside family home", "2025-06-12", "Friends No More"],
    ["OK-tulsa", "youth", "Daylight teen shooting", "2025-06-26", "Broken Youth"],
    ["OK-tulsa", "wrong-girl", "Apartment complex shooting", "2025-07-17", "The Wrong Girl"],
    ["OK-tulsa", "lured", "Father lured to a parking lot", "2025-09-04", "Deadly Connection"],
    ["OK-tulsa", "homeless", "Two men near a crime scene", "2025-10-09", "Inside the Tape Special #19"],
    ["OK-tulsa", "betrayal", "Two women killed, a third missing", "2026-01-08", "Betrayal"],
    ["OK-tulsa", "encampment", "Father of six shot in an encampment", "2026-01-15", "A Lonely Place to Die"],
    ["OK-tulsa", "doorway", "College student shot in a doorway", "2026-01-29", "Unfriendly Fire"],
    ["OK-tulsa", "bud-room", "Bud Room argument killing", "2026-02-12", "Murder in the Bud Room & A Mother Taken"],
    ["OK-tulsa", "blood-trail", "Trail-of-blood killing", "2026-02-19", "Circle of Friends & Rearview Murder"],
    ["AL-mobile", "highway", "Two men shot on the highway", "2024-06-20", "Hunted on the Highway"],
    ["AL-mobile", "bad-business", "Atlanta father shot in Mobile", "2024-06-27", "Bad Business"],
    ["AL-mobile", "username", "Teen killed via social media lure", "2024-07-18", "Death by Username"],
    ["AL-mobile", "streets", "Teenage girl killed in chain reaction", "2025-01-01", "Streets of Pain"],
    ["AL-mobile", "flash", "Father shot by a friend", "2025-01-02", "Gun Runner/In a Flash"],
    ["AL-mobile", "porch", "Father killed on a front porch", "2025-01-23", "Tangled Web"],
    ["AL-mobile", "new-year", "Mother missing on New Year's Day", "2025-07-24", "One Night in Mobile"],
    ["AL-mobile", "collision", "Road collision shooting", "2026-02-19", "Circle of Friends & Rearview Murder"],
    ["GA-gwinnett", "deputy", "Retired deputy killed in robbery", "2025-01-16", "Deadly Spree"],
    ["GA-gwinnett", "nightclub", "Nightclub shooting", "2025-02-06", "Chain Reaction"],
    ["GA-gwinnett", "park", "Party in a county park", "2025-02-13", "Silent Parties"],
    ["GA-gwinnett", "mask", "Soccer fan shot in daylight", "2025-07-31", "The Man in the Mask"],
    ["GA-gwinnett", "abduction", "Mother abducted before her son", "2026-02-12", "Murder in the Bud Room & A Mother Taken"],
    ["MN-minneapolis", "bus", "Shooting caught on a bus camera", "2024-08-29", "Inside the Tape Special #16"],
    ["GA-atlanta", "brothers", "Two brothers shot at home", "2024-08-22", "Inside the Tape Special #15"],
    ["LA-new-orleans", "controller", "Student shot over a game controller", "2025-09-11", "Inside the Tape Special #17"],
    ["KS-kansas-city", "bridge", "Body found in a bridge", "2025-10-16", "Inside the Tape Special #20"],
  ] as const).map(([p, id, t, d, mt]) => ({ id: `f48-${id}`, t, p, prov: true, cov: [["F48", d, mt]] as Array<Cov> })),
];

const SOURCES = { DL: "Dateline", TT: "20/20", FH: "48 Hours", F48: "The First 48", SN: "Snapped" };
const NOW = "2026-03-08";
const day = (s: string) => Math.floor(Date.parse(`${s}T00:00:00Z`) / 86400000);

function waves(cov: Array<Cov>) {
  const sorted = [...cov].sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  const out: Array<{ start: string; end: string; srcs: Array<string>; convergedAt: string | null; lag: number | null }> = [];
  let cur: Array<Cov> = [];
  const flush = () => {
    if (!cur.length) return;
    const srcs: Array<string> = [];
    let convergedAt: string | null = null;
    for (const c of cur) if (!srcs.includes(c[0])) { srcs.push(c[0]); if (srcs.length === 2) convergedAt = c[1]; }
    out.push({ start: cur[0][1], end: cur.at(-1)![1], srcs, convergedAt, lag: convergedAt ? day(convergedAt) - day(cur[0][1]) : null });
    cur = [];
  };
  for (const c of sorted) {
    if (cur.length && day(c[1]) - day(cur.at(-1)![1]) > 90) flush();
    cur.push(c);
  }
  flush();
  return out;
}
function heatAt(cov: Array<Cov>, t: string) {
  const T = day(t);
  const past = cov.filter((c) => day(c[1]) <= T);
  if (!past.length) return 0;
  const last = Math.max(...past.map((c) => day(c[1])));
  const recentSources = new Set(past.filter((c) => T - day(c[1]) <= 90).map((c) => c[0])).size;
  return (1 + 2 * recentSources) * Math.exp(-(T - last) / 90);
}

// Stable, typewritten case numbers: CW-<ST>-<4 digits>
function caseNo(id: string, st: string) {
  let h = 2166136261;
  for (const ch of id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return `CW-${st}-${String(h % 10000).padStart(4, "0")}`;
}

const outCases = cases.map((c) => {
  const pl = c.p ? places[c.p] : null;
  const w = waves(c.cov);
  return {
    id: c.id, t: c.t, p: c.p, st: pl?.st ?? null, y: c.y ?? null, prov: !!c.prov, people: c.people ?? [],
    no: caseNo(c.id, pl?.st ?? "XX"),
    cov: c.cov, proposed: c.proposed ?? [], trail: c.trail ?? [],
    waves: w, converged: w.filter((x) => x.convergedAt).map((x) => x.convergedAt),
    heat: +heatAt(c.cov, NOW).toFixed(3),
  };
});

// State climate: coverage items vs population share → obsession index
const totalItems = outCases.reduce((n, c) => n + (c.p ? c.cov.length : 0), 0);
const totalPop = states.reduce((n: number, s: any) => n + s.pop, 0);
const climate = states.map((s: any) => {
  const cs = outCases.filter((c) => c.st === s.abbr);
  const items = cs.reduce((n, c) => n + c.cov.length, 0);
  const srcs = new Set(cs.flatMap((c) => c.cov.map((x) => x[0])));
  const share = items / totalItems;
  const index = share / (s.pop / totalPop);
  const topSrc = [...srcs].map((k) => [k, cs.reduce((n, c) => n + c.cov.filter((x) => x[0] === k).length, 0)] as const).sort((a, b) => b[1] - a[1])[0];
  return { st: s.abbr, name: s.name, pop: s.pop, cases: cs.length, items, sources: srcs.size, perM: +(items / s.pop).toFixed(2), index: +index.toFixed(2), topSrc: topSrc ? { k: topSrc[0], share: +(topSrc[1] / items).toFixed(2) } : null };
});

const months: Array<{ m: string; n: number; conv: number }> = [];
for (let y = 2024, mo = 5; y < 2026 || (y === 2026 && mo <= 3); mo === 12 ? (y++, (mo = 1)) : mo++) {
  const m = `${y}-${String(mo).padStart(2, "0")}`;
  const n = outCases.reduce((k, c) => k + c.cov.filter((x) => x[1].startsWith(m)).length, 0);
  const conv = outCases.reduce((k, c) => k + c.converged.filter((x) => x!.startsWith(m)).length, 0);
  months.push({ m, n, conv });
}

const heatAtFn = `(${heatAt.toString().replace(/: Array<Cov>|: string/g, "")})`;
const data = { NOW, SOURCES, states, borders, nation, places, cases: outCases, climate, months, totalItems };
writeFileSync(OUT, `/* Generated for the Atlas mock-ups. Geometry: us-atlas (ISC), geoAlbersUsa 975×610. Case data: CrimeWeb local seed + catalogue synopses. */\nwindow.ATLAS = ${JSON.stringify(data)};\n`);
console.log("cases", outCases.length, "items", totalItems, "bytes", JSON.stringify(data).length);
console.log(climate.filter((c: any) => c.items).sort((a: any, b: any) => b.index - a.index).map((c: any) => `${c.st} ${c.items} ${c.index} ${c.perM}`).join("\n"));
console.log(outCases.filter((c) => c.converged.length).map((c) => c.id + " " + c.converged).join("\n"));
console.log(months.map((m) => `${m.m}:${m.n}/${m.conv}`).join(" "));
void heatAtFn;
