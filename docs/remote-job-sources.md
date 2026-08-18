# Candidate Remote Job Board Sources

User-supplied list (2026-08-18) of 100% remote-hiring job boards/platforms to
evaluate as scraping/aggregation sources for the Discovery dashboard.
Not yet vetted for scrapeability (public API vs. HTML scrape vs. login-gated) —
that triage happens during Phase 1 design.

| # | Name | Domain |
|---|------|--------|
| 1 | Toptal | toptal.com |
| 2 | SkipTheDrive | skipthedrive.com |
| 3 | NoDesk | nodesk.co |
| 4 | RemoteHabits | remotehabits.com |
| 5 | Remotive | remotive.com |
| 6 | Remote4Me | remote4me.com |
| 7 | Pangian | pangian.com |
| 8 | Remotees | remotees.com |
| 9 | JustRemote | justremote.co |
| 10 | RemoteCrew | remotecrew.io |
| 11 | Europe Remotely | europeremotely.com |
| 12 | FlexJobs | flexjobs.com |
| 13 | Remote.co | remote.co |
| 14 | We Work Remotely | weworkremotely.com |
| 15 | Remote OK | remoteok.com |
| 16 | Wellfound | wellfound.com |
| 17 | LinkedIn | linkedin.com |
| 18 | Upwork | upwork.com |
| 19 | Freelancer | freelancer.com |
| 20 | Working Nomads | workingnomads.com |
| 21 | SimplyHired | simplyhired.com |
| 22 | Jobspresso | jobspresso.co |
| 23 | Virtual Vocations | virtualvocations.com |
| 24 | Outsourcely | outsourcely.com |
| 25 | Hubstaff Talent | hubstafftalent.com |
| 26 | ClearVoice | clearvoice.com |
| 27 | TaskRabbit | taskrabbit.com |
| 28 | User Interviews | userinterviews.com |
| 29 | Textbroker | textbroker.com |
| 30 | Dribbble Jobs | dribbble.com/jobs |
| 31 | Scribie | scribie.com |
| 32 | Rev | rev.com |
| 33 | Himalayas | himalayas.app |
| 34 | Monster | monster.com |
| 35 | Preply | preply.com |
| 36 | NexRep | nexrep.com |
| 37 | Contra | contra.com |
| 38 | Arc | arc.dev |
| 39 | Braintrust | braintrust.com |
| 40 | Gun.io | gun.io |
| 41 | PeoplePerHour | peopleperhour.com |
| 42 | Fiverr | fiverr.com |
| 43 | Guru | guru.com |
| 44 | Codeable | codeable.io |
| 45 | Lemon.io | lemon.io |
| 46 | A.Team | a.team |
| 47 | Crossover | crossover.com |
| 48 | Dynamite Jobs | dynamitejobs.com |
| 49 | Y Combinator Jobs | ycombinator.com/jobs |
| 50 | Startup Jobs | startup.jobs |
| 51 | AI Jobs | aijobs.net |
| 52 | Crypto Jobs List | cryptojobslist.com |
| 53 | Web3 Career | web3.career |
| 54 | DesignCrowd | designcrowd.com |
| 55 | 99designs | 99designs.com |
| 56 | Behance Jobs | behance.net/joblist |
| 57 | SolidGigs | solidgigs.com |
| 58 | Workana | workana.com |
| 59 | Truelancer | truelancer.com |
| 60 | WriterAccess | writeraccess.com |
| 61 | Authentic Jobs | authenticjobs.com |
| 62 | DailyRemote | dailyremote.com |
| 63 | RemoteLeaf | remoteleaf.com |
| 64 | PowerToFly | powertofly.com |
| 65 | Working Not Working | workingnotworking.com |
| 66 | Clickworker | clickworker.com |
| 67 | Appen | appen.com |
| 68 | DataAnnotation | dataannotation.tech |
| 69 | Outlier AI | outlier.ai |
| 70 | Toloka | toloka.ai |
| 71 | UserTesting | usertesting.com |
| 72 | Respondent | respondent.io |
| 73 | Cambly | cambly.com |
| 74 | Teach Away | teachaway.com |
| 75 | Peerlist Jobs | peerlist.io/jobs |
| 76 | Torre | torre.ai |
| 77 | Andela | andela.com |
| 78 | Workew | workew.com |
| 79 | Jobicy | jobicy.com |

## Already covered by existing scrapers (workspace.zip)

Remotive, Remote OK, Himalayas, Jobicy, Arbeitnow, ATS boards (Greenhouse/Lever/Ashby),
Internshala, HN "Who is hiring" are already implemented in
`workspace/backend/src/research/`.

## Notes for triage

- Several of these (Upwork, Fiverr, Freelancer, PeoplePerHour, Guru, Toptal, Workana,
  Truelancer) are freelance/gig marketplaces, not full-time job boards — may need a
  different data model (gigs vs. postings) or may be out of scope.
- LinkedIn scraping is against ToS and typically requires paid API/partner access —
  flag as high-risk, likely skip or handle via manual import only.
- Several sites (RemoteHabits, Remote4Me, Pangian, Remotees, RemoteCrew, Europe Remotely,
  RemoteLeaf) are lesser-known aggregators — need a quick pass to check if they expose
  RSS/JSON feeds or require HTML scraping.
