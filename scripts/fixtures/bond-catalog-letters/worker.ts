import {
  extractLetterPages,
  verifyLetter,
  verifyPositionedLetter,
  type LetterExpectation,
} from "../../../workers/catalog/letters.ts";

type Pages = Awaited<ReturnType<typeof extractLetterPages>>;
type Item = Pages[number][number];

function changeItem(pages: Pages, predicate: (item: Item) => boolean, edit: (item: Item) => void) {
  const item = pages.flat().find(predicate);
  if (!item) throw new Error("Fixture mutation was not applied");
  edit(item);
}

function replaceText(pages: Pages, old: string, replacement: string) {
  changeItem(
    pages,
    ({ str }) => str.includes(old),
    (item) => {
      item.str = item.str.replace(old, replacement);
    },
  );
}

function moveToDecember(pages: Pages): LetterExpectation {
  // A controlled future letter keeps the reviewed formula layout exactly.
  replaceText(pages, "nr 108/2026", "nr 116/2026");
  replaceText(pages, "Nr 108/2026", "Nr 116/2026");
  replaceText(pages, "z dnia 26", "z dnia 23");
  replaceText(pages, "października", "listopada");
  replaceText(pages, "30 listopada 2036", "31 grudnia 2036");
  replaceText(pages, "30 listopada 2026", "31 grudnia 2026");
  replaceText(pages, "EDO1136, zwane dalej", "EDO1236, zwane dalej");
  replaceText(pages, "5,35% w skali roku", "5,75% w skali roku");
  replaceText(pages, "2,00%.", "2,25%.");
  return { issue: "EDO1236", saleMonth: "2026-12" };
}

export default {
  async fetch(request: Request) {
    try {
      const url = new URL(request.url);
      const fixture = url.searchParams.get("check");
      const bytes = new Uint8Array(await request.arrayBuffer());
      let expectation: LetterExpectation = { issue: url.searchParams.get("issue") ?? "", saleMonth: "2026-11" };
      if (fixture === null) return Response.json(await verifyLetter(bytes, expectation));

      const pages = await extractLetterPages(bytes);
      switch (fixture) {
        case "future-letter":
          expectation = moveToDecember(pages);
          break;
        case "operator":
          replaceText(pages, "\uf02b", "\uf02d");
          break;
        case "subscript":
          changeItem(
            pages.slice(-1),
            (item) => item.str === "1" && item.fontSize < 9,
            (item) => {
              item.str = "2";
            },
          );
          break;
        case "ACT-denominator":
          changeItem(
            pages,
            (item) => item.str === "ACT",
            (item) => {
              item.y += 8;
            },
          );
          break;
        case "CPI-floor":
          replaceText(pages, "i < 0", "i < 2");
          break;
        case "rounding":
          replaceText(pages.slice(-1), "do dwóch miejsc po przecinku,", "do trzech miejsc po przecinku,");
          break;
        case "sale-window":
          replaceText(pages, "do 30 listopada 2026", "do 29 listopada 2026");
          break;
        case "leap-day":
          replaceText(pages, "nr 110/2026", "nr 110/2028");
          replaceText(pages, "Nr 110/2026", "Nr 110/2028");
          replaceText(pages, "października", "stycznia");
          replaceText(pages, "2026 r.", "2028 r.");
          replaceText(pages, "30 listopada 2038", "29 lutego 2040");
          replaceText(pages, "30 listopada 2026", "29 lutego 2028");
          replaceText(pages, "ROD1138, zwane dalej", "ROD0240, zwane dalej");
          expectation = { issue: "ROD0240", saleMonth: "2028-02" };
          break;
        case "missing-annex":
          pages.pop();
          break;
        case "annex-identity":
          replaceText(pages, "Nr 108/2026", "Nr 116/2026");
          break;
        default:
          return new Response("Unknown fixture", { status: 400 });
      }
      return Response.json(await verifyPositionedLetter(pages, expectation));
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Unknown fixture error";
      return new Response(reason, { status: 500 });
    }
  },
};
