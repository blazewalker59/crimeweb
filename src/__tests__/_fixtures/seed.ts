/**
 * Real Tellings from the local seed (scripts/import-v1-catalogue.sql +
 * scripts/seed-local-cases.sql), copied verbatim so the chapter classifier and
 * the spoiler shield are tested against the synopses they will actually see.
 */
import type { TellingRow } from "@/lib/story";

export const SEED: Record<string, Array<TellingRow>> = {
  atrops: [
    {
      mediaId: "mi_6876393",
      sourceName: "48 Hours",
      title: "The Mother I Wish I Knew",
      overview:
        "Rhianna Stephens is convinced her father is innocent of the 1988 murder of her mother, Deborah Atrops.",
      stillPath: null,
      kind: "episode",
      releasedAt: "2026-01-24",
      status: "confirmed",
    },
  ],
  benefield: [
    {
      mediaId: "mi_5743584",
      sourceName: "Dateline",
      title: "Deadly Dance",
      overview:
        "Dubbed the 'Black Swan' case, a former ballerina falls in love with a man 30 years her senior, but when their love story spirals out of control, one of them winds up dead.",
      stillPath: null,
      kind: "episode",
      releasedAt: "2024-11-15",
      status: "confirmed",
    },
    {
      mediaId: "mi_6425705",
      sourceName: "Snapped",
      title: "Ashley Benefield",
      overview: "A former ballerina fatally shoots her estranged husband.",
      stillPath: null,
      kind: "episode",
      releasedAt: "2025-08-17",
      status: "confirmed",
    },
  ],
  bish: [
    {
      mediaId: "mi_6752689",
      sourceName: "48 Hours",
      title: "Help Find Molly Bish's Killer",
      overview:
        "With her sister's murder long unsolved, a woman turns to TikTok pleading for leads. Can you help?",
      stillPath: null,
      kind: "episode",
      releasedAt: "2025-12-06",
      status: "confirmed",
    },
  ],
  blood_brothers: [
    {
      mediaId: "mi_6847934",
      sourceName: "The First 48",
      title: "Blood Brothers",
      overview:
        "Detectives in major cities around the country race against the clock to solve homicides and use forensic evidence and witness interviews to help identify suspects.",
      stillPath: null,
      kind: "episode",
      releasedAt: "2026-02-26",
      status: "confirmed",
    },
  ],
  cooper: [
    {
      mediaId: "mi_6742434",
      sourceName: "Dateline",
      title: "The Farmer's Wife",
      overview:
        "After a 911 call reporting a home invasion, police discover Karina Cooper sitting on her husband Ryan's blood-covered body in their Traer, Iowa, farmhouse. In the aftermath of Ryan Cooper's murder, rumors sweep through the small town, but investigators must uncover whether the talk is gossip or a crucial clue.",
      stillPath: null,
      kind: "episode",
      releasedAt: "2025-12-12",
      status: "confirmed",
    },
  ],
  four_shots: [
    {
      mediaId: "mi_6807470",
      sourceName: "The First 48",
      title: "Four Shots",
      overview:
        "In North Charleston, a construction worker is killed by a stray bullet during an attempted robbery inside a trailer park; as investigators follow the suspects' trail, they discover things are not what they seem.",
      stillPath: null,
      kind: "episode",
      releasedAt: "2026-01-01",
      status: "confirmed",
    },
  ],
  han: [
    {
      mediaId: "mi_6725495",
      sourceName: "48 Hours",
      title: "The Han Family Murders",
      overview:
        "A beloved doctor, his wife, and their young daughter are murdered, leaving their Santa Barbara, California, community reeling. A suspect emerges with a fantastical story of shadowy figures and intrigue straight out of a spy thriller.",
      stillPath: null,
      kind: "episode",
      releasedAt: "2025-11-01",
      status: "confirmed",
    },
  ],
  hartsfield: [
    {
      mediaId: "mi_6852475",
      sourceName: "Dateline",
      title: "The Trouble with Sarah",
      overview:
        "Sarah Hartsfield's husband Joseph died in 2023 after being hospitalized in critical condition for hypoglycemia—a dangerous drop in blood sugar. Investigators would soon find a web of suspicious deaths in Sarah's past.",
      stillPath: null,
      kind: "episode",
      releasedAt: "2026-01-16",
      status: "confirmed",
    },
  ],
  howard: [
    {
      mediaId: "mi_5474926",
      sourceName: "48 Hours",
      title: "The Bathtub Murder of Kendy Howard",
      overview:
        'Did a former Idaho state trooper use his law enforcement skills to stage his wife\'s death in their bathtub? "48 Hours" correspondent Peter Van Sant reports.',
      stillPath: null,
      kind: "episode",
      releasedAt: "2024-09-28",
      status: "confirmed",
    },
  ],
  hunter: [
    {
      mediaId: "mi_6759426",
      sourceName: "48 Hours",
      title: "Joe Hunter's Mission",
      overview:
        '"Survivor" contestant Joe Hunter Jr. believes his sister Joanna was murdered in 2011, and he is determined to be her voice.',
      stillPath: null,
      kind: "episode",
      releasedAt: "2025-12-13",
      status: "confirmed",
    },
  ],
  idaho: [
    {
      mediaId: "mi_6220206",
      sourceName: "Dateline",
      title: "The Terrible Night on King Road",
      overview:
        "In the early morning hours of November 13, 2022, four University of Idaho students were killed in an off-campus rental house on King Road in Moscow, Idaho. See never-before-reported evidence, including video, photographic, and digital materials that investigators say track accused killer Bryan Kohberger’s movements.",
      stillPath: null,
      kind: "episode",
      releasedAt: "2025-05-09",
      status: "confirmed",
    },
    {
      mediaId: "mi_6522407",
      sourceName: "20/20",
      title: "Idaho Justice",
      overview:
        "This episode delves into the high-profile case of the University of Idaho murders. It uncovers new details about the crime, the evidence collected, and the shocking guilty plea entered by the accused, Bryan Kohberger. The episode includes exclusive interviews with the families and friends of the victims.",
      stillPath: null,
      kind: "episode",
      releasedAt: "2025-09-05",
      status: "confirmed",
    },
  ],
  krug: [
    {
      mediaId: "mi_6512473",
      sourceName: "20/20",
      title: "He's Right Behind You",
      overview:
        "Who would want to kill Kristil Krug, a mom of three kids? Follow the clues in a race against time to catch a deadly stalker.",
      stillPath: null,
      kind: "episode",
      releasedAt: "2025-09-26",
      status: "confirmed",
    },
    {
      mediaId: "mi_6728257",
      sourceName: "48 Hours",
      title: "The Setup Murder of Kristil Krug",
      overview:
        "A stalker sends menacing messages to a young mother before she is murdered. The investigation reveals a sinister setup.",
      stillPath: null,
      kind: "episode",
      releasedAt: "2025-11-15",
      status: "confirmed",
    },
  ],
  lawrence: [
    {
      mediaId: "mi_6623909",
      sourceName: "48 Hours",
      title: "Closing the Cold Case of Robin Lawrence",
      overview:
        'Robin Lawrence was home alone with her 2-year-old daughter in Springfield, VA, when an unknown killer murdered her. Her toddler was left to fend for herself for two days until Robin’s body was discovered. Nearly 30 years later, cold case detectives uncovered a surprising suspect. "48 Hours" correspondent Anne-Marie Green reports.',
      stillPath: null,
      kind: "episode",
      releasedAt: "2025-10-25",
      status: "confirmed",
    },
  ],
  menendez: [
    {
      mediaId: "mi_5685850",
      sourceName: "20/20",
      title: "The Menendez Brothers: Reversal of Fortune?",
      overview:
        "The episode delves into the details of the crime, the investigation, and the subsequent trials. It also explores the brothers' childhood, their relationship with their parents, and the factors that may have led them to commit such a heinous act.",
      stillPath: null,
      kind: "episode",
      releasedAt: "2024-10-18",
      status: "confirmed",
    },
    {
      mediaId: "mi_5737433",
      sourceName: "Dateline",
      title: "The Menendez Brothers: Chance at Freedom",
      overview:
        "Latest developments and new interviews in the high-profile murder trial of Lyle and Erik Menendez; a scripted show reignites public interest in the case.",
      stillPath: null,
      kind: "episode",
      releasedAt: "2024-11-08",
      status: "confirmed",
    },
  ],
  mills: [
    {
      mediaId: "mi_6889639",
      sourceName: "Dateline",
      title: "Secrets in the Ashes",
      overview:
        "A house fire in South Texas kills Patricia Leigh Mills while her young son miraculously escapes.",
      stillPath: null,
      kind: "episode",
      releasedAt: "2026-01-23",
      status: "confirmed",
    },
  ],
  murdaugh: [
    {
      mediaId: "mi_6639069",
      sourceName: "20/20",
      title: "The Murdaugh Family Murders",
      overview:
        "The Murdaugh family once held deep roots in South Carolina’s Lowcountry, where generations served as top prosecutors and wielded influence across legal and political circles. But behind the prestige was a web of corruption, financial crimes, and ultimately, murder.",
      stillPath: null,
      kind: "episode",
      releasedAt: "2025-10-31",
      status: "confirmed",
    },
  ],
  petito: [
    {
      mediaId: "mi_5957853",
      sourceName: "20/20",
      title: "Gabby Petito: Her Parents Speak Out",
      overview:
        "A new interview with Gabby Petito's parents reveals what we haven't heard before about the case.",
      stillPath: null,
      kind: "episode",
      releasedAt: "2025-02-21",
      status: "confirmed",
    },
  ],
  pettey: [
    {
      mediaId: "mi_6795468",
      sourceName: "48 Hours",
      title: "The Gaslighting of Hannah Pettey",
      overview:
        "When a young woman nearly dies from poisoning, investigators focus on the two people she trusted most.",
      stillPath: null,
      kind: "episode",
      releasedAt: "2026-01-10",
      status: "confirmed",
    },
  ],
  preer: [
    {
      mediaId: "mi_6526732",
      sourceName: "20/20",
      title: "First Comes Love, Then Comes Murder",
      overview:
        "When a wife and mother named Leslie Preer was killed in her house in Chevy Chase, Maryland, in the spring of 2001, shockwaves were sent across the entire community. Her loved ones had to wait for justice for more than two decades until the detectives apprehended the killer using an advanced DNA technology. The investigation revealed a dark truth that connected the killer to the Preer family.",
      stillPath: null,
      kind: "episode",
      releasedAt: "2025-09-12",
      status: "confirmed",
    },
    {
      mediaId: "mi_6606752",
      sourceName: "Dateline",
      title: "A Perfect Spring Morning",
      overview:
        "The quiet community of Chevy Chase, MD, is shaken when mother Leslie Preer is found murdered in her shower. Detectives find plausible suspects quickly, but without evidence the case goes cold until a surprising lead unmasks the killer two decades later.",
      stillPath: null,
      kind: "episode",
      releasedAt: "2025-10-17",
      status: "confirmed",
    },
  ],
  ramsey: [
    {
      mediaId: "mi_5743590",
      sourceName: "20/20",
      title: "Forever Young: Who Killed JonBenét Ramsey?",
      overview:
        "JonBenét Ramsey's father speaks about what he thinks police can do right now to identify her killer. Can new technology solve this crime?",
      stillPath: null,
      kind: "episode",
      releasedAt: "2024-12-13",
      status: "confirmed",
    },
    {
      mediaId: "mi_5941311",
      sourceName: "48 Hours",
      title: "The Search for JonBenét's Killer",
      overview:
        "Is there new hope to solve the murder of JonBenét Ramsey? Her father says there's a way.",
      stillPath: null,
      kind: "episode",
      releasedAt: "2024-12-21",
      status: "confirmed",
    },
  ],
  read: [
    {
      mediaId: "mi_5684675",
      sourceName: "Dateline",
      title: "The Night of the Nor'easter",
      overview:
        "A monster storm had rolled into Canton, Massachusetts, and Karen Read's boyfriend, police officer John O'Keefe, was dead, his body discovered in front of another officer's house. Karen was charged with John's death. Was she to blame?",
      stillPath: null,
      kind: "episode",
      releasedAt: "2024-10-18",
      status: "confirmed",
    },
    {
      mediaId: "mi_6331815",
      sourceName: "20/20",
      title: "Karen Read: The Verdict",
      overview:
        "The girlfriend of a beloved Boston police officer learns her fate in the murder case that captivated the country across two high-profile trials.",
      stillPath: null,
      kind: "episode",
      releasedAt: "2025-06-18",
      status: "confirmed",
    },
    {
      mediaId: "mi_6335979",
      sourceName: "Dateline",
      title: "Center of the Storm",
      overview:
        "Andrea Canning reports on the verdict in the retrial of Karen Read in Dedham, Massachusetts.",
      stillPath: null,
      kind: "episode",
      releasedAt: "2025-06-19",
      status: "confirmed",
    },
  ],
  rocuba: [
    {
      mediaId: "mi_6852374",
      sourceName: "48 Hours",
      title: "Melissa Rocuba's Final Moments",
      overview:
        'A woman dies after an "accidental" shooting in her bedroom. Eight years later, surveillance video upends the case.',
      stillPath: null,
      kind: "episode",
      releasedAt: "2026-01-17",
      status: "confirmed",
    },
  ],
  rossi: [
    {
      mediaId: "mi_5743586",
      sourceName: "Dateline",
      title: "The Man of Many Faces",
      overview:
        "Andrea Canning reports on the dramatic updates in the case of international fugitive Nicholas Rossi who faked his death as law enforcement closed in on him for alleged crimes of rape and fraud; will the man with multiple identities finally face justice?",
      stillPath: null,
      kind: "episode",
      releasedAt: "2024-12-13",
      status: "confirmed",
    },
    {
      mediaId: "mi_6864165",
      sourceName: "20/20",
      title: "The Hunt for Mr. Right",
      overview:
        "From Mr. Right to most wanted: Investigators uncover the double life of an international fugitive.",
      stillPath: null,
      kind: "episode",
      releasedAt: "2026-01-16",
      status: "confirmed",
    },
  ],
  schwartz: [
    {
      mediaId: "mi_6641804",
      sourceName: "Dateline",
      title: "The Death of Dr. Schwartz",
      overview:
        "Steven Schwartz, a prominent kidney specialist, was found brutally murdered on May 28, 2014, in his waterfront home in Tarpon Springs, FL. At first glance, the scene looked like a botched burglary, but investigators would eventually uncover a decades-old secret that led to a violent killing.",
      stillPath: null,
      kind: "episode",
      releasedAt: "2025-10-31",
      status: "confirmed",
    },
  ],
  sementilli: [
    {
      mediaId: "mi_6126527",
      sourceName: "20/20",
      title: "Sex, Knives, and Videotape",
      overview:
        "A beloved celebrity hairstylist is found murdered in his own home in 2017. Was it a burglary gone wrong or something more sinister? His family searches for justice and answers. Who killed Fabio?",
      stillPath: null,
      kind: "episode",
      releasedAt: "2025-04-11",
      status: "confirmed",
    },
    {
      mediaId: "mi_6125877",
      sourceName: "Dateline",
      title: "The Widow of Woodland Hills",
      overview:
        "Celebrity hairdresser Fabio Sementilli is brutally murdered in his backyard. A security camera helps investigators identify unlikely suspects and an illicit affair.",
      stillPath: null,
      kind: "episode",
      releasedAt: "2025-04-11",
      status: "confirmed",
    },
  ],
  swift: [
    {
      mediaId: "mi_5720649",
      sourceName: "Dateline",
      title: "After the Halloween Party",
      overview:
        "After a 2011 Halloween party at a country club in Dyersburg, Tennessee, Karen Swift, a wife and mother of four, vanishes. Nearly a decade later, a private investigator claims to uncover chilling new clues that turn the town upside down.",
      stillPath: null,
      kind: "episode",
      releasedAt: "2024-11-01",
      status: "confirmed",
    },
    {
      mediaId: "mi_5720648",
      sourceName: "20/20",
      title: "Her Last Halloween",
      overview:
        "A woman goes missing the night of a Halloween party, and her car is found abandoned by the side of the road. The incredible story of Karen Swift, with exclusive interviews.",
      stillPath: null,
      kind: "episode",
      releasedAt: "2024-11-01",
      status: "confirmed",
    },
  ],
  vallow: [
    {
      mediaId: "mi_6029604",
      sourceName: "Dateline",
      title: "Lori Vallow Daybell: The Jailhouse Interview",
      overview:
        "Lori and Chad Daybell were both convicted in separate trials for the gruesome killings of two of Lori’s children in 2019. Now, Lori breaks her silence in a shocking new interview from prison.",
      stillPath: null,
      kind: "episode",
      releasedAt: "2025-03-07",
      status: "confirmed",
    },
  ],
  wimunc: [
    {
      mediaId: "mi_6660541",
      sourceName: "20/20",
      title: "You Took My Daughter",
      overview:
        "At Fort Bragg, North Carolina, 24-year-old mother and Army maternity ward nurse Holly Wimunc suddenly vanished in July 2008. At her apartment, coworkers reportedly found smoke damage and signs of an intentionally set fire. While detectives scrambled to find her, her father, halfway across the country, was just learning his girl was gone.",
      stillPath: null,
      kind: "episode",
      releasedAt: "2025-11-07",
      status: "confirmed",
    },
  ],
};
