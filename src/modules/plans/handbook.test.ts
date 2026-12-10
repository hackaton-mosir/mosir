import { describe, expect, it } from "vitest";
import { loadPlan } from "./loader";
import { planDictionary } from "./editor";
import { readDemoPlanTexts, readPlanHandbook } from "./handbook";
import { testCard } from "./fixture";

const demos = readDemoPlanTexts();
const yamlBlocks = (markdown: string) => [...markdown.matchAll(/```yaml\n([\s\S]*?)```/g)].map((match) => match[1]);

describe("plan handbooks", () => {
  it.each(["docs", "skill"] as const)("%s carries the generated dictionary and every demo plan", (kind) => {
    const { markdown } = readPlanHandbook(kind);
    expect(markdown).toContain("## Dodatek A: słownik DSL");
    for (const section of planDictionary()) expect(markdown).toContain(`### \`${section.name}\``);
    for (const [name, yaml] of Object.entries(demos)) {
      expect(markdown).toContain(`### \`${name}\``);
      expect(markdown).toContain(yaml.trimEnd());
    }
  });

  it("skill starts with agent skill frontmatter", () => {
    expect(readPlanHandbook("skill").markdown).toMatch(/^---\nname: mosir-plan-dsl\ndescription: .+\n---\n/);
  });

  it("every complete plan example in the docs and the skill passes the loader", () => {
    const examples = ["docs", "skill"].flatMap((kind) => yamlBlocks(readPlanHandbook(kind as "docs" | "skill").markdown))
      .filter((yaml) => /^(#.*\n|\n)*spaces:\n/.test(yaml) && /\n(devices|payment|rules|messages):/.test(yaml));
    expect(examples.length).toBeGreaterThanOrEqual(2);
    for (const yaml of examples) {
      const result = loadPlan(yaml, { card: testCard });
      expect(result.ok ? [] : result.errors).toEqual([]);
    }
  });
});
