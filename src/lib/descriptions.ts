// Short, original summaries of the main ideas behind popular opening families.
export interface FamilyInfo {
  summary: string;
  ideas: string[];
  style: 'Open' | 'Semi-open' | 'Closed' | 'Semi-closed' | 'Flank' | 'Gambit' | 'Hypermodern';
}

export const FAMILY_INFO: Record<string, FamilyInfo> = {
  'Sicilian Defense': {
    style: 'Semi-open',
    summary: 'Black answers 1.e4 with ...c5, fighting for d4 from the side and creating an imbalanced position. The most popular and deeply analysed reply to 1.e4.',
    ideas: ['Trade the c-pawn for White\'s d-pawn to gain a central majority', 'Counterplay on the half-open c-file and queenside', 'White often attacks on the kingside with opposite-side castling'],
  },
  'Ruy Lopez': {
    style: 'Open',
    summary: 'After 1.e4 e5 2.Nf3 Nc6 3.Bb5 White puts indirect pressure on e5 by attacking its defender. A classical opening with centuries of theory.',
    ideas: ['Slow pressure on e5 and a later d4 break', 'The bishop often retreats to a4 and b3, eyeing f7', 'Black chooses between solid (Berlin, Closed) and sharp (Marshall, Open) systems'],
  },
  'Italian Game': {
    style: 'Open',
    summary: 'White develops the bishop to c4, aiming at f7, the weakest point in Black\'s camp. Ranges from quiet manoeuvring (Giuoco Pianissimo) to wild gambits (Evans, Fried Liver).',
    ideas: ['Quick development and early castling', 'c3 and d4 to build a pawn centre', 'Tactics against f7 when Black is careless'],
  },
  'French Defense': {
    style: 'Semi-closed',
    summary: '1.e4 e6 followed by ...d5. Black accepts a somewhat cramped position in exchange for a rock-solid pawn chain and clear counterplay against White\'s centre.',
    ideas: ['Strike the base of White\'s chain with ...c5 and ...f6', 'The light-squared bishop is often Black\'s problem piece', 'White frequently gains space with e5 and attacks the kingside'],
  },
  'Caro-Kann Defense': {
    style: 'Semi-open',
    summary: '1.e4 c6 prepares ...d5 while keeping the c8-bishop free to develop. Known for its soundness and good endgames for Black.',
    ideas: ['Develop the bishop to f5 or g4 before ...e6', 'Solid pawn structure with few weaknesses', 'White chooses between the Advance, Exchange, Panov and Classical lines'],
  },
  "Queen's Gambit": {
    style: 'Closed',
    summary: '1.d4 d5 2.c4 offers a wing pawn to deflect Black\'s d-pawn from the centre. Black can take (Accepted) or hold the centre (Declined).',
    ideas: ['White aims for e4 and central control', 'In the QGD Black stays solid with ...e6 and ...Nf6', 'Minority attacks and isolated-pawn positions are common themes'],
  },
  'Slav Defense': {
    style: 'Closed',
    summary: 'Black defends d5 with ...c6 instead of ...e6, keeping the c8-bishop\'s diagonal open. One of the most reliable answers to the Queen\'s Gambit.',
    ideas: ['Develop the bishop to f5 or g4 early', 'Sometimes take on c4 and try to keep the pawn with ...b5', 'Very solid central structure'],
  },
  'Semi-Slav Defense': {
    style: 'Closed',
    summary: 'Combines ...c6 and ...e6, building a strong triangle on d5. Leads to some of the sharpest lines in all of 1.d4 theory, such as the Meran and Botvinnik.',
    ideas: ['Black often captures on c4 and expands with ...b5', 'Dynamic central breaks with ...c5 or ...e5', 'Sharp tactical lines with opposite-side play'],
  },
  "King's Indian Defense": {
    style: 'Hypermodern',
    summary: 'Black lets White build a big centre, fianchettoes the king\'s bishop and strikes back later with ...e5 or ...c5. Famous for violent kingside attacks.',
    ideas: ['Fianchetto on g7 and castle quickly', 'Counter with ...e5 then ...f5 for a kingside storm', 'White usually plays on the queenside with c5'],
  },
  'Nimzo-Indian Defense': {
    style: 'Hypermodern',
    summary: '1.d4 Nf6 2.c4 e6 3.Nc3 Bb4. Black pins the knight to stop e4, ready to give up the bishop pair to damage White\'s pawns.',
    ideas: ['Control e4 with pieces, not pawns', 'Doubled c-pawns can become targets', 'Flexible: Black adapts structure to White\'s setup'],
  },
  'Grünfeld Defense': {
    style: 'Hypermodern',
    summary: 'Black fianchettoes and hits the centre with ...d5, inviting White to build a broad pawn front that then becomes a target.',
    ideas: ['Pressure d4 with the g7-bishop, ...c5 and ...Nc6', 'The Exchange Variation gives White a big centre to defend', 'Highly theoretical and concrete'],
  },
  "Queen's Indian Defense": {
    style: 'Hypermodern',
    summary: 'Black answers 3.Nf3 with ...b6, fighting for e4 with the light-squared bishop. Solid and positional.',
    ideas: ['Bishop to b7 or a6 to target e4 and c4', 'Keep the position flexible and sound', 'Often transposes to Nimzo- or Bogo-Indian structures'],
  },
  'English Opening': {
    style: 'Flank',
    summary: '1.c4 controls d5 from the wing. Can become a reversed Sicilian, a hedgehog, or transpose into 1.d4 openings.',
    ideas: ['Fianchetto with g3 and Bg2 to pressure the long diagonal', 'Control d5 with Nc3 and c4', 'Highly transpositional and flexible'],
  },
  'Réti Opening': {
    style: 'Hypermodern',
    summary: '1.Nf3 followed by c4 and g3. White controls the centre from a distance and invites Black to overextend.',
    ideas: ['Flank pressure on d5 with c4', 'Double fianchetto setups are common', 'Flexible move orders that avoid early theory'],
  },
  'Catalan Opening': {
    style: 'Closed',
    summary: 'White combines the Queen\'s Gambit with a kingside fianchetto, aiming the g2-bishop at Black\'s queenside.',
    ideas: ['Long-term pressure along the h1–a8 diagonal', 'White may sacrifice the c4-pawn for activity', 'Positional, squeezing play'],
  },
  "King's Gambit": {
    style: 'Gambit',
    summary: '1.e4 e5 2.f4. A romantic gambit: White offers a pawn to open the f-file and seize the centre with d4.',
    ideas: ['Open the f-file against f7', 'Rapid development in exchange for material', 'Black can keep the pawn or return it for a lead in development'],
  },
  'Scotch Game': {
    style: 'Open',
    summary: '1.e4 e5 2.Nf3 Nc6 3.d4 opens the centre immediately and gives White free piece play.',
    ideas: ['Exchange on d4 to open lines early', 'Typical structures with Nxd4 and quick development', 'Scotch Gambit lines offer a pawn for activity'],
  },
  "Petrov's Defense": {
    style: 'Open',
    summary: 'Black mirrors White with 2...Nf6, counterattacking e4 instead of defending e5. Extremely solid and drawish at top level.',
    ideas: ['Symmetry and solidity', 'Avoid the trap 3.Nxe5 Nxe4?! 4.Qe2', 'Lead to simplified, equal positions'],
  },
  'Four Knights Game': {
    style: 'Open',
    summary: 'Both sides develop knights to their natural squares. Classical and principled, including the Spanish and Scotch Four Knights.',
    ideas: ['Natural development', 'Bb5 lines resemble the Ruy Lopez', 'The Belgrade Gambit adds sharp options'],
  },
  'Scandinavian Defense': {
    style: 'Semi-open',
    summary: '1.e4 d5 immediately challenges e4. Black usually recaptures with the queen and develops quickly.',
    ideas: ['Queen often retreats to a5, d6 or d8', 'Easy development with ...Bf5/...Bg4 and ...c6', 'Forces a direct, low-theory game'],
  },
  'Alekhine Defense': {
    style: 'Hypermodern',
    summary: '1.e4 Nf6 provokes White\'s pawns forward to become targets. Provocative and unbalanced.',
    ideas: ['Lure the pawns to e5, d4, c4 and f4', 'Undermine the overextended centre', 'The Four Pawns Attack is the sharpest test'],
  },
  'Pirc Defense': {
    style: 'Hypermodern',
    summary: '1.e4 d6 2.d4 Nf6 3.Nc3 g6. Black fianchettoes and lets White take the centre before counterattacking it.',
    ideas: ['Kingside fianchetto with ...Bg7', 'Breaks with ...e5 or ...c5', 'The Austrian Attack (f4) is White\'s most aggressive try'],
  },
  'Modern Defense': {
    style: 'Hypermodern',
    summary: 'Black plays an early ...g6 and ...Bg7, delaying ...Nf6 to keep maximum flexibility.',
    ideas: ['Flexible piece placement', 'Pressure on the long diagonal', 'Can transpose to the Pirc or King\'s Indian'],
  },
  'Dutch Defense': {
    style: 'Flank',
    summary: '1.d4 f5 grabs e4 and prepares kingside play. Includes the Stonewall, Leningrad and Classical systems.',
    ideas: ['Control of e4', 'Kingside attacking chances', 'The e6-square and king safety need care'],
  },
  'Benoni Defense': {
    style: 'Semi-closed',
    summary: 'Black plays ...c5 against d4, creating an asymmetrical pawn structure with a queenside majority and dynamic piece play.',
    ideas: ['Queenside majority and ...b5 expansion', 'Pressure on the long diagonal', 'White aims for e4–e5 in the centre'],
  },
  'Benko Gambit': {
    style: 'Gambit',
    summary: 'After 1.d4 Nf6 2.c4 c5 3.d5 b5 Black sacrifices a pawn for long-term pressure on the open a- and b-files.',
    ideas: ['Rooks on the a- and b-files', 'Fianchettoed bishop on g7 bears down the long diagonal', 'Compensation lasts into the endgame'],
  },
  'Bogo-Indian Defense': {
    style: 'Hypermodern',
    summary: 'A Nimzo-like check with ...Bb4+ when White avoids Nc3. Solid and flexible.',
    ideas: ['Early ...Bb4+ to disrupt development', 'Often trade the bishop for White\'s', 'Simple, sound development'],
  },
  'Tarrasch Defense': {
    style: 'Closed',
    summary: 'Black plays ...c5 against the Queen\'s Gambit, accepting an isolated d-pawn in exchange for free piece play.',
    ideas: ['Isolated queen\'s pawn positions', 'Active pieces compensate for the weakness', 'The Schara–Hennig Gambit is a sharp sideline'],
  },
  'Vienna Game': {
    style: 'Open',
    summary: '1.e4 e5 2.Nc3 supports a later f4 push while keeping options open.',
    ideas: ['Prepare f4 with the knight guarding e4', 'The Vienna Gambit is an aggressive try', 'Can transpose to King\'s Gambit structures'],
  },
  "Bishop's Opening": {
    style: 'Open',
    summary: '1.e4 e5 2.Bc4 aims at f7 immediately while keeping the f-pawn and knight flexible.',
    ideas: ['Early pressure on f7', 'Transpositions to Italian and Vienna lines', 'Avoids Petrov\'s Defense'],
  },
  'Philidor Defense': {
    style: 'Open',
    summary: '1.e4 e5 2.Nf3 d6 defends e5 with a pawn. Solid but passive, with some sharp gambit branches.',
    ideas: ['Keep the e5 strongpoint', 'Hanham setups with ...Nd7 and ...c6', 'White often gets a space advantage'],
  },
  'London System': {
    style: 'Closed',
    summary: 'White sets up d4, Bf4, e3, c3 and Nf3 almost regardless of Black\'s moves. Easy to learn and very solid.',
    ideas: ['A fixed, reliable setup', 'Bishop outside the pawn chain on f4', 'Kingside attacks with Ne5 and h4 in some lines'],
  },
  "Queen's Pawn Game": {
    style: 'Closed',
    summary: '1.d4 lines that avoid the main Queen\'s Gambit, including the Colle, London and Torre systems.',
    ideas: ['System-based play', 'Solid centre with d4 and e3', 'Avoiding heavy theory'],
  },
  "King's Indian Attack": {
    style: 'Closed',
    summary: 'A reversed King\'s Indian for White: Nf3, g3, Bg2, O-O, d3 and often e4, usable against almost anything.',
    ideas: ['A universal system', 'Kingside attack with e5 and h4', 'Popular against French and Sicilian setups'],
  },
  'Bird Opening': {
    style: 'Flank',
    summary: '1.f4 controls e5 and aims for a reversed Dutch.',
    ideas: ['Control of e5', 'Kingside space', 'Watch out for From\'s Gambit 1...e5'],
  },
  'Trompowsky Attack': {
    style: 'Closed',
    summary: '1.d4 Nf6 2.Bg5 attacks the knight right away and avoids mainstream Indian theory.',
    ideas: ['Threatens to double Black\'s pawns', 'Quick, offbeat play', 'Rich in independent ideas'],
  },
  'Nimzowitsch Defense': {
    style: 'Hypermodern',
    summary: '1.e4 Nc6 develops a piece and invites White to choose the structure.',
    ideas: ['Piece pressure on d4', 'Transpositions to 1.e4 e5 or Scandinavian setups', 'Offbeat surprise weapon'],
  },
  'Center Game': {
    style: 'Open',
    summary: '1.e4 e5 2.d4 exd4 3.Qxd4 opens the centre at once, at the cost of the queen coming out early.',
    ideas: ['Early queen activity', 'Queenside castling and attack', 'Black gains time hitting the queen'],
  },
  'Danish Gambit': {
    style: 'Gambit',
    summary: 'White sacrifices up to two pawns for an enormous lead in development and two raking bishops.',
    ideas: ['Bishops on c4 and b2 aim at the king', 'Development over material', 'Black can return material to neutralise'],
  },
  'Englund Gambit': {
    style: 'Gambit',
    summary: '1.d4 e5 is a dubious but trappy gambit for Black.',
    ideas: ['Tricks against careless development', 'Objectively unsound', 'Know the traps on both sides'],
  },
  'Latvian Gambit': {
    style: 'Gambit',
    summary: '1.e4 e5 2.Nf3 f5 is a wild counter-gambit that leads to sharp, risky play.',
    ideas: ['Immediate counterattack on e4', 'Highly tactical', 'Risky for Black against good preparation'],
  },
  'Blackmar-Diemer Gambit': {
    style: 'Gambit',
    summary: '1.d4 d5 2.e4 dxe4 3.Nc3 and f3. White gives a pawn for open lines and attacking chances.',
    ideas: ['Open f-file after f3', 'Fast development and kingside attack', 'Black must defend accurately'],
  },
  'Ponziani Opening': {
    style: 'Open',
    summary: '1.e4 e5 2.Nf3 Nc6 3.c3 prepares d4 to build a full centre.',
    ideas: ['Build a pawn centre with d4', 'Black often strikes back with ...d5 or ...Nf6', 'Rare but sound'],
  },
  'Three Knights Opening': {
    style: 'Open',
    summary: 'Both sides develop knights; Black avoids the fourth with ...g6 or ...Bb4 setups.',
    ideas: ['Natural development', 'Transposes easily', 'Offers independent fianchetto lines'],
  },
  'Old Indian Defense': {
    style: 'Hypermodern',
    summary: 'Black sets up ...d6, ...Nbd7 and ...e5 without the fianchetto of the King\'s Indian.',
    ideas: ['Solid central structure', 'Bishop on e7 rather than g7', 'Fewer forcing lines'],
  },
  'Neo-Grünfeld Defense': {
    style: 'Hypermodern',
    summary: 'A Grünfeld-style setup against White\'s fianchetto lines.',
    ideas: ['...d5 against a g3 setup', 'Pressure on d4', 'Positional play'],
  },
  'Zukertort Opening': {
    style: 'Flank',
    summary: 'Lines starting 1.Nf3 that do not follow a specific named system.',
    ideas: ['Flexible development', 'Transpositions to d4 and c4 openings', 'Avoids committing the centre pawns'],
  },
  'Indian Defense': {
    style: 'Hypermodern',
    summary: '1.d4 Nf6 lines outside the main named Indian systems, including the Budapest Gambit and many sidelines.',
    ideas: ['Control e4 with the knight', 'Choose structure later', 'Many offbeat gambits'],
  },
  "King's Pawn Game": {
    style: 'Open',
    summary: '1.e4 lines not covered by a more specific name.',
    ideas: ['Classical central play', 'Rare second moves', 'Often transposes'],
  },
  'Torre Attack': {
    style: 'Closed',
    summary: 'White plays d4, Nf3 and Bg5, pinning the knight and setting up a solid system.',
    ideas: ['Pin on the f6-knight', 'e3, c3 and Nbd2 setup', 'The e4 break'],
  },
  'Polish Opening': {
    style: 'Flank',
    summary: '1.b4 grabs space on the queenside and prepares Bb2.',
    ideas: ['Queenside space', 'Pressure on the long diagonal', 'Surprise value'],
  },
  'Grob Opening': {
    style: 'Flank',
    summary: '1.g4 is an aggressive, offbeat flank move with tricky tactical ideas.',
    ideas: ['Bishop on g2 hits b7', 'Weakens White\'s own kingside', 'Trap-heavy'],
  },
};

export function infoFor(group: string): FamilyInfo | undefined {
  return FAMILY_INFO[group];
}

export const POPULAR = [
  'Sicilian Defense', 'Ruy Lopez', 'Italian Game', 'French Defense', 'Caro-Kann Defense',
  "Queen's Gambit", 'Slav Defense', "King's Indian Defense", 'Nimzo-Indian Defense', 'English Opening',
  'Scotch Game', 'Grünfeld Defense', 'London System', 'Scandinavian Defense', 'Catalan Opening',
  "King's Gambit", 'Pirc Defense', 'Dutch Defense', 'Vienna Game', "Queen's Indian Defense",
];
