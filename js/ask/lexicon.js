// Football dictionary: team names and slang, player nicknames, and words that are never names.
export const TEAM_WORDS = {
  ARI: 'arizona|cardinals|cards', ATL: 'atlanta|falcons|dirty birds', BAL: 'baltimore|ravens', BUF: 'buffalo|bills',
  CAR: 'carolina|panthers', CHI: 'chicago|bears|da bears', CIN: 'cincinnati|bengals', CLE: 'cleveland|browns',
  DAL: 'dallas|cowboys|boys', DEN: 'denver|broncos', DET: 'detroit|lions', GB: 'green bay|packers|pack|cheeseheads|gb',
  HOU: 'houston|texans', IND: 'indianapolis|indy|colts', JAX: 'jacksonville|jaguars|jags', KC: 'kansas city|chiefs|kc',
  LA: 'rams|la rams|los angeles rams', LAC: 'chargers|bolts', LV: 'las vegas|vegas|raiders', MIA: 'miami|dolphins|fins',
  MIN: 'minnesota|vikings|vikes', NE: 'new england|patriots|pats', NO: 'new orleans|saints', NYG: 'giants|g men|big blue',
  NYJ: 'jets', PHI: 'philadelphia|philly|eagles|birds', PIT: 'pittsburgh|steelers', SEA: 'seattle|seahawks|hawks',
  SF: 'san francisco|49ers|niners', TB: 'tampa bay|tampa|buccaneers|bucs', TEN: 'tennessee|titans',
  WAS: 'washington|commanders|commies',
};

export const TEAM_NAMES = {
  ARI: 'Cardinals', ATL: 'Falcons', BAL: 'Ravens', BUF: 'Bills', CAR: 'Panthers', CHI: 'Bears', CIN: 'Bengals', CLE: 'Browns',
  DAL: 'Cowboys', DEN: 'Broncos', DET: 'Lions', GB: 'Packers', HOU: 'Texans', IND: 'Colts', JAX: 'Jaguars', KC: 'Chiefs',
  LA: 'Rams', LAC: 'Chargers', LV: 'Raiders', MIA: 'Dolphins', MIN: 'Vikings', NE: 'Patriots', NO: 'Saints', NYG: 'Giants',
  NYJ: 'Jets', PHI: 'Eagles', PIT: 'Steelers', SEA: 'Seahawks', SF: '49ers', TB: 'Buccaneers', TEN: 'Titans', WAS: 'Commanders',
};

// Add more here. Keys are what someone types; values are the name in the player table.
export const NICKNAMES = {
  arsb: 'Amon-Ra St. Brown', 'sun god': 'Amon-Ra St. Brown', saint: 'Amon-Ra St. Brown', sonic: 'Jahmyr Gibbs',
  knight: 'David Montgomery', monty: 'David Montgomery', dmo: 'David Montgomery', hutch: 'Aidan Hutchinson', jamo: 'Jameson Williams',
};

export const STOPWORDS = new Set(`a an and single summary summaries tries gone huddle outs out field position starting timeout timeouts drive drives box boxscore possession happened scoring scored biggest kneel spike tight best top defender defenders cornerbacks safeties leaders leader history ever greatest sunday sunday monday tuesday wednesday thursday friday saturday sundays mondays thursdays punt punts punter punting kick kicks kickoff kickoffs return returns returner returners comeback comebacks field position are around as at attempt attempts average avg away back bad ball be been before
behind best better between big bomb bombs bye caps career carried carries carry catch catches caught center cold college
compare compared completion completions conversion convert converted day deep defense degrees did do does doing dome down downs
draft drafted drive end epa ever every explosive field first for from game games gain gained get gets getting give go goal good
got grass guard had half has have he height her here him his hit home hometown how huddle indoor indoors inside interception
interceptions into is it its know lately last lead leader leading leads left less like line long longest look looks loss lot
many me middle minute month more most much my night no not number of off offense old on one open or our out outdoor outdoors
outside over pass passer passes passing per percent percentage pick picks play played player players playing plays point points
position primetime quarter quarterback rate rating receiver receiving reception receptions recently red right road roof round
run runner running runs rush rushed rushes rushing sack sacked sacks same say school score scoreless season seasons seem seems
shape short shotgun side since so stadium stats stuffed success successful tackle tackles tall target targeted targets tds team
tell than that the their them then there these they third this throw throwing throws thrown tied time times to today tonight
too total touch touchdown touchdowns touches trailing turf two under up us versus very vs was we week weigh weight were what
whats when where which while who whos why will win windy winning with without work yard yards year years yet you zone deal
hurt injured injury injuries questionable doubtful healthy salary salaries contract contracts paid highest make money earn cap
thanksgiving christmas holiday punter kicker punting punts kicking field goals extra snaps snap penalties penalty flags fumbles turnovers
takeaways returns return returner tackles sacks standings north south east west afc nfc next schedule win won lose lost beat score
final result results rank ranks ranked nfl league allow allows allowed fewest which lambeau stadium arrowhead playoffs fantasy
tackler tacklers sacker sackers wideout wideouts interceptor interceptors scorer scorers
guy guys man dude kid rook rookie vet veteran front balling handle matters show showed anyone someone somebody everyone nobody
roster turnover turnovers margin differential scoring possession conversion trips when allowing times twice double triple multiplied multiply pace projected projection share ratio rate scrimmage purpose dollar dollars million cost define stat grind score scores touches touch
winter summer autumn spring early late lately later latest stretch january february april june july august september october november december
months division divisional opponent opponents probability chances odds predict prediction forecast streak streaks blowout mascot explain
quarters halves overtime period periods weather warm warmer colder cool freezing snow snowy rain rainy wind elements primetime
opportunities opportunity explosive difference minus plus divided combined percentage percent per each every carries success conversion
round fourth second half given gave give record points score lions fumble fumbles rate per ahead losing still right now currently this season average today red third long short medium
least recorded straight consecutive fewer held hold victories victory wins losses row lights put allowing allowed prime`.split(/\s+/));
