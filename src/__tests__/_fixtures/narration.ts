/**
 * Model responses for narration tests, shaped as Workers AI returns them for
 * llama-4-scout (`choices[0].message.content` plus `usage`). Hand-written from
 * the seed synopses in seed.ts — the fixture a real call would replace.
 */
import { SEED } from "./seed";

const ref = (story: string, source: string) =>
  SEED[story].find((t) => t.sourceName === source)!.mediaId;

export const IDAHO_IDS = {
  dateline: ref("idaho", "Dateline"),
  twenty: ref("idaho", "20/20"),
};

/** In air order Dateline (May 2025) is t1, 20/20 (Sep 2025) is t2. */
export const IDAHO_GOOD = {
  tellings: [
    { ref: "t1", opens: "crime", reaches: "accused", skipsTrial: false },
    { ref: "t2", opens: "crime", reaches: "verdict", skipsTrial: true },
  ],
  chapters: [
    {
      phase: "crime",
      title: "Four Doors on King Road",
      logline: "Four University of Idaho students are killed in a rental house in Moscow, Idaho.",
    },
    {
      phase: "trail",
      title: "What the Cameras Saw",
      logline: "Investigators work through video, photographs and digital records.",
    },
    {
      phase: "accused",
      title: "A Name at Last",
      logline: "Investigators say the evidence tracks Bryan Kohberger's movements that night.",
    },
    {
      phase: "verdict",
      title: "No Trial, a Plea",
      logline: "Bryan Kohberger enters a guilty plea, and the families face him in court.",
    },
  ],
  recap: [
    {
      through: "crime",
      text: "In November 2022, four University of Idaho students are killed in a house on King Road.",
    },
    {
      through: "trail",
      text: "Four students are killed on King Road in 2022. Investigators gather video, photographs and digital evidence.",
    },
    {
      through: "accused",
      text: "Four students are killed on King Road. Investigators say the evidence tracks Bryan Kohberger, the accused killer.",
    },
    {
      through: "verdict",
      text: "Four students are killed on King Road, Bryan Kohberger is accused, and there is no trial: he enters a guilty plea.",
    },
  ],
};

export const asWorkersAi = (
  body: unknown,
  usage = { prompt_tokens: 700, completion_tokens: 600 },
) => ({
  choices: [{ message: { content: JSON.stringify(body) } }],
  usage,
});

export const READ_IDS = {
  night: ref("read", "Dateline"), // The Night of the Nor'easter (first Dateline)
};

/** Air order: Dateline 2024-10-18 (t1), 20/20 2025-06-18 (t2), Dateline 2025-06-19 (t3). */
export const READ_GOOD = {
  tellings: [
    { ref: "t1", opens: "crime", reaches: "accused", skipsTrial: false },
    { ref: "t2", opens: "accused", reaches: "verdict", skipsTrial: false },
    { ref: "t3", opens: "trial", reaches: "verdict", skipsTrial: false },
  ],
  chapters: [
    {
      phase: "crime",
      title: "A Body in the Snow",
      logline:
        "A nor'easter hits Canton, Massachusetts, and police officer John O'Keefe is found dead outside a colleague's house.",
    },
    {
      phase: "trail",
      title: "The Night of the Storm",
      logline:
        "Investigators try to piece together what happened in the hours before he was found.",
    },
    {
      phase: "accused",
      title: "The Girlfriend",
      logline: "Karen Read, his girlfriend, is charged with his death, and the town takes sides.",
    },
    {
      phase: "trial",
      title: "Dedham",
      logline: "The case goes before a jury in Dedham, Massachusetts.",
    },
    {
      phase: "verdict",
      title: "Her Fate",
      logline: "At the end of the retrial, Karen Read learns her fate.",
    },
  ],
  recap: [
    {
      through: "crime",
      text: "During a nor'easter in Canton, Massachusetts, police officer John O'Keefe is found dead in the snow outside another officer's house.",
    },
    {
      through: "trail",
      text: "Police officer John O'Keefe is found dead in the snow in Canton during a nor'easter. Investigators try to piece together what happened that night.",
    },
    {
      through: "accused",
      text: "Police officer John O'Keefe is found dead in the snow in Canton during a nor'easter. His girlfriend, Karen Read, is charged with his death — and the question of whether she was to blame divides the town.",
    },
    {
      through: "verdict",
      text: "John O'Keefe is found dead in the snow in Canton. Karen Read is charged with his death, goes before a jury twice in Dedham, and at the end of the retrial learns her fate.",
    },
  ],
};

/** Local Story id → the model response `scripts/narrate-local.ts --fixture` returns. */
export const LOCAL_FIXTURES: Record<string, unknown> = {
  case_dev_idaho: IDAHO_GOOD,
  case_dev_read: READ_GOOD,
};
