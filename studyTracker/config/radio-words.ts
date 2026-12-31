/**
 * WORDS OF THE RADIO RECAP
 * ------------------------
 * What lib/radio-recap.ts knows about words, in English, French, Dutch and
 * Italian. Add your own: small letters, without accents.
 */

/** Everyday subjects: once is enough to be named in the logbook. "the exam": its name there. */
export const SUBJECTS: Record<string, string> = {
  "the exam": "exam exams examen examens blocus blok partiel tentamen tentamens esame esami",
  "a deadline": "deadline deadlines echeance scadenza",
  "a summary": "summary summaries resume resumes samenvatting samenvattingen riassunto riassunti synthese",
  "the results": "grade grades results resultats cotes punten resultaten voti",
  "a group project": "project projet progetto groepswerk",
  "coffee": "coffee cafe koffie caffe espresso",
  "tea": "tea thee",
  "pizza": "pizza pizzas",
  "fries": "fries frites frieten frietjes",
  "chocolate": "chocolate chocolat chocolade cioccolato",
  "lunch": "lunch pranzo middageten",
  "dinner": "dinner diner souper avondeten cena",
  "food": "food hungry snack snacks faim manger honger eten fame mangiare",
  "sleep": "sleep tired sleepy fatigue fatiguee dormir sommeil sieste nap moe slapen stanco stanca dormire",
  "the library": "library bibliotheque biblio bib bibliotheek biblioteca",
  "music": "music playlist spotify musique muziek musica",
  "football": "football foot voetbal calcio match",
  "sport": "sport gym running hiking rando fitness palestra",
  "the weather": "weather rain snow sunny pluie neige meteo regen sneeuw pioggia neve",
  "the train": "train trein treno",
  "a party": "party soiree fete feest feestje festa",
  "holidays": "holiday holidays vacances vakantie vacanze",
  "a film": "movie film netflix serie",
};

/** With a number behind it, this is always a subject: "exercise 4". */
export const NUMBERED: Record<string, string> = {
  exercise: "exercise exercises exercice exercices exo exos ex oefening oefeningen esercizio esercizi",
  chapter: "chapter chapters chapitre chapitres chap hoofdstuk capitolo",
  question: "question questions vraag domanda",
  page: "page pages pagina",
  slide: "slide slides dia",
  lecture: "lecture lectures les lezione",
  part: "part partie deel parte",
  problem: "problem problems probleme problema",
  TP: "tp",
  lab: "lab labo",
};

export const CHEERS = "luck courage succes bravo congrats congratulations felicitations proficiat gg allez forza auguri dai complimenti";
export const LAUGHS = /(^|[^\p{L}])(ha(ha)+h?|he(he)+|lol+|mdr+|ptdr+|xd+|lmao|hihi+)(?=$|[^\p{L}])|😂|🤣|😆|😄|😅/iu;

/** Say nothing about the subject. */
export const EMPTY = `
a about actually after again ago all almost already also always am an and any anybody anyone anything are around as ask at away
back bad be because been before being best better big bit both but by bye call came can cant come coming could cool
day did didnt do does doesnt doing done dont down each early else end enough even ever every everybody everyone everything
feel few find fine finish finished finally first for found from fun get gets getting give go goes going gone gonna good got great guys
had half happy hard has have havent having he hello help her here hey hi him his hour hours how i idea if ill im in into is isnt it its ive
job just keep kind know last late later leave left less let lets like little long look looking lot love
made make makes many maybe me mean meet mine minute minutes more morning most much must my myself
near need never new next nice night no nobody not nothing now of off oh ok okay old on once one only open or other our out over
people person please pretty put question quick quickly quiet quite ready really right run said same say says see seen send she should show since slow so some somebody someone something soon sorry start started starting still stop stopped stuff sure
take takes talk tell than thank thanks that thats the their them then there these they theyre thing things think this those though time times to today together tomorrow tonight too totally try trying two three
understand until up us use very wait want wanted was way we week well went were what whats when where which while who whos why will with without wont work working worked would wow write yeah year yep yes yesterday yet you your youre study studying studied
je tu il elle on nous vous ils elles le la les un une des du de d l et ou ouais mais donc or ni car que qui quoi dont ce cet cette ces ca cela c est suis es sommes etes sont etait etais ete etre ai as avons avez ont avoir avait j m t s n y en au aux dans par pour sur avec sans sous vers chez entre pas plus moins tres trop peu beaucoup bien bon bonne mal oui non si ne se sa son ses mon ma mes ton ta tes notre nos votre vos leur leurs moi toi lui eux
fais fait faire faut va vais vas aller peux peut pouvez veux veut voir vu dis dit dire sais sait savoir crois pense encore deja jamais toujours aussi alors apres avant quand comment pourquoi combien ici la-bas tout tous toute toutes rien quelque quelqu chose truc trucs genre juste vraiment peut-etre demain hier aujourd hui soir matin midi heure heures jour jours semaine merci salut coucou bonjour bonsoir stp svp dsl desole super cool ok quel quelle quels quelles qu puis fini finir commence commencer arrive arrives reste vite etudier etude etudie etudes
ik je jij u hij zij ze we wij jullie het een en of maar want dus dat die dit deze is ben bent zijn was waren heb hebt heeft hebben had mijn jouw zijn haar ons onze hun van voor met zonder op in uit aan bij naar om te tot over door onder tegen niet geen wel ja nee ook nog al altijd nooit nu dan toen als wanneer waar wie wat hoe waarom veel weinig meer minder heel zeer goed slecht kan kun kunnen moet moeten wil willen ga gaat gaan kom komt komen doe doet doen zie zien weet weten denk even hier daar iets niets iemand niemand alles morgen gisteren vandaag vanavond dank bedankt hallo hoi dag uur week leuk mooi klaar bezig studeren
io tu lui lei noi voi loro il lo gli una uno di da con su per tra fra e o ma se che chi cosa come dove quando perche quanto non si no piu meno molto poco bene male sono sei siamo siete era ho hai ha abbiamo avete hanno mio mia tuo tua suo sua nostro questo questa quello quella ci vi ne mi ti anche ancora gia sempre mai ora adesso poi qui li tutto tutti niente fare fatto faccio fai va vado vai andare vuoi voglio posso puoi devo devi sai grazie ciao buongiorno buonasera oggi domani ieri sera mattina ora ore giorno settimana studiare studio del della dei delle nel nella al alla allo dal dalla sul sulla
`;
