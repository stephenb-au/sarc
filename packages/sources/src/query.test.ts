import { describe, expect, it } from "vitest";
import { parseQueryFile } from "./query.ts";
import { withDateLimit } from "./pubmed.ts";

describe("parseQueryFile", () => {
  it("drops comment lines and joins the rest", () => {
    const file = "# comment one\n#comment two\n(a[tw] OR b[tw])\n  AND c[mh]\n\n   # indented comment\n";
    expect(parseQueryFile(file)).toBe("(a[tw] OR b[tw]) AND c[mh]");
  });

  it("keeps # characters that are not at the start of a line", () => {
    expect(parseQueryFile("x[tw] AND \"c#\"[tw]\r\n# note")).toBe('x[tw] AND "c#"[tw]');
  });
});

describe("withDateLimit", () => {
  it("wraps the query and appends the limit", () => {
    expect(withDateLimit("a OR b", '("1980/01/01"[dp] : "2019/06/30"[dp])')).toBe(
      '(a OR b) AND ("1980/01/01"[dp] : "2019/06/30"[dp])',
    );
    expect(withDateLimit("a OR b", null)).toBe("a OR b");
  });
});
