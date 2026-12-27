/* Myaku — works cited.
 *
 * Every study, review, and guideline the app leans on, kept in one list and
 * written out twice: as references.html inside the app, and as REFERENCES.md for
 * anyone reading the repository. Each entry says what it shapes in Myaku, so a
 * source that stops shaping anything is easy to spot and remove.
 *
 * Every link here was checked to open the source it names. A test makes sure any
 * research link added to a page also appears in this list.
 *
 *   node scripts/make-references.js
 */

const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");

const GROUPS = [
  { id: "body", title: "Body", page: "body.html", intro: "Sleep, heart rate, and what a wearable can and cannot tell you." },
  { id: "brain", title: "Brain", page: "brain.html", intro: "The three-minute reaction test and what can throw it off." },
  { id: "life", title: "Life", page: "life.html", intro: "Check-ins, the weekly reflection, and what the Life channel reads." },
  { id: "journal", title: "Journal Prompts", page: "journal.html", intro: "Where each kind of entry comes from." },
  { id: "start", title: "Your First Weeks", page: "welcome.html?edit=1", intro: "Setup, the early readings, and what each log says back before your own history is ready." },
  { id: "reading", title: "Reading Entries", page: "journal.html#counting-section", intro: "Reading journal entries on your own computer, and how much to trust it." },
  { id: "caffeine", title: "Caffeine", page: "caffeine.html", intro: "Timing, dose, and limits." },
  { id: "trends", title: "Trends And Schedule", page: "trends.html", intro: "Workload ratios and the weeks that collide." },
  { id: "steps", title: "Steps And Experiments", page: "plan.html", intro: "How one step is chosen, how it is worded, and how Myaku checks whether it helped." },
  { id: "later", title: "Reviewed For Later", page: null, intro: "Read while planning what comes next. Not yet part of any reading." },
];

/* authors: up to three names, then "and colleagues". venue ends without a period. */
const REFS = [
  /* ---------------- body ---------------- */
  {
    group: "body", authors: "Milewski, Skaggs, Bishop, and colleagues", year: 2014,
    title: "Chronic lack of sleep is associated with increased sports injuries in adolescent athletes",
    venue: "Journal of Pediatric Orthopaedics, 34(2), 129–133",
    url: "https://journals.lww.com/pedorthopaedics/fulltext/2014/03000/chronic_lack_of_sleep_is_associated_with_increased.1.aspx",
    shapes: "Athletes sleeping under eight hours were 1.7 times as likely to be injured, which is behind the sleep line on Body.",
  },
  {
    group: "body", authors: "American Academy of Sleep Medicine", year: 2016,
    title: "Teen sleep duration health advisory",
    venue: "Position statement, updated April 2016",
    url: "https://aasm.org/advocacy/position-statements/teen-sleep-duration-health-advisory/",
    shapes: "Eight to ten hours for ages 13 to 18, the sleep goal offered to high school athletes.",
  },
  {
    group: "body", authors: "Mah, Mah, Kezirian, and colleagues", year: 2011,
    title: "The effects of sleep extension on the athletic performance of collegiate basketball players",
    venue: "Sleep, 34(7), 943–950",
    url: "https://pubmed.ncbi.nlm.nih.gov/21731144/",
    shapes: "More sleep came with faster sprints and better shooting, which is why Body treats sleep as part of training.",
  },
  {
    group: "body", authors: "Phillips, Clerx, O'Brien, and colleagues", year: 2017,
    title: "Irregular sleep/wake patterns are associated with poorer academic performance and delayed circadian and sleep/wake timing",
    venue: "Scientific Reports, 7, 3216",
    url: "https://pubmed.ncbi.nlm.nih.gov/28607474/",
    shapes: "Irregular sleep went with lower grades even at the same total, which is behind the regularity reading on Body.",
  },
  {
    group: "body", authors: "Buchheit", year: 2014,
    title: "Monitoring training status with HR measures: do all roads lead to Rome?",
    venue: "Frontiers in Physiology, 5, 73",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC3936188/",
    shapes: "What heart rate variability and resting heart rate can and cannot say about training, behind both readings on Body.",
  },

  /* ---------------- brain ---------------- */
  {
    group: "brain", authors: "Basner, Mollicone, and Dinges", year: 2011,
    title: "Validity and sensitivity of a brief psychomotor vigilance test (PVT-B) to total and partial sleep deprivation",
    venue: "Acta Astronautica, 69(11–12), 949–959",
    url: "https://pubmed.ncbi.nlm.nih.gov/22025811/",
    shapes: "The three-minute reaction test Brain runs, including the 355 millisecond line for a lapse.",
  },
  {
    group: "brain", authors: "Antler, Yamazaki, Casale, and colleagues", year: 2022,
    title: "The 3-minute psychomotor vigilance test demonstrates inadequate convergent validity relative to the 10-minute psychomotor vigilance test across sleep loss and recovery",
    venue: "Frontiers in Neuroscience, 16, 815697",
    url: "https://www.frontiersin.org/journals/neuroscience/articles/10.3389/fnins.2022.815697/full",
    shapes: "The short test tracks the long one only loosely, which is why Brain compares weeks and gives speed the larger say.",
  },
  {
    group: "brain", authors: "Van Dongen, Maislin, Mullington, and colleagues", year: 2003,
    title: "The cumulative cost of additional wakefulness: dose-response effects on neurobehavioral functions and sleep physiology from chronic sleep restriction and total sleep deprivation",
    venue: "Sleep, 26(2), 117–126",
    url: "https://academic.oup.com/sleep/article-abstract/26/2/117/2709164",
    shapes: "Reaction time kept getting worse under short sleep while people stopped feeling it, which is why Brain measures rather than asks.",
  },
  {
    group: "brain", authors: "Kamimori, McLellan, Tate, and colleagues", year: 2015,
    title: "Caffeine improves reaction time, vigilance and logical reasoning during extended periods with restricted opportunities for sleep",
    venue: "Psychopharmacology, 232(12), 2031–2042",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC4432086/",
    shapes: "Caffeine can hide fatigue on the test, which is why a dose before a session is noted.",
  },
  {
    group: "brain", authors: "Basner, Hermosillo, Nasrini, and colleagues", year: 2018,
    title: "Repeated administration effects on psychomotor vigilance test performance",
    venue: "Sleep, 41(1)",
    url: "https://pubmed.ncbi.nlm.nih.gov/29126328/",
    shapes: "Speed and lapses did not steadily improve with repeated testing, so a change across weeks is not just getting used to the test.",
  },
  {
    group: "brain", authors: "Nicosia, Wang, Aschenbrenner, and colleagues", year: 2023,
    title: "To BYOD or not: are device latencies important for bring-your-own-device (BYOD) smartphone cognitive testing?",
    venue: "Behavior Research Methods, 55(6), 2800–2812",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC9918597/",
    shapes: "Phones differ by up to about 100 milliseconds in touch and display delay, which is why Brain records the device.",
  },

  /* ---------------- life ---------------- */
  {
    group: "life", authors: "Saw, Main, and Gastin", year: 2016,
    title: "Monitoring the athlete training response: subjective self-reported measures trump commonly used objective measures: a systematic review",
    venue: "British Journal of Sports Medicine, 50(5), 281–291",
    url: "https://pubmed.ncbi.nlm.nih.gov/26423706/",
    shapes: "Self-report responded to training more sensitively than objective markers, which is why Life counts as much as Body and Brain.",
  },
  {
    group: "life", authors: "Karasek", year: 1979,
    title: "Job demands, job decision latitude, and mental strain: implications for job redesign",
    venue: "Administrative Science Quarterly, 24(2), 285–308",
    url: "https://doi.org/10.2307/2392498",
    shapes: "The original demand and control model behind the strain corner.",
  },
  {
    group: "life", authors: "Kain and Jex", year: 2010,
    title: "Karasek's (1979) job demands-control model: a summary of current issues and recommendations for future research",
    venue: "Research in Occupational Stress and Well-being, 8, 237–268",
    url: "https://www.researchgate.net/publication/242179592_Karasek's_1979_job_demands-control_model_A_summary_of_current_issues_and_recommendations_for_future_research",
    shapes: "What has held up about that model since, cited on Life.",
  },
  {
    group: "life", authors: "Raedeke and Smith", year: 2001,
    title: "Development and preliminary validation of an athlete burnout measure",
    venue: "Journal of Sport and Exercise Psychology, 23(4), 281–306",
    url: "https://journals.humankinetics.com/view/journals/jsep/23/4/article-p281.xml",
    shapes: "The three burnout signs asked in the weekly reflection.",
  },
  {
    group: "life", authors: "Dišlere, Mārtinsone, Koļesņikova, and colleagues", year: 2025,
    title: "A scoping review of longitudinal studies of athlete burnout",
    venue: "Frontiers in Psychology, 16, 1502174",
    url: "https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2025.1502174/full",
    shapes: "How burnout develops over a season, cited on Life.",
  },
  {
    group: "life", authors: "Li, Wang, Pyun, and Kee", year: 2013,
    title: "Burnout and its relations with basic psychological needs and motivation among athletes: a systematic review and meta-analysis",
    venue: "Psychology of Sport and Exercise, 14(5), 692–700",
    url: "https://doi.org/10.1016/j.psychsport.2013.04.009",
    shapes: "Unmet needs for control, competence, and connection go with burnout, which is why feeling connected now counts.",
  },
  {
    group: "life", authors: "Monteiro, Cid, Teixeira, and colleagues", year: 2020,
    title: "Understanding needs satisfaction and frustration in young athletes: factor structure and invariance analysis",
    venue: "International Journal of Environmental Research and Public Health, 17(11), 4046",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC7312040/",
    shapes: "Needs being met and needs being frustrated behave as separate things in athletes, not two ends of one scale.",
  },
  {
    group: "life", authors: "Russell", year: 1980,
    title: "A circumplex model of affect",
    venue: "Journal of Personality and Social Psychology, 39(6), 1161–1178",
    url: "https://doi.org/10.1037/h0077714",
    shapes: "The two directions of the mood square, unpleasant to pleasant and calm to wired.",
  },
  {
    group: "life", authors: "Russell, Weiss, and Mendelsohn", year: 1989,
    title: "Affect grid: a single-item scale of pleasure and arousal",
    venue: "Journal of Personality and Social Psychology, 57(3), 493–502",
    url: "https://doi.org/10.1037/0022-3514.57.3.493",
    shapes: "Mood answered as one point on a grid, as the check-in and journal ask it.",
  },
  {
    group: "life", authors: "Saris, Revilla, Krosnick, and Shaeffer", year: 2010,
    title: "Comparing questions with agree/disagree response options to questions with item-specific response options",
    venue: "Survey Research Methods, 4(1), 61–79",
    url: "https://doi.org/10.18148/srm/2010.v4i1.2682",
    shapes: "Answers written for the specific question gave better data, which is why every reflection square has its own words.",
  },
  {
    group: "life", authors: "Mao", year: 2025,
    title: "Advancements in research on psychological and emotional aspects of student-athletes",
    venue: "Frontiers in Psychology, 16, 1645177",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC12540375/",
    shapes: "Training load, academics, and coach or team relations were the stressors studies reported most, which is why the reader tags coach and team apart from training.",
  },

  /* ---------------- journal prompts ---------------- */
  {
    group: "journal", authors: "Frattaroli", year: 2006,
    title: "Experimental disclosure and its moderators: a meta-analysis",
    venue: "Psychological Bulletin, 132(6), 823–865",
    url: "https://pubmed.ncbi.nlm.nih.gov/17073523/",
    shapes: "Get It Out. Expressive writing helps on average across 146 trials, but the effect is small.",
  },
  {
    group: "journal", authors: "Kross and Ayduk", year: 2008,
    title: "Facilitating adaptive emotional analysis: distinguishing distanced-analysis of depressive experiences from immersed-analysis and distraction",
    venue: "Personality and Social Psychology Bulletin, 34(7), 924–938",
    url: "https://doi.org/10.1177/0146167208315938",
    shapes: "Step Outside It. Reflecting from a distance lowered distress compared with reliving it from inside.",
  },
  {
    group: "journal", authors: "Park, Ayduk, and Kross", year: 2016,
    title: "Stepping back to move forward: expressive writing promotes self-distancing",
    venue: "Emotion, 16(3), 349–364",
    url: "https://pubmed.ncbi.nlm.nih.gov/26461252/",
    shapes: "Step Outside It. Writing itself can create that distance.",
  },
  {
    group: "journal", authors: "Seligman, Steen, Park, and Peterson", year: 2005,
    title: "Positive psychology progress: empirical validation of interventions",
    venue: "American Psychologist, 60(5), 410–421",
    url: "https://pubmed.ncbi.nlm.nih.gov/16045394/",
    shapes: "Three Good Things. A week of it raised wellbeing six months later.",
  },
  {
    group: "journal", authors: "Emmons and McCullough", year: 2003,
    title: "Counting blessings versus burdens: an experimental investigation of gratitude and subjective well-being in daily life",
    venue: "Journal of Personality and Social Psychology, 84(2), 377–389",
    url: "https://pubmed.ncbi.nlm.nih.gov/12585811/",
    shapes: "Three Good Things. The weekly gratitude version that improved wellbeing.",
  },
  {
    group: "journal", authors: "Lyubomirsky, Sheldon, and Schkade", year: 2005,
    title: "Pursuing happiness: the architecture of sustainable change",
    venue: "Review of General Psychology, 9(2), 111–131",
    url: "https://doi.org/10.1037/1089-2680.9.2.111",
    shapes: "Three Good Things. Once a week worked better than three times a week, which is why it is suggested weekly.",
  },
  {
    group: "journal", authors: "Scullin, Krueger, Ballard, and colleagues", year: 2018,
    title: "The effects of bedtime writing on difficulty falling asleep: a polysomnographic study comparing to-do lists and completed activity lists",
    venue: "Journal of Experimental Psychology: General, 147(1), 139–146",
    url: "https://pubmed.ncbi.nlm.nih.gov/29058942/",
    shapes: "Tomorrow's List. A specific to-do list before bed came with falling asleep about nine minutes faster.",
  },
  {
    group: "journal", authors: "Treynor, Gonzalez, and Nolen-Hoeksema", year: 2003,
    title: "Rumination reconsidered: a psychometric analysis",
    venue: "Cognitive Therapy and Research, 27(3), 247–259",
    url: "https://doi.org/10.1023/A:1023910315561",
    shapes: "Brooding and reflecting are different, which is why no prompt asks why you feel this way and the journal watches for hard entries that circle.",
  },

  /* ---------------- the first weeks ---------------- */
  {
    group: "start", authors: "Bender, Lawson, Werthner, and Samuels", year: 2018,
    title: "The clinical validation of the Athlete Sleep Screening Questionnaire: an instrument to identify athletes that need further sleep assessment",
    venue: "Sports Medicine - Open, 4, 23",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC5986689/",
    shapes: "The five sleep questions in setup and the difficulty bands they return, used under the article's open license.",
  },
  {
    group: "start", authors: "Wittmann, Dinich, Merrow, and Roenneberg", year: 2006,
    title: "Social jetlag: misalignment of biological and social time",
    venue: "Chronobiology International, 23(1–2), 497–509",
    url: "https://doi.org/10.1080/07420520500545979",
    shapes: "The sleep shift between busy and free days that setup reports on day one.",
  },
  {
    group: "start", authors: "Haraszti, Ella, Gyöngyösi, and colleagues", year: 2014,
    title: "Social jetlag negatively correlates with academic performance in undergraduates",
    venue: "Chronobiology International, 31(5), 603–612",
    url: "https://doi.org/10.3109/07420528.2013.879164",
    shapes: "Why that shift is worth showing to a student athlete.",
  },
  {
    group: "start", authors: "Dragčević, Pandžić Jakšić, and Jakšić", year: 2024,
    title: "Athlete biological passport: longitudinal biomarkers and statistics in the fight against doping",
    venue: "Archives of Industrial Hygiene and Toxicology, 75(1), 24–31",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC10978099/",
    shapes: "Starting from a reference and handing over to the athlete's own data as it builds, which is how early readings are weighted.",
  },
  {
    group: "start", authors: "Quer, Gouda, Galarnyk, and colleagues", year: 2020,
    title: "Inter- and intraindividual variability in daily resting heart rate and its associations with age, sex, sleep, BMI, and time of year",
    venue: "PLOS ONE, 15(2), e0227709",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC7001906/",
    shapes: "Resting heart rate differs so much between people that early Body readings use the athlete's own first nights, not a population range.",
  },
  {
    group: "start", authors: "Yfantidou, Karagianni, Efstathiou, and colleagues", year: 2022,
    title: "LifeSnaps, a 4-month multi-modal dataset capturing unobtrusive snapshots of our lives in the wild",
    venue: "Scientific Data, 9, 663",
    url: "https://doi.org/10.1038/s41597-022-01764-x",
    shapes: "How far a weekly average of resting heart rate, heart rate variability, and sleep usually moves, which Body borrows from its second week, and the people the engine was replayed over to check it.",
  },
  {
    group: "start", authors: "Croux and Rousseeuw", year: 1992,
    title: "Time-efficient algorithms for two highly robust estimators of scale",
    venue: "Computational Statistics, 1, 411–428",
    url: "https://doi.org/10.1007/978-3-662-26811-7_58",
    shapes: "The correction that stops a spread measured from only a few weeks from reading too small.",
  },
  {
    group: "start", authors: "Nunes and Drèze", year: 2006,
    title: "The endowed progress effect: how artificial advancement increases effort",
    venue: "Journal of Consumer Research, 32(4), 504–512",
    url: "https://doi.org/10.1086/500480",
    shapes: "Why setup counts as the first rungs of the three-week ladder.",
  },
  {
    group: "start", authors: "Gollwitzer and Sheeran", year: 2006,
    title: "Implementation intentions and goal achievement: a meta-analysis of effects and processes",
    venue: "Advances in Experimental Social Psychology, 38, 69–119",
    url: "https://doi.org/10.1016/s0065-2601(06)38002-1",
    shapes: "Why setup asks for a check-in moment you already have, and the reminder names it.",
  },

  /* ---------------- reading entries ---------------- */
  {
    group: "reading", authors: "Ringwald, Taxali, Angstadt, and colleagues", year: 2026,
    title: "Scalable, context-sensitive psychiatric assessment with large language models and brief diaries",
    venue: "Psychological Medicine, 56, e231",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC13439252/",
    shapes: "Model readings of daily diaries agreed with self-reports at about .42 across people but .28 day to day, which is why your writing counts for half.",
  },
  {
    group: "reading", authors: "Soyebo, Donawa, Aguilar Barrios, and colleagues", year: 2026,
    title: "On-device language models for privacy-preserving stress prediction: a multimodal evaluation on mobile health",
    venue: "arXiv preprint 2609.11961",
    url: "https://arxiv.org/abs/2609.11961",
    shapes: "Small models running on the device itself are fast enough to read entries without sending them anywhere.",
  },
  {
    group: "reading", authors: "Eisele, Vachon, Lafit, and colleagues", year: 2022,
    title: "The effects of sampling frequency and questionnaire length on perceived burden, compliance, and careless responding in experience sampling data in a student population",
    venue: "Assessment, 29(2), 136–151",
    url: "https://pubmed.ncbi.nlm.nih.gov/32909448/",
    shapes: "Longer questionnaires, not more frequent ones, raised burden, which is why the journal counts a day instead of adding questions to it.",
  },
  {
    group: "reading", authors: "Wrzus and Neubauer", year: 2023,
    title: "Ecological momentary assessment: a meta-analysis on designs, samples, and compliance across research fields",
    venue: "Assessment, 30(3), 825–846",
    url: "https://doi.org/10.1177/10731911211067538",
    shapes: "Across 477 studies, how often people were asked did not predict whether they kept answering.",
  },

  /* ---------------- caffeine ---------------- */
  {
    group: "caffeine", authors: "Gardiner, Weakley, Burke, and colleagues", year: 2023,
    title: "The effect of caffeine on subsequent sleep: a systematic review and meta-analysis",
    venue: "Sleep Medicine Reviews, 69, 101764",
    url: "https://pubmed.ncbi.nlm.nih.gov/36870101/",
    shapes: "How much sleep caffeine costs and how timing changes it, behind the bedtime zones on Caffeine.",
  },
  {
    group: "caffeine", authors: "Gardiner, Weakley, Burke, and colleagues", year: 2025,
    title: "Dose and timing effects of caffeine on subsequent sleep: a randomized clinical crossover trial",
    venue: "Sleep, 48(4), zsae230",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC11985402/",
    shapes: "400 mg twelve hours before bed still cut deep sleep, while 100 mg four hours before made no measurable difference.",
  },
  {
    group: "caffeine", authors: "Drake, Roehrs, Shambroom, and colleagues", year: 2013,
    title: "Caffeine effects on sleep taken 0, 3, or 6 hours before going to bed",
    venue: "Journal of Clinical Sleep Medicine, 9(11), 1195–1200",
    url: "https://pubmed.ncbi.nlm.nih.gov/24235903/",
    shapes: "400 mg six hours before bed cost more than an hour of sleep that people did not notice.",
  },
  {
    group: "caffeine", authors: "Institute of Medicine", year: 2001,
    title: "Caffeine for the sustainment of mental task performance: formulations for military operations",
    venue: "National Academies Press",
    url: "https://www.nap.edu/catalog/10219",
    shapes: "Its pharmacology chapter puts caffeine's half-life near five hours, varying widely between people.",
  },
  {
    group: "caffeine", authors: "U.S. Food and Drug Administration", year: 2024,
    title: "Spilling the beans: how much caffeine is too much?",
    venue: "Consumer update",
    url: "https://www.fda.gov/consumers/consumer-updates/spilling-beans-how-much-caffeine-too-much",
    shapes: "400 mg a day as the amount not generally linked with harm in healthy adults.",
  },
  {
    group: "caffeine", authors: "American Academy of Pediatrics", year: 2011,
    title: "Sports drinks and energy drinks for children and adolescents: are they appropriate?",
    venue: "Pediatrics, 127(6), 1182–1189",
    url: "https://pubmed.ncbi.nlm.nih.gov/21624882/",
    shapes: "Energy drinks have no place in young people's diets. The 100 mg a day ceiling for ages 12 to 18 is the figure widely attributed to the Academy's guidance.",
  },

  /* ---------------- trends and schedule ---------------- */
  {
    group: "trends", authors: "Gabbett", year: 2016,
    title: "The training-injury prevention paradox: should athletes be training smarter and harder?",
    venue: "British Journal of Sports Medicine, 50(5), 273–280",
    url: "https://pubmed.ncbi.nlm.nih.gov/26758673/",
    shapes: "Where the 0.8 to 1.3 workload range on Trends comes from.",
  },
  {
    group: "trends", authors: "Impellizzeri, Tenan, Kempton, and colleagues", year: 2020,
    title: "Acute:chronic workload ratio: conceptual issues and fundamental pitfalls",
    venue: "International Journal of Sports Physiology and Performance, 15(6), 907–913",
    url: "https://journals.humankinetics.com/view/journals/ijspp/15/6/article-p907.xml",
    shapes: "Why Trends shows that range with a warning rather than as a rule.",
  },
  {
    group: "trends", authors: "Heller, Herzog, Brager, and colleagues", year: 2024,
    title: "The negative effects of travel on student athletes through sleep and circadian disruption",
    venue: "Journal of Biological Rhythms, 39(1), 5–19",
    url: "https://pubmed.ncbi.nlm.nih.gov/37978840/",
    shapes: "Why travel weighs heavily when the schedule looks for weeks that collide.",
  },
  {
    group: "trends", authors: "Mann, Bryant, Johnstone, and colleagues", year: 2016,
    title: "Effect of physical and academic stress on illness and injury in Division 1 college football players",
    venue: "Journal of Strength and Conditioning Research, 30(1), 20–25",
    url: "https://pubmed.ncbi.nlm.nih.gov/26049791/",
    shapes: "Illness and injury peaked in exam weeks, which is why exams weigh heavily in the same check.",
  },

  /* ---------------- steps and experiments ---------------- */
  {
    group: "steps", authors: "Nahum-Shani, Smith, Spring, and colleagues", year: 2018,
    title: "Just-in-time adaptive interventions (JITAIs) in mobile health: key components and design principles for ongoing health behavior support",
    venue: "Annals of Behavioral Medicine, 52(6), 446–462",
    url: "https://pubmed.ncbi.nlm.nih.gov/27663578/",
    shapes: "The structure of the coach: when to decide, what to look at, what to offer, and how to tell whether it helped.",
  },
  {
    group: "steps", authors: "Kluger and DeNisi", year: 1996,
    title: "The effects of feedback interventions on performance: a historical review, a meta-analysis, and a preliminary feedback intervention theory",
    venue: "Psychological Bulletin, 119(2), 254–284",
    url: "https://doi.org/10.1037/0033-2909.119.2.254",
    shapes: "More than a third of feedback made performance worse, which is why a step is about the week and never about you.",
  },
  {
    group: "steps", authors: "Gavriloff, Sheaves, Juss, and colleagues", year: 2018,
    title: "Sham sleep feedback delivered via actigraphy biases daytime symptom reports in people with insomnia: implications for insomnia disorder and wearable devices",
    venue: "Journal of Sleep Research, 27(6), e12726",
    url: "https://pubmed.ncbi.nlm.nih.gov/29989248/",
    shapes: "People told they had slept poorly felt worse all day on an invented score, so no night is ever called a bad one.",
  },
  {
    group: "steps", authors: "Klasnja, Smith, Seewald, and colleagues", year: 2019,
    title: "Efficacy of contextually tailored suggestions for physical activity: a micro-randomized optimization trial of HeartSteps",
    venue: "Annals of Behavioral Medicine, 53(6), 573–582",
    url: "https://pubmed.ncbi.nlm.nih.gov/30192907/",
    shapes: "The trial design behind Research Mode, and the fading effect behind the weekly limit on steps.",
  },
  {
    group: "steps", authors: "Liao, Greenewald, Klasnja, and Murphy", year: 2020,
    title: "Personalized HeartSteps: a reinforcement learning algorithm for optimizing physical activity",
    venue: "Proceedings of the ACM on Interactive, Mobile, Wearable and Ubiquitous Technologies, 4(1), 18",
    url: "https://pubmed.ncbi.nlm.nih.gov/34527853/",
    shapes: "Learning which suggestion suits one person as their own results come in.",
  },
  {
    group: "steps", authors: "Mishra, Künzler, Kramer, and colleagues", year: 2021,
    title: "Detecting receptivity for mHealth interventions in the natural environment",
    venue: "Proceedings of the ACM on Interactive, Mobile, Wearable and Ubiquitous Technologies, 5(2), 74",
    url: "https://pubmed.ncbi.nlm.nih.gov/34926979/",
    shapes: "Well-timed messages were up to 40 percent better received than randomly timed ones, so reminders move to the hour you usually answer.",
  },
  {
    group: "steps", authors: "Daza", year: 2018,
    title: "Causal analysis of self-tracked time series data using a counterfactual framework for n-of-1 trials",
    venue: "Methods of Information in Medicine, 57(1), e10–e21",
    url: "https://pubmed.ncbi.nlm.nih.gov/29621835/",
    shapes: "How one person's own days can be compared fairly, which is what an experiment here does.",
  },
  {
    group: "steps", authors: "Wang, Wang, and Gai", year: 2021,
    title: "A meta-analysis of the effects of mental contrasting with implementation intentions on goal attainment",
    venue: "Frontiers in Psychology, 12, 565202",
    url: "https://pubmed.ncbi.nlm.nih.gov/34054628/",
    shapes: "If-then plans have a small to medium effect on reaching a goal, which is behind the planning step.",
  },
  {
    group: "steps", authors: "Aspinwall and Taylor", year: 1997,
    title: "A stitch in time: self-regulation and proactive coping",
    venue: "Psychological Bulletin, 121(3), 417–436",
    url: "https://pubmed.ncbi.nlm.nih.gov/9136643/",
    shapes: "Acting before a stressful stretch arrives, which is why the calendar can prompt a step.",
  },
  {
    group: "steps", authors: "Hartner-Tiefenthaler and Schoellbauer", year: 2023,
    title: "App-based self-trainings targeting strain recovery and their effect on concentration",
    venue: "Scientific Reports, 13, 19860",
    url: "https://www.nature.com/articles/s41598-023-45906-6",
    shapes: "Four weeks of recovery exercises in an app came with better concentration and less strain, behind the hour fully off.",
  },
  {
    group: "steps", authors: "Mosewich, Crocker, Kowalski, and DeLongis", year: 2013,
    title: "Applying self-compassion in sport: an intervention with women athletes",
    venue: "Journal of Sport and Exercise Psychology, 35(5), 514–524",
    url: "https://doi.org/10.1123/jsep.35.5.514",
    shapes: "A week of self-compassion writing eased self-criticism for at least a month, behind the prompt called To A Teammate.",
  },
  {
    group: "steps", authors: "Jamieson, Mendes, Blackstock, and Schmader", year: 2010,
    title: "Turning the knots in your stomach into bows: reappraising arousal improves performance on the GRE",
    venue: "Journal of Experimental Social Psychology, 46(1), 208–212",
    url: "https://pubmed.ncbi.nlm.nih.gov/20161454/",
    shapes: "Students told that nerves help scored higher on the maths section, behind the step before an exam or a game.",
  },
  {
    group: "steps", authors: "Arnal, Sauvet, Leger, and colleagues", year: 2015,
    title: "Benefits of sleep extension on sustained attention and sleep pressure before and during total sleep deprivation and recovery",
    venue: "Sleep, 38(12), 1935–1943",
    url: "https://pubmed.ncbi.nlm.nih.gov/26194565/",
    shapes: "Six longer nights softened the drop in reaction time from a night without sleep, in fourteen men.",
  },
  {
    group: "steps", authors: "Ritland, Simonelli, Gentili, and colleagues", year: 2019,
    title: "Effects of sleep extension on cognitive/motor performance and motivation in military tactical athletes",
    venue: "Sleep Medicine, 58, 48–55",
    url: "https://pubmed.ncbi.nlm.nih.gov/31096123/",
    shapes: "Four longer nights improved reaction time, jumping, and motivation in officer cadets of college age.",
  },
  {
    group: "steps", authors: "Lastella, Halson, Vitale, and colleagues", year: 2021,
    title: "To nap or not to nap? A systematic review evaluating napping behavior in athletes and the impact on various measures of athletic performance",
    venue: "Nature and Science of Sleep, 13, 841–862",
    url: "https://doi.org/10.2147/NSS.S315556",
    shapes: "The length and hour of the short nap step.",
  },
  {
    group: "steps", authors: "Meeusen, Duclos, Foster, and colleagues", year: 2013,
    title: "Prevention, diagnosis, and treatment of the overtraining syndrome: joint consensus statement of the European College of Sport Science and the American College of Sports Medicine",
    venue: "Medicine and Science in Sports and Exercise, 45(1), 186–205",
    url: "https://pubmed.ncbi.nlm.nih.gov/23247672/",
    shapes: "No single marker identifies overtraining, so strain that holds is sent to a person who can look properly.",
  },
  {
    group: "steps", authors: "Gulliver, Griffiths, and Christensen", year: 2012,
    title: "Barriers and facilitators to mental health help-seeking for young elite athletes: a qualitative study",
    venue: "BMC Psychiatry, 12, 157",
    url: "https://pubmed.ncbi.nlm.nih.gov/23009161/",
    shapes: "Stigma was the largest barrier, and encouragement from people athletes already knew helped, so a trusted person comes first.",
  },

  /* ---------------- reviewed for later ---------------- */
  {
    group: "later", authors: "Kölling, Schaffran, Bibbey, and colleagues", year: 2020,
    title: "Validation of the Acute Recovery and Stress Scale (ARSS) and the Short Recovery and Stress Scale (SRSS) in three English-speaking regions",
    venue: "Journal of Sports Sciences, 38(2), 130–139",
    url: "https://doi.org/10.1080/02640414.2019.1684790",
    shapes: "An eight-item daily recovery and stress scale the check-in could align with.",
  },
  {
    group: "later", authors: "Gouttebarge, Bindra, Blauwet, and colleagues", year: 2021,
    title: "International Olympic Committee (IOC) Sport Mental Health Assessment Tool 1 (SMHAT-1) and Sport Mental Health Recognition Tool 1 (SMHRT-1): towards better support of athletes' mental health",
    venue: "British Journal of Sports Medicine, 55(1), 30–37",
    url: "https://pubmed.ncbi.nlm.nih.gov/32948518/",
    shapes: "A screening tool meant to be run with a clinician, which is why Myaku points to it rather than building it in.",
  },
  {
    group: "later", authors: "Rice, Olive, Gouttebarge, and colleagues", year: 2020,
    title: "Mental health screening: severity and cut-off point sensitivity of the Athlete Psychological Strain Questionnaire in male and female elite athletes",
    venue: "BMJ Open Sport and Exercise Medicine, 6(1), e000712",
    url: "https://pubmed.ncbi.nlm.nih.gov/32231792/",
    shapes: "The cut-off scores used by that screen.",
  },
  {
    group: "later", authors: "Dragoiu, Furtunescu, Caramoci, and colleagues", year: 2026,
    title: "International validity of the Athlete Psychological Strain Questionnaire (APSQ): a scoping review",
    venue: "Diagnostics, 16",
    url: "https://pubmed.ncbi.nlm.nih.gov/41681805/",
    shapes: "How well that screen holds up across countries.",
  },
  {
    group: "later", authors: "van de Leemput, Wichers, Cramer, and colleagues", year: 2014,
    title: "Critical slowing down as early warning for the onset and termination of depression",
    venue: "Proceedings of the National Academy of Sciences, 111(1), 87–92",
    url: "https://doi.org/10.1073/pnas.1312114110",
    shapes: "The idea that mood gets slower to bounce back before it shifts, which daily check-ins could one day look for.",
  },
  {
    group: "later", authors: "Smit, Helmich, Bringmann, and colleagues", year: 2025,
    title: "Critical slowing down in momentary affect as early warning signal of impending transitions in depression",
    venue: "Clinical Psychological Science, 13(4), 760–773",
    url: "https://doi.org/10.1177/21677026241305136",
    shapes: "Those signals came before a relapse in only a third of people, which is why Myaku does not use them to warn anyone.",
  },
  {
    group: "later", authors: "Wilczyńska, Qi, Jaenes, and colleagues", year: 2022,
    title: "Burnout and mental interventions among youth athletes: a systematic review and meta-analysis of the studies",
    venue: "International Journal of Environmental Research and Public Health, 19(17), 10662",
    url: "https://doi.org/10.3390/ijerph191710662",
    shapes: "Cognitive behavioural and mindfulness programmes reduced most parts of burnout, though across only five studies.",
  },
  {
    group: "later", authors: "Cosh, McNeil, Jeffreys, and colleagues", year: 2024,
    title: "Athlete mental health help-seeking: a systematic review and meta-analysis of rates, barriers and facilitators",
    venue: "Psychology of Sport and Exercise, 71, 102586",
    url: "https://doi.org/10.1016/j.psychsport.2023.102586",
    shapes: "What makes athletes more or less likely to ask for help.",
  },
];

/* ---------------- writing it out ---------------- */

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const end = (s) => (/[.?!]$/.test(s) ? s : s + ".");
const host = (url) => new URL(url).hostname.replace(/^www\./, "");

function html() {
  const sections = GROUPS.map((g) => {
    const refs = REFS.filter((r) => r.group === g.id);
    if (!refs.length) return "";
    const items = refs.map((r) => `          <a class="row ref-row" href="${esc(r.url)}" target="_blank" rel="noopener">
            <span class="row-main">
              <span class="row-title">${esc(end(r.title))}</span>
              <span class="row-sub">${esc(r.authors)} (${r.year}). <em>${esc(r.venue)}</em>.</span>
              <span class="ref-shapes">${esc(r.shapes)}</span>
            </span>
            <span class="ref-host" aria-hidden="true">${esc(host(r.url))}</span>
          </a>`).join("\n");
    return `
    <section class="section" id="refs-${g.id}">
      <div class="section-header">${esc(g.title)}</div>
      <p class="footnote secondary ref-intro">${esc(g.intro)}${g.page ? ` <a class="inline-link" href="${esc(g.page)}">Open ${esc(g.title.split(" ")[0])}</a>` : ""}</p>
      <div class="group">
${items}
      </div>
    </section>`;
  }).join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>Myaku — Works Cited</title>
  <meta name="theme-color" content="#0f1113" />
  <link rel="manifest" href="manifest.webmanifest" />
  <link rel="icon" type="image/png" href="icons/favicon-32.png" />
  <link rel="apple-touch-icon" href="icons/apple-touch-icon.png" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
  <meta name="apple-mobile-web-app-title" content="Myaku" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <script src="js/theme.js"></script>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700&family=Newsreader:ital,opsz,wght@0,6..72,400..600;1,6..72,400..500&display=swap" />
  <link rel="stylesheet" href="css/app.css" />
</head>
<!-- Generated by scripts/make-references.js. Edit the list there, not this file. -->
<body>
  <div class="screen">
    <header class="nav-large">
      <div class="eyebrow">Method</div>
      <h1 class="large-title">Works Cited</h1>
      <p class="nav-sub">Every study, review, and guideline behind Myaku, grouped by the part of the app it shapes.</p>
    </header>

    <section class="section">
      <div class="card">
        <div class="tiles">
          <div class="tile"><div class="tile-key">Sources</div><div class="tile-val">${REFS.length}</div><div class="tile-sub">Each Opens The Original</div></div>
          <div class="tile"><div class="tile-key">Newest</div><div class="tile-val">${Math.max(...REFS.map((r) => r.year))}</div><div class="tile-sub">Oldest ${Math.min(...REFS.map((r) => r.year))}</div></div>
        </div>
        <p class="footnote secondary" style="margin-top:14px;">Under each source is what it shapes in the app. Several are weaker than they sound, and the page that uses them says so where it matters.</p>
      </div>
    </section>
${sections}

    <section class="section">
      <div class="group">
        <a class="row" href="method.html">
          <span class="row-main">
            <span class="row-title">How Myaku Works</span>
            <span class="row-sub">The method behind the readings, in plain language.</span>
          </span>
          <span class="chevron" aria-hidden="true"></span>
        </a>
      </div>
    </section>

    <div style="height:24px;"></div>
  </div>

  <script src="js/motion.js"></script>
  <script src="js/explain.js"></script>
  <script src="js/core.js"></script>
  <script src="js/references.js"></script>
</body>
</html>
`;
}

function markdown() {
  const lines = [
    "# Works Cited",
    "",
    "Every study, review, and guideline behind Myaku, grouped by the part of the app it shapes. The same list is in the app at `references.html`.",
    "",
    "_Generated by `scripts/make-references.js`. Edit the list there, not this file._",
    "",
  ];
  for (const g of GROUPS) {
    const refs = REFS.filter((r) => r.group === g.id);
    if (!refs.length) continue;
    lines.push(`## ${g.title}`, "", g.intro, "");
    for (const r of refs) {
      lines.push(`- ${r.authors} (${r.year}). [${end(r.title)}](${r.url}) *${r.venue}*.  `, `  ${r.shapes}`, "");
    }
  }
  return lines.join("\n");
}

if (require.main === module) {
  fs.writeFileSync(path.join(ROOT, "references.html"), html());
  fs.writeFileSync(path.join(ROOT, "REFERENCES.md"), markdown());
  console.log(`Wrote ${REFS.length} sources to references.html and REFERENCES.md.`);
}

module.exports = { REFS, GROUPS };
