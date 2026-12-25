// NFL head coaches for 2026 and their reported pay. Teams don't publish coaching contracts, so every
// figure is a press estimate of the average per year, in millions. null = no trusted figure.
// Update after the coaching carousel: names, figures and AS_OF together.
// Figures: boydsbets.com/highest-paid-coaches-nfl (checked Dec 20, 2026); the top 15 agree with
// Sportico as published by Front Office Sports (Nov 2026). Names checked against nflverse games.csv.
export const AS_OF = 'December 2026';
const c = (team, name, apy, deal = null) => ({ team, name, apy, deal });

export const COACHES = [
  c('ARI', 'Mike LaFleur', null), c('ATL', 'Kevin Stefanski', 15, 'Five-year deal signed in 2026.'),
  c('BAL', 'Jesse Minter', 12, 'Five-year deal signed in 2026.'), c('BUF', 'Joe Brady', null, 'Five-year deal; pay not reported.'),
  c('CAR', 'Dave Canales', null), c('CHI', 'Ben Johnson', 13, 'Five-year deal signed in 2025.'),
  c('CIN', 'Zac Taylor', null), c('CLE', 'Todd Monken', null), c('DAL', 'Brian Schottenheimer', null),
  c('DEN', 'Sean Payton', 20, 'New five-year deal through 2030, signed June 2026.'),
  c('DET', 'Dan Campbell', 11, 'Extended in March 2024, through 2027. Some outlets still list about $4M, which was reported for his first deal in 2021.'),
  c('GB', 'Matt LaFleur', 15), c('HOU', 'DeMeco Ryans', null), c('IND', 'Shane Steichen', null),
  c('JAX', 'Liam Coen', 10), c('KC', 'Andy Reid', 20, 'Extension signed April 2025, through 2029.'),
  c('LV', 'Klint Kubiak', 12, 'Five-year deal signed in 2026.'), c('LAC', 'Jim Harbaugh', 16, 'Five-year deal signed in 2024.'),
  c('LA', 'Sean McVay', 19, 'New deal in 2026.'), c('MIA', 'Jeff Hafley', 11), c('MIN', 'Kevin O’Connell', 13),
  c('NE', 'Mike Vrabel', 14), c('NO', 'Kellen Moore', null),
  c('NYG', 'John Harbaugh', 20, 'Reported as five years, $100M, signed in 2026.'), c('NYJ', 'Aaron Glenn', 12),
  c('PHI', 'Nick Sirianni', 15), c('PIT', 'Mike McCarthy', null, 'Five-year deal through 2030; pay not reported.'),
  c('SF', 'Kyle Shanahan', 19, 'New deal in 2026.'), c('SEA', 'Mike Macdonald', 9), c('TB', 'Todd Bowles', null),
  c('TEN', 'Robert Saleh', null), c('WAS', 'Dan Quinn', 8.5),
];
