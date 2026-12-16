/**
 * Function words left out of "the word you repeated most", per locale. Kept to
 * articles, pronouns, prepositions, conjunctions, auxiliaries and fillers so
 * the remaining word says something about the month.
 */
const EN = `
a about above after again against all almost also am an and any are aren't around as at
be because been before being below between both but by can can't cannot could couldn't
did didn't do does doesn't doing don't down during each even ever every few for from
further get gets getting got had hadn't has hasn't have haven't having he he'd he'll he's
her here here's hers herself him himself his how how's i i'd i'll i'm i've if in into is
isn't it it's its itself just let's like made make many may me might more most much must
mustn't my myself never no nor not now of off on once one only or other ought our ours
ourselves out over own really same shan't she she'd she'll she's should shouldn't so some
still such than that that's the their theirs them themselves then there there's these they
they'd they'll they're they've thing things this those though through to too under until
up us very was wasn't way we we'd we'll we're we've well were weren't what what's when
when's where where's which while who who's whom why why's will with without won't would
wouldn't yet you you'd you'll you're you've your yours yourself yourselves
`;

const ES = `
a al algo algún alguna algunas alguno algunos ante antes aquel aquella aquellas aquello
aquellos aquí así aun aún bajo bien cada casi como cómo con contra cual cuál cuales
cuando cuándo cuanto de del desde donde dónde dos e el él ella ellas ello ellos en entre
era eran eres es esa esas ese eso esos esta está estaba estaban estado estamos están estar
estas este esto estos estoy fue fuera fueron fui ha había habían han has hasta hay haya
he hemos hice hizo hoy la las le les lo los más me mi mí mis mismo mucho muchos muy nada
ni no nos nosotros o os otra otras otro otros para pero poco por porque pues que qué
quien quién se sea ser será si sí siempre sin sino sobre solo sólo somos son soy su sus
también tan tanto te ten tener tengo tiene tienen ti toda todas todo todos tu tú tus un
una unas uno unos vez y ya yo
`;

const toSet = (list) => new Set(list.trim().split(/\s+/));

export const STOPWORDS = { en: toSet(EN), es: toSet(ES) };
