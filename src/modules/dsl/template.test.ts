import { describe, expect, it } from "vitest";
import { UNKNOWN, chainsIn } from "./expr";
import { TemplateError, parseTemplate, renderTemplate, walkTemplate, type RenderHooks } from "./template";

const hooks: RenderHooks = {
  filter: (name, value) => (name === "upper" ? String(value).toUpperCase() : value),
  embed: (name, args) => `[${name}:${args.length}]`,
  show: (value) => (value === null || value === undefined ? "" : String(value)),
};
const render = (src: string, vars: Record<string, unknown>) =>
  renderTemplate(parseTemplate(src), { lookup: (n) => (n in vars ? vars[n] : UNKNOWN) }, hooks);

describe("message templates", () => {
  it("interpolates expressions with filters", async () => {
    expect(await render("Cześć {{ customer.name | upper }}!", { customer: { name: "Ala" } })).toBe("Cześć ALA!");
  });

  it("picks the first matching if/elif branch, else the else branch", async () => {
    const src = "{% if n > 2 %}dużo{% elif n > 0 %}trochę{% else %}nic{% endif %}";
    expect(await render(src, { n: 5 })).toBe("dużo");
    expect(await render(src, { n: 1 })).toBe("trochę");
    expect(await render(src, { n: 0 })).toBe("nic");
  });

  it("hands embeds to the renderer without evaluating their arguments", async () => {
    expect(await render('{{ @button("Otwórz", furtka.open) }} {{ @map }}', {})).toBe("[button:2] [map:0]");
  });

  it("splits filters only on pipes outside quotes and brackets", () => {
    const [out] = parseTemplate(`{{ note | default("a|b") | default('it\\'s|x') | default([1, 2] ) }}`);
    expect(out).toMatchObject({ k: "out", filters: [
      { name: "default", args: [{ k: "lit", v: "a|b" }] },
      { name: "default", args: [{ k: "lit", v: "it's|x" }] },
      { name: "default", args: [{ k: "list" }] },
    ] });
  });

  it("passes filter arguments to the renderer", async () => {
    const seen: unknown[] = [];
    const parts = parseTemplate("{{ note | default('brak', 2) }}");
    await renderTemplate(parts, { lookup: () => null }, { ...hooks, filter: (name, value, args) => { seen.push([name, value, args]); return value; } });
    expect(seen).toEqual([["default", null, ["brak", 2]]]);
  });

  it("gives every expression its position in the whole template, for editor highlighting", () => {
    const src = "Cześć {{ a.b }}{% if -x > 1 %}{{ [y] }}{% elif v in 1..w %}{% endif %}";
    const at = (name: string) => {
      const found: number[] = [];
      walkTemplate(parseTemplate(src), {
        expr: (node) => { for (const c of chainsIn(node)) if (c.root === name) found.push(c.at); },
        filter: () => {}, embed: () => {},
      });
      return found[0];
    };
    for (const name of ["a", "x", "y", "v", "w"]) expect(at(name), name).toBe(src.indexOf(name === "a" ? "a.b" : name));
  });

  it("has no loops and reports unknown statements and unclosed blocks with positions", () => {
    expect(() => parseTemplate("{% for x in y %}{% endfor %}")).toThrow(/pętli nie ma/);
    expect(() => parseTemplate("a {% if x %} b")).toThrow(TemplateError);
    try { parseTemplate("abc {{ x == }}"); } catch (e) { expect((e as TemplateError).at).toBeGreaterThanOrEqual(6); }
  });
});
