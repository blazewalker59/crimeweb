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
